import type { PlayerId, Point } from '@star-realms/protocol';
import { clampPoint, distance } from './battlefield';
import type { Battlefield, Obstacle } from './battlefield';
import type { Combat } from './combat';
import type { Fleet } from './fleets';
import { formationSlots } from './formations';
import { clearSegment, findRoute } from './navigation';
import type { Ship } from './ships';

interface Journey {
  readonly assignment: Fleet['mode'];
  state: string;
  destination: Point | null;
  reason: string;
  review: number;
  // Unassigned launches keep their own rally even if another ship is purchased later.
  assembly: Point | null;
}

export function validRally(field: Battlefield, target: Point) {
  return distance(target, clampPoint(target, field, 30)) === 0 &&
    clearSegment(target, target, field.obstacles, 30);
}

// Terrain paths are never relaxed. Sample at most two bypasses around the
// first known obstruction and check every leg against the full contact list.
function safePath(ship: Ship, goal: Point, field: Battlefield, contacts: readonly Obstacle[]) {
  const from = ship.position;
  const direct = distance(from, goal);
  const path = (a: Point, b: Point) => findRoute(a, b, field, field.obstacles, ship.radius);
  const route = path(from, goal);
  if (!route.length || distance(route.at(-1)!, goal) > 1) return;
  const safe = (points: Point[]) => {
    let length = 0;
    let start = from;
    for (const p of points) {
      length += distance(start, p);
      for (const c of contacts) {
        if (distance(from, c) < c.radius + ship.radius && distance(p, c) > distance(start, c) &&
            (p.x-start.x)*(start.x-c.x) + (p.y-start.y)*(start.y-c.y) >= 0) continue;
        if (!clearSegment(start, p, [c], ship.radius)) return false;
      }
      start = p;
    }
    return length <= direct * 1.6 + 100;
  };
  if (safe(route)) return route;
  const block = contacts.find(c => !clearSegment(from, goal, [c], ship.radius));
  if (!block || direct < 1) return;
  for (const side of [1, -1]) {
    const offset = side * (block.radius * 1.55 + ship.radius + 65) / direct;
    const via = clampPoint({ x: block.x - (goal.y-from.y)*offset,
      y: block.y + (goal.x-from.x)*offset }, field, ship.radius);
    const first = path(from, via);
    const second = path(via, goal);
    if (!first.length || distance(first.at(-1)!, via) > 1 || !second.length) continue;
    const alternative = [...first, ...second];
    if (safe(alternative)) return alternative;
  }
}

export class Reinforcements {
  private readonly travel = new Map<string, Journey>();
  readonly defaultPoint: Point;
  custom: Point | null = null;
  searches = 0;

  constructor(owner: PlayerId, private field: Battlefield, private ships: Map<string, Ship>,
    private fleets: Map<string, Fleet>, private combat: Combat) {
    const home = field.homeworlds.find(h => h.id === owner)!;
    this.defaultPoint = { x: home.x + (home.x < field.width / 2 ? 355 : -355), y: home.y };
  }

  get home() { return this.custom ?? this.defaultPoint; }
  fleet(id: string) {
    for (const f of this.fleets.values()) if (f.ships.has(id)) return f;
  }
  snapshot() {
    return Array.from(this.travel, ([shipId, { assignment, state, destination, reason }]) =>
      ({ shipId, assignment, state, destination: destination && { ...destination }, reason }));
  }
  automatic(id: string) { return this.travel.has(id); }
  cancel(ship: Ship) {
    if (this.travel.delete(ship.id)) {
      ship.route = [];
      this.combat.mission(ship, 'defend', ship.position);
    }
  }
  start(ship: Ship) {
    // Only a successful launch or explicit membership transfer starts a new assignment.
    const fleet = this.fleet(ship.id);
    this.travel.set(ship.id, { assignment: fleet?.mode ?? 'home',
      state: 'Launching', destination: null, review: 0, reason: '',
      assembly: fleet ? null : this.home });
  }
  refresh(fleet?: Fleet, flagOnly = false) {
    for (const [id, job] of this.travel) if (!fleet || fleet.ships.has(id)) {
      if (flagOnly && job.assignment === 'home') continue;
      if (fleet) job.assembly = null;
      else if (job.assembly) continue;
      job.review = 0;
      job.destination = null;
    }
  }
  private established(fleet: Fleet) {
    return Array.from(fleet.ships, id => this.ships.get(id)!)
      .filter(s => s.combat.disabledAt === null && !this.travel.has(s.id));
  }
  loss(ship: Ship) {
    this.travel.delete(ship.id);
    const fleet = this.fleet(ship.id);
    if (fleet) this.checkRoster(fleet);
  }
  checkRoster(fleet: Fleet) {
    if (!this.established(fleet).length) {
      fleet.destination = null;
      this.refresh(fleet);
    }
  }

  step(tick: number, threats: readonly Obstacle[]) {
    for (const [id, job] of this.travel) {
      const ship = this.ships.get(id)!;
      if (tick < job.review && (ship.route.length || job.state !== 'Joining')) continue;
      const fleet = this.fleet(id);
      const members = fleet && job.assignment === 'rejoin' ? this.established(fleet) : [];
      const lead = members[0];
      const angle = lead?.formationHeading ?? lead?.heading ?? 0;
      const center = lead ? members.reduce((p, s) => ({
        x: p.x + s.position.x / members.length, y: p.y + s.position.y / members.length,
      }), { x: 0, y: 0 }) : fleet && job.assignment === 'rejoin' ? fleet.destination : null;
      const roster = fleet ? Array.from(fleet.ships, key => this.ships.get(key)!) : [ship];
      const slot = formationSlots(roster, fleet?.formation ?? 'balanced')[roster.indexOf(ship)]!;
      const place = (p: Point) => {
        const offset = clampPoint({ x: p.x + slot.x*Math.cos(angle) - slot.y*Math.sin(angle),
          y: p.y + slot.y*Math.cos(angle) + slot.x*Math.sin(angle) }, this.field, ship.radius);
        const staging = fleet && job.assignment === 'fleet' && p === fleet.rally;
        if (p === this.home || p === job.assembly || staging) {
          const state = staging ? 'Fleet rally' : 'Home rally';
          if (job.state === state && job.destination) return job.destination;
          const reserved = Array.from(this.travel, ([key, entry]) => key !== id && entry.state === state ?
            entry.destination : null);
          for (const other of this.ships.values()) {
            if (other.owner === ship.owner && other.id !== id && other.combat.disabledAt === null &&
                !this.travel.has(other.id) && !other.route.length) reserved.push(other.position);
          }
          // Keep the preferred formation slot unless terrain or clamping crowds it.
          if (staging && validRally(this.field, offset) && reserved.every(q => !q || distance(q, offset) > 32)) {
            return offset;
          }
          for (let i = 0; i < 256; i++) {
            const r = 52 * Math.sqrt(i);
            const point = { x: p.x + r*Math.cos(i*2.399963), y: p.y + r*Math.sin(i*2.399963) };
            if (validRally(this.field, point) && reserved.every(q => !q || distance(q, point) > 48)) return point;
          }
        }
        return clearSegment(offset, offset, this.field.obstacles, ship.radius + 3) ? offset : p;
      };
      const attempts: [Point, string][] = [];
      if (center) attempts.push([center, 'Joining']);
      if (fleet?.rally && job.assignment !== 'home') attempts.push([fleet.rally, 'Fleet rally']);
      attempts.push([job.assembly ?? this.home, 'Home rally']);
      job.review = tick + 20;
      let assigned = false;
      for (const [anchor, state] of attempts) {
        const goal = place(anchor);
        const contacts = state === 'Joining' && lead && center
          ? threats.filter(c => distance(c, center) > c.radius + 65) : threats;
        const close = distance(ship.position, goal) < 22;
        if (!fleet && close && clearSegment(ship.position, goal, contacts, ship.radius)) {
          this.cancel(ship);
          ship.speed = 0;
          assigned = true;
          break;
        }
        if (close && state === 'Joining' && fleet && clearSegment(ship.position, goal, this.field.obstacles, ship.radius)) {
          this.travel.delete(id);
          ship.formationHeading = angle;
          const tail = lead?.combat.resumeRoute?.at(-1) ?? lead?.route.at(-1);
          const mission = lead?.combat.mission;
          if (lead?.combat.escortId && lead.combat.escortId !== id) this.combat.escort(ship, lead.combat.escortId);
          else if (tail && (mission === 'move' || mission === 'attack-move' || mission === 'reform')) {
            const end = place(mission === 'move' ? fleet.destination ?? tail : tail);
            ship.route = findRoute(ship.position, end, this.field, this.field.obstacles, ship.radius);
            this.combat.mission(ship, mission, end);
          } else {
            ship.speed = 0;
            ship.route = [];
            this.combat.mission(ship, fleet.stance === 'hold' ? 'hold' : 'defend', ship.position);
          }
          assigned = true;
          break;
        }
        if (job.state === state && job.destination && distance(goal, job.destination) < 36 &&
            (ship.route.length || close) && clearSegment(ship.position, ship.route[0] ?? goal, contacts, ship.radius)) {
          assigned = true;
          break;
        }
        this.searches++;
        const route = safePath(ship, goal, this.field, contacts);
        if (!route) continue;
        job.state = state;
        job.reason = fleet && job.assignment === 'fleet' && !fleet.rally ? 'Fleet point unavailable · using home' :
          state !== attempts[0]![1] ? 'Route blocked · retrying' :
          route.length > 1 ? 'Taking a detour' : !lead && fleet && job.assignment === 'rejoin' && !center ? 'No established members' : '';
        job.destination = goal;
        ship.route = close ? [] : route;
        if (close) ship.speed = 0;
        this.combat.mission(ship, 'move', goal);
        assigned = true;
        break;
      }
      if (!assigned) {
        ship.route = [];
        job.destination = null;
        ship.speed = 0;
        job.state = 'Waiting';
        job.reason = 'No safe route · retrying';
        this.combat.mission(ship, 'move', ship.position);
      }
    }
  }
}

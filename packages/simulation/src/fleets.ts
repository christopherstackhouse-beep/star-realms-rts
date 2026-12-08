import type { FleetProjection, Formation, Point } from '@star-realms/protocol';
import { clamp, distance } from './battlefield';
import type { Battlefield } from './battlefield';
import { formationSlots } from './formations';
import { clearSegment, findRoute } from './navigation';
import { stepShips } from './ships';
import type { Ship } from './ships';

export interface Fleet {
  readonly id: string;
  readonly name: string;
  formation: Formation;
  readonly ships: Set<string>;
  destination: Point | null;
}

export function projectFleet(fleet: Fleet): FleetProjection {
  return {
    id: fleet.id, name: fleet.name, formation: fleet.formation,
    shipIds: [...fleet.ships],
    destination: fleet.destination && { ...fleet.destination },
  };
}

interface Member {
  readonly ship: Ship;
  readonly offset: Point;
}

interface Leg {
  readonly from: Point;
  readonly to: Point;
}

interface Travel {
  members: Member[];
  readonly destination: Point | null;
  readonly speed: number;
  readonly legs: Leg[];
  activeLeg: Leg | undefined;
}

function offsetPoint(anchor: Point, offset: Point): Point {
  return { x: anchor.x + offset.x, y: anchor.y + offset.y };
}

function fleetCenter(ships: readonly Ship[]) {
  const sum = ships.reduce((total, ship) => offsetPoint(total, ship.position), { x: 0, y: 0 });
  return { x: sum.x / ships.length, y: sum.y / ships.length };
}

function clearLeg(leg: Leg, members: readonly Member[], field: Battlefield) {
  return members.every(({ ship, offset }) =>
    clearSegment(offsetPoint(leg.from, offset), offsetPoint(leg.to, offset), field.obstacles, ship.radius + 3));
}

function routeLegs(from: Point, to: Point, members: readonly Member[], field: Battlefield): Leg[] {
  if (clearLeg({ from, to }, members, field)) return [{ from, to }];
  const radius = Math.max(...members.map(({ ship, offset }) => Math.hypot(offset.x, offset.y) + ship.radius));
  const route = findRoute(from, to, field, field.obstacles, radius);
  const endpoint = route.at(-1);
  if (!endpoint || distance(endpoint, to) > 0.01) return [];
  const legs = route.map((point, index) => ({ from: index ? route[index - 1]! : from, to: point }));
  return legs.every(leg => clearLeg(leg, members, field)) ? legs : [];
}

function formationLayout(
  ships: readonly Ship[], center: Point, angle: number, formation: Formation, field: Battlefield,
) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const slots = formationSlots(ships, formation).map(slot => ({
    x: slot.x * cos - slot.y * sin, y: slot.x * sin + slot.y * cos,
  }));
  const margin = Math.max(...ships.map(ship => ship.radius));
  const minX = Math.min(...slots.map(slot => slot.x));
  const maxX = Math.max(...slots.map(slot => slot.x));
  const minY = Math.min(...slots.map(slot => slot.y));
  const maxY = Math.max(...slots.map(slot => slot.y));
  const scale = Math.min(1, (field.width - 2 * margin) / (maxX - minX || 1),
    (field.height - 2 * margin) / (maxY - minY || 1));
  const members = ships.map((ship, index) => ({
    ship, offset: { x: slots[index]!.x * scale, y: slots[index]!.y * scale },
  }));
  const constrain = (point: Point) => ({
    x: clamp(point.x, margin - minX * scale, field.width - margin - maxX * scale),
    y: clamp(point.y, margin - minY * scale, field.height - margin - maxY * scale),
  });

  function safeAnchor(target: Point): Point {
    const requested = constrain(target);
    if (clearLeg({ from: requested, to: requested }, members, field)) return requested;
    for (let ring = 1; ring <= 9; ring += 1) {
      for (let index = 0; index < 12; index += 1) {
        const bearing = angle + index * Math.PI / 6;
        const possible = constrain({
          x: requested.x + Math.cos(bearing) * ring * 44, y: requested.y + Math.sin(bearing) * ring * 44,
        });
        if (clearLeg({ from: possible, to: possible }, members, field)) return possible;
      }
    }
    return requested;
  }

  return { members, assembly: safeAnchor(center), safeAnchor };
}

export class FleetMovement {
  private travels: Travel[] = [];

  constructor(private readonly field: Battlefield, private readonly ships: readonly Ship[]) {}

  reform(ships: readonly Ship[], formation: Formation) {
    if (ships.length < 2) return;
    const selection = new Set(ships);
    const current = this.travels.find(travel =>
      travel.members.length === selection.size && travel.members.every(member => selection.has(member.ship)));
    this.order(ships, current?.destination ?? null, formation);
  }

  order(ships: readonly Ship[], destination: Point | null, formation: Formation) {
    if (!ships.length) return;
    const reassigned = new Set(ships);
    for (const travel of this.travels) {
      travel.members = travel.members.filter(member => !reassigned.has(member.ship));
    }
    this.travels = this.travels.filter(travel => travel.members.length > 0);

    if (ships.length === 1) {
      const ship = ships[0]!;
      ship.inFormationMotion = false;
      ship.formationHeading = null;
      ship.speedLimit = ship.maxSpeed;
      this.routeShip(ship, destination ?? ship.position);
      return;
    }

    const center = fleetCenter(ships);
    const first = ships[0]!;
    const angle = destination && distance(center, destination) >= 1
      ? Math.atan2(destination.y - center.y, destination.x - center.x)
      : first.formationHeading ?? first.heading;
    const { members, assembly, safeAnchor } = formationLayout(ships, center, angle, formation, this.field);
    const target = destination ? safeAnchor(destination) : assembly;
    const legs = destination ? routeLegs(assembly, target, members, this.field) : [];
    const speed = Math.min(...ships.map(ship => ship.maxSpeed));
    for (const { ship, offset } of members) {
      ship.inFormationMotion = true;
      ship.formationHeading = angle;
      ship.speedLimit = speed;
      // If the whole footprint cannot fit through, ships take individual paths
      // and assemble into their reserved slots at the destination.
      this.routeShip(ship, offsetPoint(legs.length ? assembly : target, offset));
    }
    this.travels.push({ members, destination, speed, legs, activeLeg: undefined });
  }

  step(dt: number) {
    for (const travel of this.travels) {
      const leg = travel.activeLeg;
      if (!leg) continue;
      const length = distance(leg.from, leg.to);
      if (length < 0.01) continue;
      const dx = (leg.to.x - leg.from.x) / length;
      const dy = (leg.to.y - leg.from.y) / length;
      const progress = travel.members.map(({ ship, offset }) =>
        (ship.position.x - leg.from.x - offset.x) * dx + (ship.position.y - leg.from.y - offset.y) * dy);
      const tail = Math.min(...progress);
      for (const [index, { ship }] of travel.members.entries()) {
        // Allow a little room for turning and soft avoidance, then let stragglers catch up.
        ship.speedLimit = travel.speed * clamp((28 - (progress[index]! - tail)) / 18, 0, 1);
      }
    }

    stepShips(this.ships, this.field, dt);

    this.travels = this.travels.filter(travel => {
      if (travel.members.some(({ ship }) => ship.route.length)) return true;
      const next = travel.legs.shift();
      travel.activeLeg = next;
      for (const { ship, offset } of travel.members) {
        ship.inFormationMotion = next !== undefined;
        if (next) {
          ship.speedLimit = travel.speed;
          this.routeShip(ship, offsetPoint(next.to, offset));
        }
      }
      return next !== undefined;
    });
  }

  private routeShip(ship: Ship, target: Point) {
    ship.route = distance(ship.position, target) < 0.06
      ? [] : findRoute(ship.position, target, this.field, this.field.obstacles, ship.radius);
    if (!ship.route.length) ship.speed = 0;
  }
}

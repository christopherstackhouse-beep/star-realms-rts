import type { FleetProjection, Formation, Point, Stance, TargetPriority } from '@star-realms/protocol';
import { clamp, distance } from './battlefield';
import type { Battlefield } from './battlefield';
import { formationSlots } from './formations';
import { clearSegment, findRoute } from './navigation';
import type { Ship } from './ships';

export interface Fleet {
  readonly id: string;
  readonly name: string;
  formation: Formation;
  stance: Stance;
  priority: TargetPriority;
  readonly ships: Set<string>;
  mode: FleetProjection['mode'];
  rally: Point | null;
  destination: Point | null;
}

export function projectFleet(fleet: Fleet): FleetProjection {
  return {
    id: fleet.id, name: fleet.name, formation: fleet.formation, stance: fleet.stance, priority: fleet.priority,
    mode: fleet.mode, rally: fleet.rally && { ...fleet.rally },
    shipIds: [...fleet.ships],
    destination: fleet.destination && { ...fleet.destination },
  };
}

interface Destination {
  readonly anchor: Point;
  readonly heading: number;
}

function offsetPoint(anchor: Point, offset: Point): Point {
  return { x: anchor.x + offset.x, y: anchor.y + offset.y };
}

function fleetCenter(ships: readonly Ship[]) {
  const sum = ships.reduce((total, ship) => offsetPoint(total, ship.position), { x: 0, y: 0 });
  return { x: sum.x / ships.length, y: sum.y / ships.length };
}

function formationTargets(
  ships: readonly Ship[], target: Point, angle: number, formation: Formation, field: Battlefield,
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

  const fits = (anchor: Point) => members.every(({ ship, offset }) => {
    const point = offsetPoint(anchor, offset);
    return clearSegment(point, point, field.obstacles, ship.radius + 3);
  });
  const requested = constrain(target);
  let anchor = requested;
  if (!fits(anchor)) {
    search: for (let ring = 1; ring <= 9; ring += 1) {
      for (let index = 0; index < 12; index += 1) {
        const bearing = angle + index * Math.PI / 6;
        const candidate = constrain({
          x: requested.x + Math.cos(bearing) * ring * 44,
          y: requested.y + Math.sin(bearing) * ring * 44,
        });
        if (fits(candidate)) {
          anchor = candidate;
          break search;
        }
      }
    }
  }
  return members.map(({ ship, offset }) => ({ ship, target: offsetPoint(anchor, offset) }));
}

export class FleetMovement {
  private readonly destinations = new WeakMap<Ship, Destination>();

  constructor(private readonly field: Battlefield) {}

  reform(ships: readonly Ship[], formation: Formation) {
    // A selection may contain ships from different movement orders. Each
    // moving group keeps its own destination, even when only a subset is selected.
    const active = new Set(ships.filter(ship => ship.route.length).map(ship => this.destinations.get(ship)));
    const groups = new Map<Destination | undefined, Ship[]>();
    for (const ship of ships) {
      const order = this.destinations.get(ship);
      const key = active.has(order) ? order : undefined;
      const group = groups.get(key) ?? [];
      group.push(ship);
      groups.set(key, group);
    }

    for (const [destination, group] of groups) {
      if (group.length < 2) continue;
      const first = group[0]!;
      const heading = destination?.heading ?? first.formationHeading ?? first.heading;
      const anchor = destination?.anchor ?? fleetCenter(group);
      for (const { ship, target } of formationTargets(group, anchor, heading, formation, this.field)) {
        if (!destination) this.destinations.delete(ship);
        ship.formationHeading = heading;
        // Keep intermediate obstacle waypoints on a formation change. The ship
        // can keep flying its existing approach while the arrival slot changes.
        this.routeShip(ship, target, destination ? ship.route.slice(0, -1) : []);
      }
    }
  }

  order(ships: readonly Ship[], anchor: Point, formation: Formation) {
    const first = ships[0];
    if (!first) return;

    const center = fleetCenter(ships);
    const heading = distance(center, anchor) >= 1
      ? Math.atan2(anchor.y - center.y, anchor.x - center.x)
      : first.formationHeading ?? first.heading;
    const destination = { anchor, heading };
    const targets = ships.length === 1
      ? [{ ship: first, target: anchor }]
      : formationTargets(ships, anchor, heading, formation, this.field);
    for (const { ship, target } of targets) {
      this.destinations.set(ship, destination);
      ship.formationHeading = ships.length === 1 ? null : heading;
      this.routeShip(ship, target, []);
    }
  }

  private routeShip(ship: Ship, target: Point, approach: Point[]) {
    const start = approach.at(-1) ?? ship.position;
    const approachTail = distance(start, target) < 0.06
      ? [] : findRoute(start, target, this.field, this.field.obstacles, ship.radius);
    ship.route = [...approach, ...approachTail];
    if (!ship.route.length) ship.speed = 0;
  }
}

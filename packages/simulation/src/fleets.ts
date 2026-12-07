import type { FleetProjection, Formation, Point } from '@star-realms/protocol';
import { clamp, distance } from './battlefield';
import type { Battlefield } from './battlefield';
import { formationSlots } from './formations';
import { clearSegment, findRoute } from './navigation';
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

export function orderMovement(ships: readonly Ship[], target: Point, formation: Formation, field: Battlefield) {
  if (!ships.length) return;
  const sum = ships.reduce((total, ship) => ({
    x: total.x + ship.position.x, y: total.y + ship.position.y,
  }), { x: 0, y: 0 });
  const center = { x: sum.x / ships.length, y: sum.y / ships.length };
  const angle = distance(center, target) < 1 ? ships[0]!.heading : Math.atan2(target.y - center.y, target.x - center.x);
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
  const constrainAnchor = (point: Point) => ({
    x: clamp(point.x, margin - minX * scale, field.width - margin - maxX * scale),
    y: clamp(point.y, margin - minY * scale, field.height - margin - maxY * scale),
  });
  const requested = constrainAnchor(target);
  const offsetPoint = (point: Point, index: number) => ({
    x: point.x + slots[index]!.x * scale, y: point.y + slots[index]!.y * scale,
  });
  const fits = (point: Point) => ships.every((ship, index) => {
    const position = offsetPoint(point, index);
    return clearSegment(position, position, field.obstacles, ship.radius + 4);
  });
  // Move the whole formation to a nearby clear anchor if possible, instead of
  // routing several blocked slots independently to the same obstacle edge.
  let anchor = requested;
  if (!fits(requested)) {
    search: for (let ring = 1; ring <= 9; ring += 1) {
      for (let index = 0; index < 12; index += 1) {
        const bearing = angle + index * Math.PI / 6;
        const possible = constrainAnchor({
          x: requested.x + Math.cos(bearing) * ring * 44, y: requested.y + Math.sin(bearing) * ring * 44,
        });
        if (fits(possible)) {
          anchor = possible;
          break search;
        }
      }
    }
  }
  const slowest = Math.min(...ships.map(ship => ship.maxSpeed));
  for (const [index, ship] of ships.entries()) {
    ship.speedLimit = slowest;
    ship.route = findRoute(ship.position, offsetPoint(anchor, index), field, field.obstacles, ship.radius);
    if (!ship.route.length) ship.speed = 0;
  }
}

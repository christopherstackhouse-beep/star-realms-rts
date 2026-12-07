import type { Point } from '@star-realms/protocol';
import type { Catalog } from './catalog';

export interface Bounds {
  readonly width: number;
  readonly height: number;
}

export interface Obstacle extends Point {
  readonly id: string;
  readonly radius: number;
}

export function getBattlefield(map: Catalog['map']) {
  // Older Frontier files specify mines but have no explicit terrain geometry.
  const fields = map.terrain.length ? map.terrain : map.objectives
    .filter(site => site.type === 'mine')
    .map(site => ({
      id: `${site.id}_field`,
      type: 'asteroid_field' as const,
      x: site.x + (map.width / 2 - site.x) * 0.15,
      y: site.y + (map.height / 2 - site.y) * 0.15,
      radius: 155,
      blocksMovement: true,
    }));
  const obstacles: readonly Obstacle[] = [
    ...map.homeworlds.map(home => ({ ...home, radius: 165 })),
    ...map.objectives.filter(site => site.type === 'stronghold').map(site => ({
      id: site.id, x: site.x, y: site.y, radius: 105,
    })),
    ...fields.filter(field => field.blocksMovement),
  ];
  return { ...map, fields, obstacles };
}

export type Battlefield = ReturnType<typeof getBattlefield>;

export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function clampPoint(point: Point, bounds: Bounds, margin: number): Point {
  return {
    x: clamp(point.x, margin, bounds.width - margin),
    y: clamp(point.y, margin, bounds.height - margin),
  };
}

export function turnDelta(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

import type { Point } from '@star-realms/protocol';
import { clamp, clampPoint, distance } from './battlefield';
import type { Bounds, Obstacle } from './battlefield';

function segmentDistanceSquared(a: Point, b: Point, center: Point) {
  const x = b.x - a.x;
  const y = b.y - a.y;
  const lengthSquared = x * x + y * y;
  const t = lengthSquared ? clamp(((center.x - a.x) * x + (center.y - a.y) * y) / lengthSquared, 0, 1) : 0;
  const dx = a.x + t * x - center.x;
  const dy = a.y + t * y - center.y;
  return dx * dx + dy * dy;
}

export function clearSegment(a: Point, b: Point, obstacles: readonly Obstacle[], radius: number) {
  return obstacles.every(obstacle =>
    segmentDistanceSquared(a, b, obstacle) >= (obstacle.radius + radius) ** 2,
  );
}

export function findRoute(
  start: Point, target: Point, bounds: Bounds, obstacles: readonly Obstacle[], radius: number,
): Point[] {
  const clearance = radius + 3;
  const goal = clampPoint(target, bounds, radius);
  if (clearSegment(start, goal, obstacles, clearance)) return [goal];

  // Sample an outer ring so adjoining chords also have clearance. Drop nodes
  // that fall outside the playable rectangle or inside another obstacle.
  const around: Point[] = [];
  for (const obstacle of obstacles) {
    const ringRadius = (obstacle.radius + clearance) / Math.cos(Math.PI / 12) + 6;
    for (let index = 0; index < 12; index += 1) {
      const angle = index * Math.PI / 6;
      const node = { x: obstacle.x + Math.cos(angle) * ringRadius, y: obstacle.y + Math.sin(angle) * ringRadius };
      const clamped = clampPoint(node, bounds, radius);
      if (distance(node, clamped) < 0.01 && clearSegment(node, node, obstacles, clearance)) around.push(node);
    }
  }
  // Clicks inside an obstacle approach its nearest accessible perimeter point.
  const destination = clearSegment(goal, goal, obstacles, clearance)
    ? goal
    : around.reduce<Point | undefined>((best, node) => !best || distance(node, goal) < distance(best, goal) ? node : best, undefined);
  if (!destination) return [];
  if (clearSegment(start, destination, obstacles, radius)) return [destination];

  const nodes = [start, destination, ...around];
  const unvisited = new Set(nodes.keys());
  const cost = nodes.map(() => Infinity);
  const previous = nodes.map(() => -1);
  cost[0] = 0;
  while (unvisited.size) {
    let current = -1;
    let least = Infinity;
    for (const index of unvisited) {
      if (cost[index]! < least) { current = index; least = cost[index]!; }
    }
    if (current === -1) break;
    if (current === 1) {
      const route: Point[] = [];
      for (let index = 1; index > 0; index = previous[index]!) route.push(nodes[index]!);
      return route.reverse();
    }
    unvisited.delete(current);
    for (const index of unvisited) {
      const from = nodes[current]!;
      const to = nodes[index]!;
      const nextCost = least + distance(from, to);
      if (nextCost < cost[index]! && clearSegment(from, to, obstacles, current === 0 ? radius : clearance)) {
        cost[index] = nextCost;
        previous[index] = current;
      }
    }
  }
  return [];
}

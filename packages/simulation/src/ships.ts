import { isPlayableShip } from './fleet-lab';
import { PLAYER_IDS } from '@star-realms/protocol';
import type { PlayerId, Point, ShipProjection, Stance, TargetPriority } from '@star-realms/protocol';
import { clamp, clampPoint, distance, turnDelta } from './battlefield';
import type { Battlefield } from './battlefield';
import type { Catalog } from './catalog';
import { tradeAmount } from './currency';
import { clearSegment } from './navigation';

export type UnitDesign = Catalog['units'][number] & { readonly sandboxBattery?: boolean };

export interface TradeRun {
  readonly phase: 'outbound' | 'loading' | 'returning';
  readonly target: Point;
  readonly readyTick: number;
  readonly cargo: number;
}

export interface TradeSafety {
  activity: 'rerouting' | 'evading' | 'emergency' | 'trapped' | 'blockaded' | null;
  progress: { waypoint: Point; best: number; since: number } | null;
  failedWaypoints: { point: Point; origin: Point; retryAfter: number }[];
  nextReview: number;
  nextRecon: number;
  safeSince: number | null;
}

export interface ShipCombat {
  hull: number;
  disabledAt: number | null;
  stance: Stance;
  priority: TargetPriority;
  mission: 'reform' | 'defend' | 'raid' | 'move' | 'attack-move' | 'escort' | 'retreat' | 'hold';
  anchor: Point;
  escortId: string | null;
  designated: { id: string; origin: Point } | null;
  targetId: string | null;
  resumeRoute: Point[] | null;
  pursuingRaidTarget: boolean;
  nextShot: number;
  nextRoute: number;
  adjustAt: number;
  correction: Point | null;
}

export interface Ship {
  readonly id: string;
  readonly owner: PlayerId;
  readonly unit: UnitDesign;
  readonly dock: Point;
  readonly radius: number;
  readonly capacity: number;
  readonly maxSpeed: number;
  readonly acceleration: number;
  readonly turnRate: number;
  position: Point;
  heading: number;
  speed: number;
  route: Point[];
  formationHeading: number | null;
  wasTrading?: boolean;
  escortTarget?: string;
  assignment?: 'hold' | 'trade' | 'defend' | 'escort' | 'manual';
  tradeRun: TradeRun | null;
  readonly tradeSafety: TradeSafety;
  readonly combat: ShipCombat;
}

export function spawnShips(catalog: Catalog, field: Battlefield, stress: boolean) {
  const ships: Ship[] = [];
  for (const owner of PLAYER_IDS) {
    const home = field.homeworlds.find(site => site.id === owner)!;
    const direction = home.x < field.width / 2 ? 1 : -1;
    const scoutCount = stress ? 80 : catalog.balance.starting_scouts;
    const viperCount = stress ? 20 : catalog.balance.starting_vipers;
    const columns = stress ? 10 : 5;
    for (let index = 0; index < scoutCount + viperCount; index += 1) {
      const unitId = index < scoutCount ? 'scout' : 'viper';
      const unit = catalog.units.find(item => item.id === unitId)!;
      const column = index % columns;
      const row = Math.floor(index / columns);
      const desired = {
        x: home.x + direction * (235 + row * 66),
        y: home.y + direction * (column - (columns - 1) / 2) * 57,
      };
      const id = `${owner}-${unitId}-${index < scoutCount ? index + 1 : index - scoutCount + 1}`;
      const ship = spawnShip(id, owner, unit, desired, field, ships);
      if (!ship) throw new Error('No safe starting position near the homeworld.');
      ships.push(ship);
    }
  }
  return ships;
}

export function spawnShip(
  id: string, owner: PlayerId, unit: UnitDesign, desired: Point, field: Battlefield, occupied: readonly Ship[],
): Ship | undefined {
  if (!isPlayableShip(unit)) return;
  const radius = 7 + unit.hull * 2;
  const position = spawnPosition(desired, field, radius, occupied);
  if (!position) return;
  const home = field.homeworlds.find(site => site.id === owner)!;
  return {
    id, owner, unit, radius, position, dock: position,
    capacity: unit.capacity_used,
    maxSpeed: unit.speed_relative,
    acceleration: unit.speed_relative / (0.85 + unit.hull * 0.14),
    turnRate: unit.ship_class === 'Fighter' ? 2.7 : 2.05,
    heading: home.x < field.width / 2 ? 0 : Math.PI,
    speed: 0, route: [], formationHeading: null, tradeRun: null,
    tradeSafety: { activity: null, nextReview: 0, nextRecon: 0, safeSince: null, progress: null, failedWaypoints: [] },
    combat: {
      hull: unit.hull, disabledAt: null, stance: 'defensive', priority: 'balanced', mission: 'defend',
      anchor: position, escortId: null, designated: null, targetId: null, resumeRoute: null,
      pursuingRaidTarget: false, nextShot: 0, nextRoute: 0, adjustAt: 0, correction: null,
    },
  };
}

function spawnPosition(desired: Point, field: Battlefield, radius: number, occupied: readonly Ship[]): Point | undefined {
  for (let ring = 0; ring <= 16; ring += 1) {
    for (let index = 0; index < (ring === 0 ? 1 : 12); index += 1) {
      const angle = index * Math.PI / 6;
      const candidate = clampPoint({
        x: desired.x + Math.cos(angle) * ring * 48,
        y: desired.y + Math.sin(angle) * ring * 48,
      }, field, radius);
      if (clearSegment(candidate, candidate, field.obstacles, radius) &&
          occupied.every(ship => ship.combat.disabledAt !== null || distance(ship.position, candidate) >= ship.radius + radius + 6)) {
        return candidate;
      }
    }
  }
}

export function projectShip(ship: Ship): ShipProjection {
  return {
    id: ship.id, owner: ship.owner, unitId: ship.unit.id, radius: ship.radius,
    model: ship.unit.ship_class === 'Utility' ? 'scout' : 'viper',
    activity: ship.tradeSafety.activity ?? ship.tradeRun?.phase ?? (ship.route.length ? 'moving' : 'idle'),
    cargo: tradeAmount(ship.tradeRun?.cargo ?? 0),
    faction: ship.unit.faction, hull: ship.combat.hull, maxHull: ship.unit.hull,
    stance: ship.combat.stance, priority: ship.combat.priority, engagement: ship.combat.targetId !== null,
    ...ship.position, heading: ship.heading, speed: ship.speed, moving: ship.route.length > 0,
  };
}

const CELL_SIZE = 70;

function cellKey(x: number, y: number) {
  return `${x},${y}`;
}

export function stepShips(ships: readonly Ship[], field: Battlefield, dt: number) {
  if (!ships.some(ship => ship.route.length)) return;
  // Index positions before stepping so every ship sees the same previous tick.
  const grid = new Map<string, { ship: Ship; point: Point }[]>();
  for (const ship of ships) {
    if (ship.combat.disabledAt !== null) continue;
    const point = ship.position;
    const key = cellKey(Math.floor(point.x / CELL_SIZE), Math.floor(point.y / CELL_SIZE));
    const cell = grid.get(key) ?? [];
    cell.push({ ship, point });
    grid.set(key, cell);
  }

  for (const ship of ships) {
    const waypoint = ship.route[0];
    if (!waypoint) continue;
    const from = ship.position;
    const remaining = distance(from, waypoint);
    if (remaining < 0.06) {
      ship.position = waypoint;
      ship.route.shift();
      if (!ship.route.length) ship.speed = 0;
      continue;
    }

    const headingToPoint = Math.atan2(waypoint.y - from.y, waypoint.x - from.x);
    const angle = turnDelta(ship.heading, headingToPoint);
    ship.heading = turnDelta(0, ship.heading + clamp(angle, -ship.turnRate * dt, ship.turnRate * dt));
    const brake = ship.acceleration * 1.35;
    const targetSpeed = Math.min(ship.maxSpeed, Math.sqrt(2 * brake * remaining)) * Math.max(0, Math.cos(angle)) ** 2;
    ship.speed += clamp(targetSpeed - ship.speed, -brake * dt, ship.acceleration * dt);
    const travel = ship.speed * dt;
    if (travel >= remaining && Math.abs(angle) < 0.25 && clearSegment(from, waypoint, field.obstacles, ship.radius)) {
      ship.position = waypoint;
      ship.route.shift();
      if (!ship.route.length) ship.speed = 0;
      continue;
    }

    let steerX = 0;
    let steerY = 0;
    const cx = Math.floor(from.x / CELL_SIZE);
    const cy = Math.floor(from.y / CELL_SIZE);
    for (let gy = cy - 1; gy <= cy + 1; gy += 1) {
      for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
        for (const neighbor of grid.get(cellKey(gx, gy)) ?? []) {
          if (neighbor.ship === ship) continue;
          const gap = ship.radius + neighbor.ship.radius + 9;
          const delta = distance(from, neighbor.point);
          if (delta >= gap) continue;
          const ratio = (gap - delta) / gap;
          steerX += ratio * (delta ? (from.x - neighbor.point.x) / delta : ship.id < neighbor.ship.id ? -1 : 1);
          if (delta) steerY += ratio * (from.y - neighbor.point.y) / delta;
        }
      }
    }

    const magnitude = Math.max(1, Math.hypot(steerX, steerY));
    const slip = Math.min(travel * 0.42, remaining * 0.13);
    // Bias the step gently, keeping enough forward progress for ships to peel apart.
    const straight = clampPoint({
      x: from.x + Math.cos(ship.heading) * travel,
      y: from.y + Math.sin(ship.heading) * travel,
    }, field, ship.radius);
    const separated = clampPoint({
      x: straight.x + steerX / magnitude * slip,
      y: straight.y + steerY / magnitude * slip,
    }, field, ship.radius);
    if (clearSegment(from, separated, field.obstacles, ship.radius)) {
      ship.position = separated;
    } else if (clearSegment(from, straight, field.obstacles, ship.radius)) {
      ship.position = straight;
    } else {
      // At an obstacle edge, face the safe waypoint before resuming thrust.
      ship.speed = 0;
    }
  }
}

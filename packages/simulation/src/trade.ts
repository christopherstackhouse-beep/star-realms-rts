import type { Point } from '@star-realms/protocol';
import { clampPoint, distance } from './battlefield';
import type { Battlefield, Obstacle } from './battlefield';
import type { Catalog } from './catalog';
import { combatBalance, sensorRange } from './combat-balance';
import { tradeUnits } from './currency';
import { clearSegment, findRoute } from './navigation';
import type { Ship } from './ships';

export type TradeEvent = 'trade-evading' | 'trade-rerouted' | 'trade-suspended' | 'trade-resumed' | 'trade-emergency' | 'trade-trapped' | 'trade-navigation-failed';
const rules = combatBalance.tradeSafety;
const arrivalTolerance = 0.1;

function safetyHolding(activity: Ship['tradeSafety']['activity']) {
  return activity === 'evading' || activity === 'emergency' || activity === 'trapped' || activity === 'blockaded';
}

function separation(position: Point, threats: readonly Obstacle[], radius: number) {
  return threats.reduce((gap, threat) => Math.min(gap, distance(position, threat) - threat.radius - radius), Infinity);
}

function along(start: Point, toward: Point, length: number) {
  const scale = Math.min(1, length / distance(start, toward));
  return { x: start.x + (toward.x - start.x) * scale, y: start.y + (toward.y - start.y) * scale };
}

function routeLength(start: Point, route: readonly Point[]) {
  let length = 0;
  for (const next of route) {
    length += distance(start, next);
    start = next;
  }
  return length;
}

function clearRoute(start: Point, route: readonly Point[], risks: readonly Obstacle[], radius: number) {
  if (!route.length) return clearSegment(start, start, risks, radius);
  return route.every((next, index) => clearSegment(route[index - 1] ?? start, next, risks, radius));
}

export class TradeRoutes {
  constructor(private readonly field: Battlefield, private readonly balance: Catalog['balance']) {}

  stop(ship: Ship) {
    if (!ship.tradeRun) return;
    ship.tradeRun = null;
    Object.assign(ship.tradeSafety, { activity: null, safeSince: null, nextReview: 0, nextRecon: 0, progress: null, failedWaypoints: [] });
    ship.route = [];
  }

  start(ship: Ship) {
    if (!ship.tradeRun) this.depart(ship);
  }

  step(ship: Ship, tick: number, threats: readonly Obstacle[] = [], emit?: (event: TradeEvent) => void) {
    const run = ship.tradeRun;
    if (!run) return 0;

    // Cargo still belongs to this trip while the ship is running for safety.
    if (run.phase === 'returning' && !ship.route.length && distance(ship.position, ship.dock) <= arrivalTolerance) {
      const { activity } = ship.tradeSafety;
      this.depart(ship);
      if (safetyHolding(activity)) ship.route = [];
      this.review(ship, tick, threats, emit);
      return run.cargo;
    }

    this.review(ship, tick, threats, emit);
    if (safetyHolding(ship.tradeSafety.activity) || ship.route.length || tick < run.readyTick) return 0;
    if (distance(ship.position, run.target) > arrivalTolerance) return 0;

    if (run.phase === 'outbound') {
      ship.tradeSafety.activity = null;
      ship.tradeRun = {
        ...run, phase: 'loading', readyTick: tick + Math.ceil(this.balance.simulation_hz * this.balance.starting_route_round_trip_s * 0.04),
      };
    } else if (run.phase === 'loading') {
      this.travel(ship, ship.dock, 'returning',
        tradeUnits(ship.unit.trade_value * this.balance.ship_trade_multiplier * this.balance.route_yield_multipliers.moon));
      this.review(ship, tick, threats, emit);
    }
    return 0;
  }

  private review(ship: Ship, tick: number, threats: readonly Obstacle[], emit?: (event: TradeEvent) => void) {
    const run = ship.tradeRun;
    if (!run) return;
    const state = ship.tradeSafety;
    if (tick < state.nextReview) return;
    state.nextReview = tick + this.ticks(rules.reviewSeconds);

    state.failedWaypoints = state.failedWaypoints.filter(failed => failed.retryAfter > tick);
    const stalled = this.stalled(ship, tick);
    if (stalled) emit?.('trade-navigation-failed');
    const safeHere = clearSegment(ship.position, ship.position, threats, ship.radius);

    if (safetyHolding(state.activity)) {
      const endpoint = ship.route.at(-1);
      const plannedEscape = state.activity === 'emergency' && endpoint
        ? separation(endpoint, threats, ship.radius) >= separation(ship.position, threats, ship.radius) - 8
        : this.escapes(ship, ship.route, threats);
      if (stalled || (!endpoint && !safeHere) || (endpoint && !plannedEscape)) {
        this.retreat(ship, tick, threats, emit);
      } else if (!ship.route.length && safeHere && state.activity !== 'blockaded') {
        this.suspend(ship, tick, emit);
      }

      if (state.activity !== 'blockaded') return;
      const viable = this.tradeRoute(ship, threats);
      if (!viable) {
        state.safeSince = null;
        if (!ship.route.length && tick >= state.nextRecon) {
          state.nextRecon = tick + this.ticks(rules.reconAfterSeconds);
          ship.route = this.observationRoute(ship, threats);
        }
        return;
      }
      state.safeSince ??= tick;
      if (tick - state.safeSince < this.ticks(rules.safeSeconds)) return;
      state.safeSince = null;
      state.activity = null;
      ship.route = viable;
      emit?.('trade-resumed');
      return;
    }

    const hasPath = ship.route.length || distance(ship.position, run.target) <= arrivalTolerance;
    const canDock = run.phase === 'returning' || clearSegment(ship.dock, ship.dock, threats, ship.radius + 3);
    if (!stalled && hasPath && canDock && clearRoute(ship.position, ship.route, threats, ship.radius)) return;
    const route = this.tradeRoute(ship, threats);
    if (route) {
      ship.route = route;
      if (state.activity !== 'rerouting') emit?.('trade-rerouted');
      state.activity = 'rerouting';
    } else {
      this.retreat(ship, tick, threats, emit);
    }
  }

  private ticks(seconds: number) {
    return Math.ceil(seconds * this.balance.simulation_hz);
  }

  private stalled(ship: Ship, tick: number) {
    const state = ship.tradeSafety;
    const waypoint = ship.route[0];
    if (!waypoint) { state.progress = null; return false; }
    const remaining = distance(ship.position, waypoint);
    const progress = state.progress;
    if (!progress || distance(waypoint, progress.waypoint) > 0.1 || progress.best - remaining >= Math.min(rules.minProgress, Math.max(0.1, progress.best * 0.25))) {
      state.progress = { waypoint, best: remaining, since: tick };
      return false;
    }
    if (tick - progress.since < this.ticks(rules.stallSeconds)) return false;
    state.failedWaypoints.push({
      point: waypoint, origin: ship.position, retryAfter: tick + this.ticks(rules.failedWaypointSeconds),
    });
    state.progress = null;
    return true;
  }

  private suspend(ship: Ship, tick: number, emit?: (event: TradeEvent) => void) {
    const state = ship.tradeSafety;
    ship.speed = 0;
    if (state.activity !== 'blockaded') {
      state.activity = 'blockaded';
      state.nextRecon = tick + this.ticks(rules.reconAfterSeconds);
      emit?.('trade-suspended');
    }
  }

  private retreat(ship: Ship, tick: number, threats: readonly Obstacle[], emit?: (event: TradeEvent) => void) {
    const home = this.field.homeworlds.find(site => site.id === ship.owner)!;
    const risks = this.escapeRisks(ship, threats);
    const anchors = [ship.dock, ...Array.from({ length: 8 }, (_, index) => {
      const angle = index * Math.PI / 4;
      return clampPoint({ x: home.x + Math.cos(angle) * 340, y: home.y + Math.sin(angle) * 340 }, this.field, ship.radius);
    })];
    const state = ship.tradeSafety;
    const was = state.activity;
    state.safeSince = null;
    ship.route = [];
    if (ship.tradeRun?.phase === 'loading') {
      ship.tradeRun = { ...ship.tradeRun, phase: 'outbound', readyTick: 0 };
    }

    // Prefer a safe dock so a loaded ship can unload. While already under a
    // threat, steer out of it before attempting a route that crosses its center.
    for (const anchor of anchors) {
      if (!clearSegment(anchor, anchor, threats, ship.radius + 3)) continue;
      const route = this.routeTo(ship, anchor, risks);
      if (!route || !this.escapes(ship, route, threats)) continue;
      if (distance(ship.position, anchor) <= arrivalTolerance) this.suspend(ship, tick, emit);
      else {
        ship.route = route;
        state.activity = 'evading';
        if (was !== 'evading') emit?.('trade-evading');
      }
      return;
    }

    if (clearSegment(ship.position, ship.position, threats, ship.radius)) {
      if (was !== 'blockaded') emit?.('trade-navigation-failed');
      this.suspend(ship, tick, emit);
      return;
    }
    if (was !== 'trapped') emit?.('trade-navigation-failed');
    ship.route = this.emergencyRoute(ship, threats);
    if (ship.route.length) {
      state.activity = 'emergency';
      if (was !== 'emergency') emit?.('trade-emergency');
    } else {
      ship.speed = 0;
      state.activity = 'trapped';
      if (was !== 'trapped') emit?.('trade-trapped');
    }
  }

  private escapes(ship: Ship, route: readonly Point[], threats: readonly Obstacle[]) {
    if (!clearRoute(ship.position, route, this.escapeRisks(ship, threats), ship.radius)) return false;
    const gap = separation(ship.position, threats, ship.radius);
    return gap >= 0 || (route[0] !== undefined &&
      separation(along(ship.position, route[0], 35), threats, ship.radius) > gap);
  }

  private emergencyRoute(ship: Ship, threats: readonly Obstacle[]) {
    const start = ship.position;
    const gap = separation(start, threats, ship.radius);
    const towardHome = Math.atan2(ship.dock.y - start.y, ship.dock.x - start.x);
    let best: Point | undefined;
    let score = -Infinity;
    const indirect: { point: Point; score: number }[] = [];
    for (const length of [45, 100, 200, 320]) {
      for (let index = 0; index < 24; index++) {
        const angle = towardHome + index * Math.PI / 12;
        const point = clampPoint({ x: start.x + length * Math.cos(angle), y: start.y + length * Math.sin(angle) }, this.field, ship.radius);
        if (distance(start, point) < 10) continue;
        const endGap = separation(point, threats, ship.radius);
        if (endGap <= gap + 8) continue;
        const initialGap = separation(along(start, point, 35), threats, ship.radius);
        const value = Math.min(100, endGap) + (initialGap - gap) * 2 -
          distance(start, point) * 0.14 - distance(point, ship.dock) * 0.035;
        if (this.failedHeading(ship, point) || !clearSegment(start, point, this.field.obstacles, ship.radius)) {
          indirect.push({ point, score: value });
        } else if (value > score) {
          score = value;
          best = point;
        }
      }
    }
    if (best) return [best];

    // Try a few better endpoints around terrain when every straight escape fails.
    for (const candidate of indirect.sort((a, b) => b.score - a.score).slice(0, 6)) {
      const route = this.routeTo(ship, candidate.point, []);
      if (route && routeLength(start, route) <= 480) return route;
    }
    return [];
  }

  private failedHeading(ship: Ship, point: Point) {
    const sample = along(ship.position, point, 60);
    return ship.tradeSafety.failedWaypoints.some(failed => distance(ship.position, failed.origin) < 45 &&
      distance(sample, along(ship.position, failed.point, 60)) < 20);
  }

  private observationRoute(ship: Ship, threats: readonly Obstacle[]) {
    const run = ship.tradeRun!;
    const normal = this.routeTo(ship, run.target, []);
    if (!normal) return [];
    const sensor = sensorRange(ship.unit);
    const home = this.field.homeworlds.find(site => site.id === ship.owner)!;
    const berthAngle = Math.max(-0.35, Math.min(0.35, (ship.dock.y - home.y) * 0.003));
    for (const threat of threats) {
      const clearance = threat.radius + ship.radius + 12;
      if (clearance >= sensor || distance(ship.position, threat) <= sensor ||
          clearRoute(ship.position, normal, [threat], ship.radius)) continue;
      const heading = Math.atan2(ship.position.y - threat.y, ship.position.x - threat.x);
      const standoff = (sensor + clearance) / 2;
      for (const offset of [berthAngle, 0, -Math.PI / 4, Math.PI / 4, -Math.PI / 2, Math.PI / 2]) {
        const angle = heading + offset;
        const point = { x: threat.x + Math.cos(angle) * standoff, y: threat.y + Math.sin(angle) * standoff };
        const route = this.routeTo(ship, point, threats);
        if (route && routeLength(ship.position, route) <= routeLength(ship.position, normal) + rules.maxExtraDistance) {
          return route;
        }
      }
    }
    return [];
  }

  private escapeRisks(ship: Ship, threats: readonly Obstacle[]) {
    // A ship already inside a danger area can leave it using normal navigation.
    return threats.filter(threat => clearSegment(ship.position, ship.position, [threat], ship.radius));
  }

  private tradeRoute(ship: Ship, threats: readonly Obstacle[]) {
    const run = ship.tradeRun!;
    if (run.phase !== 'returning' && distance(ship.position, ship.dock) > arrivalTolerance &&
        !this.safeRoute(ship, run.target, threats, ship.dock)) return null;
    return this.safeRoute(ship, run.target, threats, ship.position);
  }

  private safeRoute(ship: Ship, target: Point, threats: readonly Obstacle[], start: Point) {
    if (![start, target].every(point => clearSegment(point, point, threats, ship.radius + 3))) return null;
    const ordinary = this.routeTo(ship, target, [], start);
    if (!ordinary) return null;
    if (clearRoute(start, ordinary, threats, ship.radius)) return ordinary;

    const normalLength = routeLength(start, ordinary);
    const limit = Math.min(normalLength * rules.maxDetourRatio, normalLength + rules.maxExtraDistance);
    // Any obstacle beyond the detour budget cannot intersect a route within that budget.
    const relevant = threats.filter(threat => distance(start, threat) + distance(target, threat) <=
      limit + 2 * (threat.radius + ship.radius + 3));
    const detour = this.routeTo(ship, target, relevant, start);
    return detour && routeLength(start, detour) <= limit &&
      clearRoute(start, detour, threats, ship.radius) ? detour : null;
  }

  private routeTo(ship: Ship, target: Point, risks: readonly Obstacle[], start = ship.position) {
    const obstacles = [...this.field.obstacles, ...risks];
    const plan = (from: Point, to: Point) => {
      const route = findRoute(from, to, this.field, obstacles, ship.radius);
      const endpoint = route.at(-1);
      return endpoint && distance(to, endpoint) <= arrivalTolerance &&
        clearRoute(from, route, risks, ship.radius) ? route : null;
    };

    const route = plan(start, target);
    if (!route || start !== ship.position || !this.failedHeading(ship, route[0]!)) return route;
    const heading = Math.atan2(target.y - start.y, target.x - start.x);
    for (const offset of [Math.PI / 3, -Math.PI / 3, Math.PI / 2, -Math.PI / 2]) {
      const via = clampPoint({
        x: start.x + Math.cos(heading + offset) * 85,
        y: start.y + Math.sin(heading + offset) * 85,
      }, this.field, ship.radius);
      const first = plan(start, via);
      if (!first || this.failedHeading(ship, first[0]!)) continue;
      const rest = plan(via, target);
      if (rest) return [...first, ...rest];
    }
    return null;
  }

  private depart(ship: Ship) {
    const home = this.field.homeworlds.find(site => site.id === ship.owner)!;
    const moon = this.field.objectives.find(site => site.type === 'moon' && site.owner === ship.owner);
    if (!moon) {
      this.stop(ship);
      return;
    }
    // Berths on the homeworld-facing side of the moon keep the route clear
    // of both planets. Offset each approach by its original home berth.
    const direction = Math.sign(home.y - moon.y);
    this.travel(ship, {
      x: moon.x + (ship.dock.x - home.x) * 0.85,
      y: moon.y + direction * 79 + (ship.dock.y - home.y) * 0.32,
    }, 'outbound', 0);
  }

  private travel(ship: Ship, target: Point, phase: 'outbound' | 'returning', cargo: number) {
    ship.tradeRun = { phase, target, readyTick: 0, cargo };
    ship.route = this.routeTo(ship, target, []) ?? [];
    ship.tradeSafety.nextReview = 0;
    ship.tradeSafety.progress = null;
    if (ship.tradeSafety.activity === 'rerouting') ship.tradeSafety.activity = null;
  }
}

import type { Point } from '@star-realms/protocol';
import { clampPoint, distance } from './battlefield';
import type { Battlefield, Obstacle } from './battlefield';
import type { Catalog } from './catalog';
import { combatBalance, sensorRange } from './combat-balance';
import { tradeUnits } from './currency';
import { clearSegment, findRoute } from './navigation';
import type { Ship } from './ships';

export type TradeEvent = 'trade-evading' | 'trade-rerouted' | 'trade-suspended' | 'trade-resumed';
const rules = combatBalance.tradeSafety;
const arrivalTolerance = 0.1;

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
    Object.assign(ship.tradeSafety, { activity: null, safeSince: null, nextReview: 0, nextRecon: 0 });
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
      if (activity === 'evading' || activity === 'blockaded') ship.route = [];
      this.review(ship, tick, threats, emit);
      return run.cargo;
    }

    this.review(ship, tick, threats, emit);
    if (ship.tradeSafety.activity === 'evading' || ship.tradeSafety.activity === 'blockaded' ||
        ship.route.length || tick < run.readyTick) return 0;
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
    if (state.activity === 'evading' && !ship.route.length) {
      state.activity = 'blockaded';
      state.nextRecon = tick + Math.ceil(rules.reconAfterSeconds * this.balance.simulation_hz);
      emit?.('trade-suspended');
    }
    if (tick < state.nextReview) return;
    state.nextReview = tick + Math.ceil(rules.reviewSeconds * this.balance.simulation_hz);

    if (state.activity === 'evading' || state.activity === 'blockaded') {
      const escapeRisks = this.escapeRisks(ship, threats);
      if ((ship.route.length && !clearRoute(ship.position, ship.route, escapeRisks, ship.radius)) ||
          (!ship.route.length && !clearRoute(ship.position, [], threats, ship.radius))) {
        this.retreat(ship, tick, threats, emit);
      }
      // Finish pulling back before reconsidering the trade leg.
      if (state.activity === 'evading') return;
      const route = this.tradeRoute(ship, threats);
      if (!route) {
        state.safeSince = null;
        if (!ship.route.length && tick >= state.nextRecon) {
          state.nextRecon = tick + Math.ceil(rules.reconAfterSeconds * this.balance.simulation_hz);
          ship.route = this.observationRoute(ship, threats);
        }
        return;
      }
      state.safeSince ??= tick;
      if (tick - state.safeSince < Math.ceil(rules.safeSeconds * this.balance.simulation_hz)) return;
      state.safeSince = null;
      state.activity = null;
      ship.route = route;
      emit?.('trade-resumed');
      return;
    }

    const hasPath = ship.route.length || distance(ship.position, run.target) <= arrivalTolerance;
    const canDock = run.phase === 'returning' || clearSegment(ship.dock, ship.dock, threats, ship.radius + 3);
    if (hasPath && canDock && clearRoute(ship.position, ship.route, threats, ship.radius)) return;
    const route = this.tradeRoute(ship, threats);
    if (route) {
      ship.route = route;
      if (state.activity !== 'rerouting') emit?.('trade-rerouted');
      state.activity = 'rerouting';
    } else {
      this.retreat(ship, tick, threats, emit);
    }
  }

  private retreat(ship: Ship, tick: number, threats: readonly Obstacle[], emit?: (event: TradeEvent) => void) {
    const home = this.field.homeworlds.find(site => site.id === ship.owner)!;
    const risks = this.escapeRisks(ship, threats);
    const anchors = [ship.dock, ...Array.from({ length: 8 }, (_, index) => {
      const angle = index * Math.PI / 4;
      return clampPoint({ x: home.x + Math.cos(angle) * 340, y: home.y + Math.sin(angle) * 340 }, this.field, ship.radius);
    })];
    // A safe dock is preferred so a returning ship can unload.
    ship.route = [];
    for (const anchor of anchors) {
      if (!clearSegment(anchor, anchor, threats, ship.radius + 3)) continue;
      const route = this.routeTo(ship, anchor, risks);
      if (!route) continue;
      if (distance(ship.position, anchor) > arrivalTolerance) ship.route = route;
      break;
    }
    if (ship.tradeRun?.phase === 'loading') {
      ship.tradeRun = { ...ship.tradeRun, phase: 'outbound', readyTick: 0 };
    }
    const next = ship.route.length ? 'evading' : 'blockaded';
    if (!ship.route.length) ship.speed = 0;
    if (ship.tradeSafety.activity !== next) emit?.(next === 'evading' ? 'trade-evading' : 'trade-suspended');
    ship.tradeSafety.activity = next;
    ship.tradeSafety.safeSince = null;
    ship.tradeSafety.nextRecon = tick + Math.ceil(rules.reconAfterSeconds * this.balance.simulation_hz);
  }

  private observationRoute(ship: Ship, threats: readonly Obstacle[]) {
    const run = ship.tradeRun!;
    const normal = this.routeTo(ship, run.target, []);
    if (!normal) return [];
    const sensor = sensorRange(ship.unit);
    for (const threat of threats) {
      const clearance = threat.radius + ship.radius + 12;
      if (clearance >= sensor || distance(ship.position, threat) <= sensor ||
          clearRoute(ship.position, normal, [threat], ship.radius)) continue;
      const heading = Math.atan2(ship.position.y - threat.y, ship.position.x - threat.x);
      const standoff = (sensor + clearance) / 2;
      for (const offset of [0, -Math.PI / 4, Math.PI / 4, -Math.PI / 2, Math.PI / 2]) {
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
    const route = findRoute(start, target, this.field, [...this.field.obstacles, ...risks], ship.radius);
    const endpoint = route.at(-1);
    return endpoint && distance(target, endpoint) <= arrivalTolerance &&
      clearRoute(start, route, risks, ship.radius) ? route : null;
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
    if (ship.tradeSafety.activity === 'rerouting') ship.tradeSafety.activity = null;
  }
}

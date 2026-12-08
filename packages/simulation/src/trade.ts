import type { Point } from '@star-realms/protocol';
import { distance } from './battlefield';
import type { Battlefield } from './battlefield';
import type { Catalog } from './catalog';
import { tradeUnits } from './currency';
import { findRoute } from './navigation';
import type { Ship } from './ships';

export class TradeRoutes {
  constructor(private readonly field: Battlefield, private readonly balance: Catalog['balance']) {}

  stop(ship: Ship) {
    if (!ship.tradeRun) return;
    ship.tradeRun = null;
    ship.combat.evading = false;
    ship.combat.safeSince = null;
    ship.route = [];
  }

  start(ship: Ship) {
    if (ship.tradeRun) return;
    this.depart(ship);
  }

  step(ship: Ship, tick: number) {
    const run = ship.tradeRun;
    if (!run || ship.combat.evading || ship.route.length || tick < run.readyTick) return 0;
    if (distance(ship.position, run.target) > 0.1) {
      ship.tradeRun = null;
      return 0;
    }

    switch (run.phase) {
      case 'outbound':
        ship.tradeRun = {
          ...run, phase: 'loading', readyTick: tick + Math.ceil(this.balance.simulation_hz * this.balance.starting_route_round_trip_s * 0.04),
        };
        return 0;
      case 'loading':
        this.travel(ship, ship.dock, 'returning',
          tradeUnits(ship.unit.trade_value * this.balance.ship_trade_multiplier * this.balance.route_yield_multipliers.moon));
        return 0;
      case 'returning':
        this.depart(ship);
        return run.cargo;
    }
  }

  resume(ship: Ship) {
    const run = ship.tradeRun;
    if (!run) return;
    this.travel(ship, run.target, run.phase === 'returning' ? 'returning' : 'outbound', run.cargo);
  }

  private depart(ship: Ship) {
    const home = this.field.homeworlds.find(site => site.id === ship.owner)!;
    const moon = this.field.objectives.find(site => site.type === 'moon' && site.owner === ship.owner);
    if (!moon) {
      ship.tradeRun = null;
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
    const route = findRoute(ship.position, target, this.field, this.field.obstacles, ship.radius);
    const endpoint = route.at(-1);
    ship.tradeRun = endpoint && distance(target, endpoint) <= 0.1 ? { phase, target, readyTick: 0, cargo } : null;
    ship.route = ship.tradeRun ? route : [];
  }
}

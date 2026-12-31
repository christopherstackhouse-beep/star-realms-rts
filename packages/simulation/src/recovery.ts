import type { Deployment, RecoveryEntry, RecoveryEvent } from '@star-realms/protocol';
import { createSeededRng } from './rng';
import type { Ship, UnitDesign } from './ships';

export type RepairEffect = { source: string; recurring: boolean };

type Job = Deployment & {
  unit: UnitDesign;
  previous?: Ship;
  completed?: number;
  blocked?: RecoveryEntry['blocked'];
};

const byCompletion = (a: Job, b: Job) =>
  (a.completed! - b.completed!) || (a.shipId < b.shipId ? -1 : 1);

// One ledger per owner. Pending purchases have no battlefield object yet.
// A repair references the original ship, which stays disabled until a successful launch.
export class Recovery {
  private readonly sources = new Map<string, number>();
  private readonly timed = new Map<string, Job>();
  private reserve: Job[] = [];
  private readonly stored = new Set<string>();
  private readonly events: RecoveryEvent[] = [];
  private readonly random: () => number;

  constructor(home: number, seed: number) {
    this.sources.set('home', home);
    this.random = createSeededRng(seed);
  }

  get maximum() {
    let total = 0;
    for (const value of this.sources.values()) total += value;
    return total;
  }

  setSource(id: string, amount: number, tick: number) {
    if ((this.sources.get(id) ?? 0) === amount) return;
    if (amount) this.sources.set(id, amount);
    else this.sources.delete(id);
    this.record(tick, 'capacity changed', id + ' · ' + this.maximum);
  }

  private record(tick: number, kind: RecoveryEvent['kind'], detail: string) {
    this.events.push({ tick, kind, detail });
    if (this.events.length > 200) this.events.shift();
  }

  purchase(order: Deployment, unit: UnitDesign) {
    this.timed.set(order.shipId, { ...order, unit });
  }

  disable(ship: Ship, tickRate: number) {
    const tick = ship.combat.disabledAt!;
    this.timed.set(ship.id, { shipId: ship.id, unitId: ship.unit.id, unit: ship.unit,
      orderedTick: tick, readyTick: tick + ship.unit.repair_seconds * tickRate, previous: ship });
    this.record(tick, 'disabled', ship.id);
    this.record(tick, 'repair started', ship.id);
  }

  withdraw(id: string) {
    this.timed.delete(id);
    this.reserve = this.reserve.filter(job => job.shipId !== id);
  }

  clearJobs() {
    this.timed.clear();
    this.reserve = [];
  }

  get pendingCount() {
    return this.timed.size + this.reserve.length;
  }

  get pendingCapacity() {
    let total = 0;
    for (const job of this.timed.values()) if (!job.previous) total += job.unit.capacity_used;
    for (const job of this.reserve) if (!job.previous) total += job.unit.capacity_used;
    return total;
  }

  snapshot() {
    const recovery: RecoveryEntry[] = [];
    const deployments: Deployment[] = [];
    for (const job of [...this.timed.values(), ...this.reserve]) {
      const { shipId, unitId, orderedTick, previous, blocked } = job;
      const order = { shipId, unitId, orderedTick, readyTick: job.completed ?? job.readyTick };
      if (!previous && !blocked) deployments.push(order);
      recovery.push({ ...order,
        ...(previous ? { lossHeading: previous.heading, loss: { x: previous.position.x, y: previous.position.y },
          role: previous.wasTrading ? 'Auto trade' : previous.assignment ?? previous.combat.mission } : {}), capacity: job.unit.capacity_used, origin: previous ? 'repair' : 'purchase',
        state: blocked ? 'reserve' : previous ? 'repairing' : 'pending', ...(blocked ? { blocked } : {}) });
    }
    return { recovery, deployments, storedRepairs: [...this.stored],
      recoveryEvents: this.events.map(event => ({ ...event })) };
  }

  resolve(tick: number, effects: readonly RepairEffect[], eligible: (source: string) => boolean,
    active: () => number, launch: (job: Job) => boolean,
    lab?: import('./fleet-lab').LabOptions) {
    const before = this.reserve.length;
    const complete = (job: Job) => {
      this.timed.delete(job.shipId);
      job.completed = tick;
      if (job.previous) this.record(tick, 'repair completed', job.shipId);
      this.reserve.push(job);
    };
    for (const job of this.timed.values()) {
      if (job.previous && lab?.noRecovery) continue;
      if (job.readyTick <= tick || (job.previous ? lab?.instantRepair : lab?.instantDeployment)) complete(job);
    }

    // Recurring sources can hold one charge each. One-shot triggers remain independent.
    const triggers = effects.filter(effect => !effect.recurring);
    for (const effect of effects) if (effect.recurring && !this.stored.has(effect.source)) {
      this.stored.add(effect.source);
      this.record(tick, 'stored', effect.source);
    }
    for (const source of this.stored) triggers.push({ source, recurring: true });
    triggers.sort((a, b) => a.source < b.source ? -1 : a.source > b.source ? 1 : 0);
    for (const { source, recurring } of triggers) {
      if (!eligible(source)) {
        this.stored.delete(source);
        this.record(tick, 'expired', source);
        continue;
      }
      const candidates = [...this.timed.values()].filter(job => job.previous);
      if (!candidates.length) {
        if (!recurring) this.record(tick, 'expired', source);
        continue;
      }
      // Rejection sampling avoids modulo bias, even for non-power-of-two fleets.
      const limit = 2 ** 32 - (2 ** 32 % candidates.length);
      let draw = this.random();
      while (draw >= limit) draw = this.random();
      const job = candidates[draw % candidates.length]!;
      if (recurring) this.stored.delete(source);
      this.record(tick, 'instant repair', source + ' → ' + job.shipId);
      complete(job);
    }

    if (!this.reserve.length) return;
    if (this.reserve.length !== before) this.reserve.sort(byCompletion);
    let available = this.maximum - active();
    this.reserve = this.reserve.filter(job => {
      if (job.previous && lab?.noRecovery) return true;
      const cost = job.unit.capacity_used;
      if (cost <= available && launch(job)) {
        available -= cost;
        this.record(tick, job.previous ? 'redeployed' : 'deployed', job.shipId);
        return false;
      }
      if (!job.blocked) this.record(tick, 'reserve entered', job.shipId);
      job.blocked = cost > available ? 'capacity' : 'berth';
      return true;
    });
  }
}

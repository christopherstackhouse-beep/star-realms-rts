import { PLAYER_IDS } from '@star-realms/protocol';
import { chooseFoundationCommand } from '@star-realms/ai';
import type { CommandPayload, PlayerProjection, PurchaseRejection, ShipProjection } from '@star-realms/protocol';
import { LocalMatchAdapter, Match } from '@star-realms/simulation';
import { labMode, combatScenarios, wreckField, type LabAction } from '@star-realms/simulation';
import type { Catalog, CombatScenarioId, RecoveryAction } from '@star-realms/simulation';

import { EffectHistory } from './effect-profiles';
import { SandboxClock } from './sandbox-clock';

const PLAYER = 'a';
const purchaseMessages: Record<PurchaseRejection, string> = {
  'offer-unavailable': 'This offer has been replaced.',
  'insufficient-trade': 'Insufficient Trade.',
  'insufficient-capacity': 'Insufficient contracted capacity.',
  'construction-unavailable': 'Construction unlocks in Milestone 05.',
};

export class BattlefieldSession {
  private readonly adapter: LocalMatchAdapter;
  private readonly listeners = new Set<() => void>();
  private readonly waiting: CommandPayload[] = [];
  private hud: PlayerProjection;
  private developmentVisibility = false;
  private readonly burst: number;
  private readonly stress: boolean;
  readonly sandboxClock: SandboxClock | null;
  private reveal = false;
  readonly effects: EffectHistory;
  current: PlayerProjection;
  previous: readonly ShipProjection[];
  ships: readonly ShipProjection[];
  updatedAt = 0;
  status = '';
  lastTarget: { readonly x: number; readonly y: number } | null = null;
  stepMs = 0;
  maxStepMs = 0;

  constructor(catalog: Catalog, stress: boolean, scenario: CombatScenarioId | null) {
    const localStress = import.meta.env.DEV && stress;
    this.stress = localStress;
    const count = import.meta.env.DEV && scenario === 'massWreckage'
      ? Number(new URLSearchParams(location.search).get('hulls')) : 0;
    const burst = import.meta.env.DEV && scenario === 'massWreckage'
      ? Number(new URLSearchParams(location.search).get('burst')) : 0;
    this.burst = [5,20,40,100].includes(burst) ? burst : 0;
    const half = scenario === 'largeBattle' && new URLSearchParams(location.search).get('fleetSize') === '100';
    const large = combatScenarios.largeBattle.setup;
    const benchmark = half
      ? { ...large, ships: large.ships.filter((_, i) => i % 100 >= 25 && i % 100 < 75) }
      : this.burst
        ? {
            ships: [
              ...wreckField(this.burst, Math.ceil(Math.sqrt(this.burst))),
              ...Array.from({ length: 8 }, (_, i) => ({
                owner: i < 4 ? ('a' as const) : ('b' as const),
                unitId: 'viper',
                x: i < 4 ? 1810 : 1990,
                y: 1950 + (i % 4) * 38,
              })),
            ],
            recovery: { extra: 400 },
          }
        : [25, 100, 200].includes(count)
          ? {
              ships: wreckField(count + 8, count > 100 ? 16 : 10).map((s) => ({
                ...s,
                x: 1900 + (s.x - 1900) * 0.54,
                y: 2000 + (s.y - 2000) * 0.54,
              })),
              recovery: { disabled: count, extra: 400 },
            }
          : null;
    this.adapter = new LocalMatchAdapter(new Match({
      matchId: scenario ? 'local-combat-sandbox' : 'local-battlefield', seed: 2026, catalog, stress: localStress,
      ...(scenario ? { sandbox: benchmark ?? combatScenarios[scenario].setup } : {}),
    }));
    const mode = labMode(scenario);
    this.reveal = mode === 'battle' || mode === 'convoy';
    this.current = this.adapter.getProjection(PLAYER);
    this.effects = new EffectHistory(this.current,new Map(catalog.units.map(u=>[u.id,u])));
    this.hud = this.current;
    this.sandboxClock = scenario ? new SandboxClock(this.current.tickRate) : null;
    this.developmentVisibility = localStress;
    this.ships = this.previous = this.visibleShips();
  }

  get period() { return 1000 / this.current.tickRate; }

  get renderPeriod() { return this.period / (this.sandboxClock?.speed ?? 1); }

  snapshot = () => this.hud;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  setDevelopmentVisibility(value: boolean) {
    if (!import.meta.env.DEV) return;
    this.developmentVisibility = value;
    this.ships = this.previous = this.visibleShips();
  }

  get revealed() {
    return this.reveal;
  }

  editFleet(action: LabAction) {
    if (!this.sandboxClock || !this.adapter.editFleet(action)) return false;
    if (action.kind === 'disable' && this.sandboxClock.paused) this.advance(performance.now());
    this.current = this.adapter.getProjection(PLAYER);
    this.previous = this.ships = this.visibleShips();
    this.effects.update(this.current);
    this.publish();
    return true;
  }

  setReveal(value: boolean) {
    if (!this.sandboxClock) return;
    this.reveal = value;
    this.ships = this.previous = this.visibleShips();
  }

  recoveryAction(action: RecoveryAction) {
    if (!this.sandboxClock || !this.adapter.sandboxRecovery(action)) return;
    if (this.sandboxClock.paused) {
      this.advance(performance.now());
      this.previous = this.ships;
      this.publish();
    }
  }

  setSandboxRaid(active: boolean) {
    return this.sandboxClock !== null && this.adapter.setSandboxRaid(active);
  }

  diagnostics = false;

  diagnostic(id: string) {
    if (this.sandboxClock && this.diagnostics) return this.adapter.sandboxDiagnostic(id, this.reveal);
  }

  getSandboxLog() {
    return this.sandboxClock ? this.adapter.getSandboxLog(this.reveal) : [];
  }

  update(now: number) {
    if (this.sandboxClock) this.sandboxClock.update(now, () => this.advance(now));
    else this.advance(now);
  }

  setSandboxPaused(paused: boolean) {
    if (!this.sandboxClock) return;
    this.sandboxClock.setPaused(paused, performance.now());
    this.publish();
  }

  advanceTicks(n: number) {
    if (!this.sandboxClock?.paused) return;
    const now = performance.now();
    for (let i=0;i<n;i++) this.advance(now);
    this.previous = this.ships;
    this.publish();
  }

  advanceSecond() {
    const now = performance.now();
    this.sandboxClock?.advanceSecond(() => this.advance(now));
    this.previous = this.ships;
    this.publish();
  }

  enqueue(payload: CommandPayload) {
    this.waiting.push(payload);
    if (this.sandboxClock?.paused && ['reinforcement','fleet-rally','home-rally','reset-rally','clear-rally','disband','move-fleet'].includes(payload.type)) {
      while (this.waiting.length && this.current.outcome === 'playing') this.advance(performance.now());
    }
  }

  advance(now: number) {
    if (this.sandboxClock && this.current.outcome !== 'playing') return;
    if (import.meta.env.DEV && this.burst) {
      if (this.current.tick === 5) this.adapter.sandboxRecovery({ kind: 'disable',
        ids: this.current.ships.filter(s => s.owner === 'a').slice(0,this.burst).map(s => s.id) });
      if (this.current.tick === 85) for (let i=0;i<this.burst;i++) {
        this.adapter.sandboxRecovery({ kind: 'instant', recurring: false });
      }
    }
    const action = this.waiting.shift();
    let probed = false;
    if (action) {
      const result = this.adapter.submit(PLAYER, {
        playerId: PLAYER, matchId: this.current.matchId, tick: this.current.tick,
        sequence: this.current.own.nextSequence, payload: action,
      });
      this.status = result.accepted ? 'Order received' :
        `Order rejected · ${action.type === 'purchase' && Object.hasOwn(purchaseMessages, result.reason)
          ? purchaseMessages[result.reason as PurchaseRejection] : result.reason.replaceAll('-', ' ')}`;
      if (!result.accepted && (action.type === 'home-rally' || action.type === 'fleet-rally')) {
        this.status = 'Rally rejected · choose open space away from terrain and map edges.';
      }
      if (result.accepted && 'target' in action && action.type !== 'home-rally' && action.type !== 'fleet-rally') this.lastTarget = action.target;
      probed = result.accepted && action.type === 'probe';
    }

    if (import.meta.env.DEV && this.stress && this.current.tick === this.current.tickRate * 2) {
      for (const playerId of PLAYER_IDS) {
        const view = this.adapter.getProjection(playerId);
        this.adapter.submit(playerId, {
          playerId, matchId: view.matchId, sequence: view.own.nextSequence, tick: view.tick,
          payload: {
            type: 'move', shipIds: view.ships.map(ship => ship.id), formation: 'balanced',
            target: playerId === 'a' ? { x: 2330, y: 1560 } : { x: 3670, y: 2440 },
          },
        });
      }
    }
    if (this.current.tick === 0) {
      const ai = chooseFoundationCommand(this.adapter.getProjection('b'));
      if (ai) this.adapter.submit('b', ai);
    }

    const start = performance.now();
    this.adapter.step();
    this.stepMs = performance.now() - start;
    this.maxStepMs = Math.max(this.maxStepMs, this.stepMs);
    this.previous = this.ships;
    this.current = this.adapter.getProjection(PLAYER);
    this.effects.update(this.current);
    this.ships = this.visibleShips();
    const receipt = this.current.lastPurchase;
    if (receipt?.tick === this.current.tick) {
      this.status = receipt.result === 'purchased' ? 'Purchased · deployment queued' : purchaseMessages[receipt.result];
    }
    if (probed && this.current.own.lastProbe !== null) {
      this.status = `Probe processed · ${this.current.own.lastProbe.toString(16).toUpperCase()}`;
    }
    this.updatedAt = now;

    // The renderer reads both snapshots directly. Only the HUD subscribes to every fifth tick.
    // Publish contact changes immediately even if two contacts swap in the same tick.
    const changed = this.current.enemyWreckage.length !== this.hud.enemyWreckage.length ||
      this.current.enemyWreckage.some((h,i) => {
        const old = this.hud.enemyWreckage[i]!;
        return old.x !== h.x || old.y !== h.y || old.unitId !== h.unitId;
      });
    if (action || changed ||
        this.current.disabledShips.length !== this.hud.disabledShips.length || this.current.outcome !== this.hud.outcome || (this.current.outcome === 'playing' && this.current.tick % 5 === 0)) {
      this.publish();
    }
  }

  private publish() {
    this.hud = this.current;
    for (const listener of this.listeners) listener();
  }

  private visibleShips() {
    return this.reveal || (import.meta.env.DEV && this.developmentVisibility) ? this.adapter.getDevelopmentShips() : this.current.ships;
  }
}

import { isPlayableShip, labDefaults, type LabAction, type LabOptions } from './fleet-lab';
import { commandSchema, PLAYER_IDS } from '@star-realms/protocol';
import type { Command, CommandPayload, CommandResult, MatchEndpoint, PlayerId, PlayerProjection, PurchaseReceipt, PurchaseRejection, TradeDeposit } from '@star-realms/protocol';
import type { Catalog } from './catalog';
import { getBattlefield } from './battlefield';
import type { Battlefield } from './battlefield';
import { FleetMovement, projectFleet } from './fleets';
import type { Fleet } from './fleets';
import { projectShip, spawnShip, spawnShips, stepShips } from './ships';
import type { Ship } from './ships';
import { Combat } from './combat';
import { CombatJournal } from './combat-journal';
import { spawnSandbox } from './sandbox';
import { Reinforcements, validRally } from './reinforcements';
import { Recovery } from './recovery';
import type { RepairEffect } from './recovery';
import type { RecoveryAction, SandboxSetup } from './sandbox';
import { weaponRange } from './combat-balance';
import { Market } from './market';
import { TradeRoutes } from './trade';
import type { TradeEvent } from './trade';
import { tradeAmount, tradeUnits } from './currency';
import { createSeededRng } from './rng';

function copyLabAction(action: LabAction): LabAction {
  switch (action.kind) {
    case 'spawn':
      return { ...action, point: { ...action.point } };
    case 'options':
      return { ...action, options: { ...action.options } };
    case 'clear':
      return { ...action };
    default:
      return { ...action, ids: [...action.ids] };
  }
}

function copyAction(action: RecoveryAction): RecoveryAction {
  return action.kind === 'disable' ? { ...action, ids: [...action.ids] } : { ...action };
}

const FUTURE_TICK_LIMIT = 4;

interface MatchOptions {
  readonly matchId: string;
  readonly seed: number;
  readonly catalog: Catalog;
  readonly stress?: boolean;
  readonly autoTrade?: boolean;
  readonly marketUnitIds?: readonly string[];
  readonly sandbox?: SandboxSetup;
}

interface ReplayEntry {
  readonly acceptedAtTick: number;
  readonly command: Command;
}

interface RuntimePlayer {
  sequence: number;
  lastQueuedTick: number;
  privateFixture: number;
  lastProbe: number | null;
  readonly fleets: Map<string, Fleet>;
  readonly groups: Map<number, readonly string[]>;
  nextFleet: number;
  nextPurchase: number;
  trade: number;
  readonly returns: Reinforcements;
  readonly recovery: Recovery;
  readonly deposits: TradeDeposit[];
  lastPurchase: PurchaseReceipt | null;
}

export class Match implements MatchEndpoint {
  readonly tickRate: number;
  private readonly rng: () => number;
  private readonly players: Record<PlayerId, RuntimePlayer>;
  private readonly pending = new Map<number, Partial<Record<PlayerId, Command>>>();
  private readonly commandLog: ReplayEntry[] = [];
  private tick = 0;
  private readonly field: Battlefield;
  private readonly ships: Ship[];
  private readonly movement: FleetMovement;
  private readonly shipById: Map<string, Ship>;
  private readonly market: Market;
  private readonly tradeRoutes: TradeRoutes;
  private readonly combat: Combat;
  private readonly journal: CombatJournal | undefined;
  private raiders: Ship[] = [];
  private readonly recoveryActions: RecoveryAction[] = [];
  private readonly recoveryLog: { tick: number; action: RecoveryAction }[] = [];
  private pendingRaid: boolean | null = null;
  private readonly raidLog: { tick: number; active: boolean }[] = [];

  constructor(private readonly options: MatchOptions) {
    this.tickRate = options.catalog.balance.simulation_hz;
    this.field = getBattlefield(options.catalog.map);
    this.ships =
      options.sandbox && options.sandbox.fleetLab !== 'open'
        ? spawnSandbox(options.sandbox, options.catalog, this.field)
        : spawnShips(options.catalog, this.field, options.stress ?? false);
    this.movement = new FleetMovement(this.field);
    this.shipById = new Map(this.ships.map(ship => [ship.id, ship]));
    this.market = new Market(options.catalog, options.seed, options.marketUnitIds);
    this.tradeRoutes = new TradeRoutes(this.field, options.catalog.balance);
    this.journal = options.sandbox ? new CombatJournal() : undefined;
    this.combat = new Combat(this.field, this.ships, options.catalog.balance, this.tradeRoutes, options.sandbox?.authority, this.journal);
    if (this.autoTrade) {
      for (const ship of this.ships) if (ship.unit.default_role === 'Trade' && ship.unit.trade_value > 0) this.tradeRoutes.start(ship);
    }
    this.rng = createSeededRng(options.seed);
    const makePlayer = (salt: number, owner: PlayerId, fleets = new Map<string, Fleet>()): RuntimePlayer => ({
      returns: new Reinforcements(owner, this.field, this.shipById, fleets, this.combat),
      sequence: 0, lastQueuedTick: -1, privateFixture: this.rng(), lastProbe: null,
      fleets, groups: new Map(), nextFleet: 1,
      nextPurchase: 1, trade: tradeUnits(options.catalog.balance.starting_trade),
      recovery: new Recovery(options.catalog.balance.starting_capacity, (options.seed ^ salt) >>> 0), deposits: [], lastPurchase: null,
    });
    this.players = { a: makePlayer(0x472f53, 'a'), b: makePlayer(0x34bb81, 'b') };
    const mode = options.sandbox?.fleetLab;
    if (mode) {
      this.configureLab(labDefaults(mode));
      if (mode === 'battle' || mode === 'convoy') {
        this.approach('a', this.ships, 2080);
        this.approach('b', this.ships, 1720);
      }
    }
    const trial = options.sandbox?.recovery;
    if (trial) {
      const player = this.players.a;
      player.trade = tradeUnits(20);
      if (trial.wing) {
        this.applyOrder('a', { type: 'create-fleet', name: 'Kestrel', formation: 'wedge',
          shipIds: this.ships.slice(trial.wingStart ?? 0, (trial.wingStart ?? 0) + trial.wing).map(s => s.id) });
        if (trial.home) player.returns.custom = { ...trial.home };
        if (trial.rally) {
          const fleet = player.fleets.get('a-fleet-1')!;
          fleet.rally = { ...trial.rally };
          if (trial.forward) fleet.mode = 'fleet';
        }
      }
      if (trial.extra) player.recovery.setSource('exercise', trial.extra, 0);
      if (trial.relay) player.recovery.setSource('relay', options.catalog.balance.command_relay_capacity, 0);
      if (trial.purchase) this.purchase('a', 0, 'explorer');
      if (trial.reserveTrial) {
        this.purchase('a', 0, 'explorer');
        player.recovery.setSource('relay', 0, 0);
      }
      if (trial.disabled) {
        const ids = this.ships.filter(ship => ship.owner === 'a').slice(0, trial.disabled).map(ship => ship.id);
        if (trial.picket) ids.push(...this.ships.filter(s => s.owner === 'b').map(s => s.id));
        for (const ship of this.combat.step(0, new Set(ids))) {
          // The reserve fixture opens partway through an existing capital repair.
          if (trial.reserveTrial && ship.id === ids[0]) ship.combat.disabledAt = (4 - ship.unit.repair_seconds) * this.tickRate;
          this.players[ship.owner].recovery.disable(ship, this.tickRate);
        }
      }
    }
  }

  // Only the local adapter can issue these actions. They are outside the wire schema.
  private lab?: LabOptions;
  private labSequence = 0;
  private nextWave = 0;
  private readonly labLog: { tick: number; action: LabAction }[] = [];
  private readonly labDisabled = new Set<string>();

  private configureLab(options: LabOptions) {
    if (this.lab?.raidSeconds !== options.raidSeconds)
      this.nextWave = this.tick + options.raidSeconds * this.tickRate;
    this.lab = { ...options };
    for (const id of PLAYER_IDS)
      this.players[id].recovery.setSource('lab', options.unlimitedCapacity ? 10000 : 0, this.tick);
  }

  private spawnGroup(action: Extract<LabAction, { kind: 'spawn' }>) {
    const { owner, unitId, count, point } = action;
    const unit = this.options.catalog.units.find((u) => u.id === unitId && isPlayableShip(u));
    if (!unit || !Number.isInteger(count) || count < 1 || count > 100 || !Number.isFinite(point.x + point.y))
      return [];
    const created: Ship[] = [];
    // Reserve instance slots for pending purchases as well as returning ships.
    const room =
      256 - this.ships.length - PLAYER_IDS.reduce((sum, id) => sum + this.players[id].recovery.pendingCount, 0);
    for (let i = 0; i < Math.min(room, count); i++) {
      const angle = i * 2.399963,
        r = Math.sqrt(i) * (20 + unit.hull * 4);
      const position = { x: point.x + Math.cos(angle) * r, y: point.y + Math.sin(angle) * r };
      const ship = spawnShip(owner + '-lab-' + ++this.labSequence, owner, unit, position, this.field, this.ships);
      if (!ship) break;
      this.ships.push(ship);
      this.shipById.set(ship.id, ship);
      created.push(ship);
      if (this.autoTrade && unit.default_role === 'Trade' && unit.trade_value > 0) this.tradeRoutes.start(ship);
    }
    return created;
  }

  private approach(owner: PlayerId, ships: Ship[], x: number) {
    const fighters = ships.filter((s) => s.owner === owner && !s.tradeRun && s.combat.disabledAt === null);
    // Smaller wings avoid pathfinding a single formation across the full map.
    for (let i = 0; i < fighters.length; i += 10) {
      const wing = fighters.slice(i, i + 10);
      const y = wing.reduce((sum, s) => sum + s.position.y, 0) / wing.length;
      this.applyOrder(owner, {
        type: 'combat',
        shipIds: wing.map((s) => s.id),
        order: { kind: 'attack-move', target: { x, y }, formation: 'balanced' },
      });
    }
  }

  editFleet(action: LabAction) {
    if (!this.lab || this.combat.finished) return false;
    if (action.kind === 'spawn') {
      if (!this.spawnGroup(action).length) return false;
    } else if (action.kind === 'options') {
      this.configureLab(action.options);
    } else if (action.kind === 'disable') {
      for (const id of action.ids) this.labDisabled.add(id);
    } else {
      if (action.kind === 'clear') this.players[action.owner].recovery.clearJobs();
      for (const ship of [...this.ships]) {
        if (action.kind === 'clear' ? ship.owner !== action.owner : !action.ids.includes(ship.id)) continue;
        const player = this.players[ship.owner];
        player.returns.loss(ship);
        player.recovery.withdraw(ship.id);
        this.tradeRoutes.stop(ship);
        for (const [id, fleet] of player.fleets) {
          fleet.ships.delete(ship.id);
          if (!fleet.ships.size) player.fleets.delete(id);
        }
        for (const [key, ids] of player.groups)
          player.groups.set(
            key,
            ids.filter((id) => id !== ship.id),
          );
        this.shipById.delete(ship.id);
        this.ships.splice(this.ships.indexOf(ship), 1);
      }
    }
    this.labLog.push({ tick: this.tick, action: copyLabAction(action) });
    this.combat.refresh();
    return true;
  }

  private launchRaid() {
    if (
      !this.lab?.raidSeconds ||
      this.options.sandbox?.fleetLab !== 'open' ||
      this.tick < this.nextWave ||
      this.lab.noCombat
    )
      return;
    this.nextWave = this.tick + this.lab.raidSeconds * this.tickRate;
    const attackers = this.spawnGroup({
      kind: 'spawn',
      unitId: 'blob_fighter',
      owner: 'b',
      point: { x: 1800, y: 2000 },
      count: 4,
    });
    this.approach('b', attackers, 650);
  }

  private get autoTrade() {
    return this.options.autoTrade ?? (this.options.sandbox ? this.options.sandbox.autoTrade ?? false : !this.options.stress);
  }

  submit(playerId: PlayerId, input: unknown): CommandResult {
    const parsed = commandSchema.safeParse(input);
    if (!parsed.success) return { accepted: false, reason: 'malformed' };

    const command = parsed.data;
    if (command.playerId !== playerId) return { accepted: false, reason: 'wrong-player' };
    if (command.matchId !== this.options.matchId) return { accepted: false, reason: 'wrong-match' };
    if (this.combat.finished) return { accepted: false, reason: 'match-ended' };

    const player = this.players[playerId];
    if (command.tick < this.tick || command.tick > this.tick + FUTURE_TICK_LIMIT || command.tick < player.lastQueuedTick) {
      return { accepted: false, reason: 'wrong-tick' };
    }
    if (command.sequence !== player.sequence + 1) return { accepted: false, reason: 'out-of-sequence' };
    if (command.tick === player.lastQueuedTick) return { accepted: false, reason: 'tick-already-queued' };

    const rejection = this.validateOrder(playerId, command.payload);
    if (rejection) return { accepted: false, reason: rejection };

    const slot = this.pending.get(command.tick) ?? {};
    slot[playerId] = command;
    this.pending.set(command.tick, slot);
    player.sequence = command.sequence;
    player.lastQueuedTick = command.tick;
    this.commandLog.push({ acceptedAtTick: this.tick, command });
    return { accepted: true };
  }

  sandboxRecovery(action: RecoveryAction) {
    if (!this.options.sandbox?.recovery || this.combat.finished) return false;
    const copy = copyAction(action);
    this.recoveryActions.push(copy);
    this.recoveryLog.push({ tick: this.tick, action: copy });
    return true;
  }

  step(): void {
    if (this.combat.finished) return;
    if (this.pendingRaid !== null) this.applySandboxRaid(this.pendingRaid);
    this.launchRaid();
    const forced = new Set(this.labDisabled);
    this.labDisabled.clear();
    const effects: RepairEffect[] = [];
    for (const action of this.recoveryActions.splice(0)) {
      if (action.kind === 'enemy-loss') {
        if (this.options.sandbox?.recovery?.enemyTrial) forced.add('b-sandbox-3');
      } else if (action.kind === 'picket') {
        const scout = this.shipById.get('a-sandbox-2');
        if (this.options.sandbox?.recovery?.picket && scout && scout.combat.disabledAt === null) {
          scout.position = { x: action.near ? 1900 : 1050, y: 2000 };
          scout.route = [];
        }
      } else if (action.kind === 'blockade') {
        if (this.options.sandbox?.blockade) this.applySandboxRaid(action.enabled, true);
      } else if (action.kind === 'capacity-drill') {
        if (this.options.sandbox?.recovery?.capacityDrill) {
          this.players.a.recovery.setSource('home', action.limited ? 4 : this.options.catalog.balance.starting_capacity, this.tick + 1);
        }
      } else if (action.kind === 'relay') {
        this.players.a.recovery.setSource('relay', action.enabled ? this.options.catalog.balance.command_relay_capacity : 0, this.tick + 1);
      } else if (action.kind === 'disable') {
        for (const id of action.ids) if (this.shipById.get(id)?.owner === 'a') forced.add(id);
      } else effects.push({ source: action.source ?? 'home', recurring: action.recurring });
    }
    const slot = this.pending.get(this.tick);
    if (slot) {
      for (const playerId of PLAYER_IDS) {
        const command = slot[playerId];
        if (command?.payload.type === 'purchase') this.purchase(playerId, command.sequence, command.payload.offerId);
        else if (command && !this.validateOrder(playerId, command.payload)) this.applyOrder(playerId, command.payload);
      }
      this.pending.delete(this.tick);
    }
    stepShips(this.ships, this.field, 1 / this.tickRate);
    this.tick += 1;
    const losses = this.combat.step(this.tick, forced, this.lab?.noCombat);
    for (const ship of losses) {
      this.players[ship.owner].returns.loss(ship);
      this.players[ship.owner].recovery.disable(ship, this.tickRate);
    }
    if (this.combat.finished) return;
    this.deployReadyShips(effects);
    const threats = this.combat.tradeThreats();
    for (const id of PLAYER_IDS) this.players[id].returns.step(this.tick, threats[id]);
    for (const ship of this.ships) {
      if (ship.combat.disabledAt !== null || !ship.tradeRun) continue;
      const deposit = this.tradeRoutes.step(ship, this.tick, threats[ship.owner],
        this.journal ? event => this.recordTradeEvent(ship, event) : undefined);
      if (!deposit) continue;
      const player = this.players[ship.owner];
      player.trade += deposit;
      player.deposits.push({ tick: this.tick, shipId: ship.id, amount: tradeAmount(deposit) });
    }
  }

  getProjection(playerId: PlayerId): PlayerProjection {
    const player = this.players[playerId];
    const fleet = this.ships.filter(ship => ship.owner === playerId);
    const active = fleet.filter(ship => ship.combat.disabledAt === null);
    const enemies = this.ships.filter(ship =>
      ship.owner !== playerId && ship.combat.disabledAt === null && this.combat.visible(playerId, ship.id));
    const capacityUsed = active.reduce((total, ship) => total + ship.capacity, 0);
    return {
      matchId: this.options.matchId,
      playerId,
      tick: this.tick,
      phase: 'battlefield',
      ships: [...active, ...enemies].map(ship => {
        const view = projectShip(ship);
        return ship.owner === playerId ? view : { ...view, cargo: 0, stance: 'defensive', priority: 'balanced', activity: view.moving ? 'moving' : 'idle' };
      }),
      enemyWreckage: this.combat.visibleWreckage(playerId),
      disabledShips: fleet.flatMap(ship => ship.combat.disabledAt === null ? [] : [{
        id: ship.id, unitId: ship.unit.id, tick: ship.combat.disabledAt,
      }]),
      combatEffects: this.combat.recentEffects(playerId),
      outcome: this.combat.outcome(playerId),
      homeRally: { ...player.returns.home }, customRally: !!player.returns.custom,
      reinforcements: player.returns.snapshot(),
      fleets: [...player.fleets.values()].map(projectFleet),
      controlGroups: Object.fromEntries([...player.groups].map(([group, ids]) => [group, [...ids]])),
      activeCapacity: capacityUsed,
      contractedCapacity: fleet.reduce((total, ship) => total + ship.capacity, 0) + player.recovery.pendingCapacity,
      market: this.market.projection(),
      ...player.recovery.snapshot(),
      deposits: player.deposits.slice(-16).map(deposit => ({ ...deposit })),
      lastPurchase: player.lastPurchase && { ...player.lastPurchase },
      tickRate: this.tickRate,
      own: {
        authority: this.combat.authority(playerId),
        trade: this.lab?.unlimitedTrade?9999:tradeAmount(player.trade),
        capacity: player.recovery.maximum,
        nextSequence: player.sequence + 1,
        privateFixture: player.privateFixture,
        lastProbe: player.lastProbe,
      },
    };
  }

  /** Local tooling only. The server exclusively sends getProjection(). */
  sandboxDiagnostic(id: string, reveal: boolean) {
    return this.combat.sandboxDiagnostic(id, reveal);
  }

  get reinforcementSearches() { return this.players.a.returns.searches + this.players.b.returns.searches; }

  getDevelopmentShips() {
    return this.ships.filter(ship => ship.combat.disabledAt === null).map(projectShip);
  }

  setSandboxRaid(active: boolean) {
    if (!this.options.sandbox?.raiders || this.combat.finished || (!this.options.sandbox.recovery?.corridor && !this.players.a.deposits.length)) return false;
    this.pendingRaid = active;
    return true;
  }

  private applySandboxRaid(active: boolean, blockade = false) {
    this.pendingRaid = null;
    if (active === (this.raiders.length > 0)) return;
    if (active) {
      const fixtures = blockade ? this.options.sandbox!.blockade! : this.options.sandbox!.raiders!;
      this.raiders = spawnSandbox({ ships: fixtures }, this.options.catalog, this.field, this.ships, `raid-${this.tick}`);
      for (const ship of this.raiders) {
        this.ships.push(ship);
        this.shipById.set(ship.id, ship);
      }
    } else {
      for (const ship of this.raiders) {
        this.players[ship.owner].returns.loss(ship);
        this.ships.splice(this.ships.indexOf(ship), 1);
        this.shipById.delete(ship.id);
        this.players[ship.owner].recovery.withdraw(ship.id);
      }
      this.raiders = [];
    }
    if (!blockade) this.raidLog.push({ tick: this.tick, active });
    this.combat.refresh();
  }

  private recordTradeEvent(ship: Ship, kind: TradeEvent) {
    this.journal?.record(this.tick, { kind, ship: { id: ship.id, owner: ship.owner, unitId: ship.unit.id } },
      ship.owner === 'a' || this.combat.visible('a', ship.id));
  }

  getSandboxLog(reveal: boolean) {
    return this.journal?.snapshot(reveal) ?? [];
  }

  private validateOrder(playerId: PlayerId, order: CommandPayload) {
    const player = this.players[playerId];
    if ('shipIds' in order && (new Set(order.shipIds).size !== order.shipIds.length ||
        order.shipIds.some(id => {
          const ship = this.shipById.get(id);
          return !ship || ship.owner !== playerId || (order.type !== 'fleet-members' && ship.combat.disabledAt !== null);
        }))) return 'invalid-ships';
    if (order.type === 'purchase') return this.purchaseRejection(playerId, order.offerId);
    if (order.type === 'trade' && order.shipIds.some(id => this.shipById.get(id)!.unit.trade_value <= 0)) {
      return 'not-trade-capable';
    }
    if ('fleetId' in order && !player.fleets.has(order.fleetId)) return 'invalid-fleet';
    if (order.type === 'reinforcement' && order.mode === 'fleet' &&
        !player.fleets.get(order.fleetId)!.rally) return 'invalid-target';
    if (order.type === 'move-fleet' &&
        !player.fleets.get(order.fleetId)!.ships.size) return 'invalid-ships';
    const spatialOrder = order.type === 'combat' ? order.order : order;
    if ('target' in spatialOrder && (
      spatialOrder.target.x < 0 || spatialOrder.target.x > this.field.width ||
      spatialOrder.target.y < 0 || spatialOrder.target.y > this.field.height
    )) return 'out-of-bounds';
    if ((order.type === 'home-rally' || order.type === 'fleet-rally') &&
        !validRally(this.field, order.target)) return 'invalid-target';
    if (order.type === 'combat') {
      if (!this.combat.allows(playerId, order.order) ||
          (order.order.kind === 'escort' && order.shipIds.includes(order.order.targetId))) return 'invalid-target';
      if (order.order.kind === 'attack' && !order.shipIds.some(id => weaponRange(this.shipById.get(id)!.unit))) return 'unarmed';
    }
    if (order.type === 'create-fleet') {
      if (player.fleets.size >= 30) return 'fleet-limit';
      if ([...player.fleets.values()].some(fleet => fleet.name.toLowerCase() === order.name.toLowerCase())) {
        return 'fleet-name-in-use';
      }
    }
  }

  private applyOrder(playerId: PlayerId, order: CommandPayload) {
    const player = this.players[playerId];
    const fleet = 'fleetId' in order ? player.fleets.get(order.fleetId)! : undefined;
    const attach = (target: Fleet, ids: readonly string[]) => {
      for (const id of ids) {
        for (const other of player.fleets.values()) {
          if (other !== target && other.ships.delete(id)) player.returns.checkRoster(other);
        }
        const ship = this.shipById.get(id)!;
        const transfer = !target.ships.has(id);
        target.ships.add(id);
        if (transfer && player.returns.automatic(id)) player.returns.start(ship);
        player.returns.refresh(target);
        this.combat.tactics(ship, target.stance, target.priority);
      }
    };
    const shipsFor = (ids: Iterable<string>) => [...ids].map(id => this.shipById.get(id)!).filter(ship => ship.combat.disabledAt === null);
    const manualShips = (ids: Iterable<string>) => {
      const ships = shipsFor(ids);
      for (const ship of ships) {
        player.returns.cancel(ship);
        this.tradeRoutes.stop(ship);
      }
      return ships;
    };
    switch (order.type) {
      case 'disband':
        player.fleets.delete(fleet!.id);
        for (const id of fleet!.ships) this.release(player, id);
        break;
      case 'home-rally':
      case 'reset-rally':
        player.returns.custom = order.type === 'home-rally' ? order.target : null;
        player.returns.refresh();
        break;
      case 'fleet-rally':
      case 'clear-rally':
        fleet!.rally = order.type === 'fleet-rally' ? order.target : null;
        if (order.type === 'fleet-rally' && order.stage) fleet!.mode = 'fleet';
        player.returns.refresh(fleet, true);
        break;
      case 'reinforcement':
        // Commands precede this tick's launches. Existing journeys keep their assignments.
        fleet!.mode = order.mode;
        break;
      case 'trade':
        for (const ship of shipsFor(order.shipIds)) {
          player.returns.cancel(ship);
          ship.assignment = order.enabled ? 'trade' : 'manual';
          if (order.enabled) {
            this.combat.mission(ship, 'defend', ship.dock);
            this.tradeRoutes.start(ship);
          }
          else if (ship.tradeRun) {
            this.tradeRoutes.stop(ship);
            ship.speed = 0;
          }
        }
        break;
      case 'probe':
        player.lastProbe = this.rng();
        break;
      case 'move':
      case 'move-fleet': {
        const ships = manualShips(order.type === 'move' ? order.shipIds : fleet!.ships);
        if (fleet) fleet.destination = order.target;
        else for (const ship of ships) {
          const member = player.returns.fleet(ship.id);
          if (member) member.destination = null;
        }
        this.movement.order(ships, order.target, order.type === 'move' ? order.formation : fleet!.formation);
        for (const ship of ships) {
          delete ship.assignment;
          delete ship.escortTarget;
          this.combat.mission(ship, 'move', order.target);
        }
        break;
      }
      case 'combat': {
        const command = order.order;
        const ships = manualShips(order.shipIds);
        for (const ship of ships) {
          const member = player.returns.fleet(ship.id);
          if (member) member.destination = null;
          if (command.kind === 'escort') ship.escortTarget = command.targetId;
          else delete ship.escortTarget;
          if (command.kind === 'escort' || command.kind === 'hold' || command.kind === 'defend') {
            ship.assignment = command.kind;
          } else delete ship.assignment;
        }
        if ('target' in command) {
          this.movement.order(ships, command.target, 'formation' in command ? command.formation : 'balanced');
          for (const ship of ships) this.combat.mission(ship, command.kind, ship.route.at(-1) ?? command.target);
        } else for (const ship of ships) {
          if (command.kind === 'attack' && weaponRange(ship.unit) > 0) this.combat.designate(ship, command.targetId);
          if (command.kind === 'escort') this.combat.escort(ship, command.targetId);
          if (command.kind === 'hold') {
            this.combat.mission(ship, 'hold', ship.position);
            ship.combat.stance = 'hold';
            ship.route = [];
            ship.speed = 0;
          }
        }
        break;
      }
      case 'tactics':
      case 'fleet-tactics':
        if (fleet) { fleet.stance = order.stance; fleet.priority = order.priority; }
        for (const ship of shipsFor(order.type === 'tactics' ? order.shipIds : fleet!.ships)) {
          this.combat.tactics(ship, order.stance, order.priority);
        }
        break;
      case 'create-fleet': {
        const id = `${playerId}-fleet-${player.nextFleet++}`;
        const created: Fleet = { id, name: order.name, formation: order.formation, stance: 'defensive', priority: 'balanced', ships: new Set(), mode: 'rejoin', rally: null, destination: null };
        player.fleets.set(id, created);
        attach(created, order.shipIds);
        break;
      }
      case 'fleet-members':
        if (order.action === 'add') attach(fleet!, order.shipIds);
        else {
          for (const id of order.shipIds) if (fleet!.ships.delete(id)) this.release(player, id);
          player.returns.checkRoster(fleet!);
        }
        break;
      case 'formation':
      case 'fleet-formation': {
        if (fleet) fleet.formation = order.formation;
        const ships = manualShips(order.type === 'formation' ? order.shipIds :
          [...fleet!.ships].filter(id => !player.returns.automatic(id)));
        if (fleet) player.returns.refresh(fleet);
        this.movement.reform(ships, order.formation);
        for (const ship of ships) {
          if (ships.length > 1 && (ship.combat.mission === 'defend' || ship.combat.mission === 'reform')) {
            this.combat.mission(ship, 'reform', ship.route.at(-1) ?? ship.position);
          }
        }
        break;
      }
      case 'assign-group':
        player.groups.set(order.group, order.shipIds);
        break;
    }
  }

  private release(player: RuntimePlayer, id: string) {
    const ship = this.shipById.get(id)!;
    if (!player.returns.automatic(id)) return;
    player.returns.cancel(ship);
    this.restore(ship, ship);
  }

  private restore(ship: Ship, previous?: Ship) {
    const returns = this.players[ship.owner].returns;
    const fleet = returns.fleet(ship.id);
    if (previous?.assignment) ship.assignment = previous.assignment;
    if (previous?.escortTarget) ship.escortTarget = previous.escortTarget;
    ship.combat.stance = fleet?.stance ?? previous?.combat.stance ?? 'defensive';
    ship.combat.priority = fleet?.priority ?? previous?.combat.priority ?? 'balanced';
    if (fleet) {
      returns.start(ship);
      return;
    }
    const escort = ship.assignment === 'escort' && ship.escortTarget;
    if (escort && this.combat.allows(ship.owner, { kind: 'escort', targetId: escort })) {
      this.combat.escort(ship, escort);
    } else if (ship.assignment === 'hold' || (!ship.assignment && previous?.combat.mission === 'hold')) {
      this.combat.mission(ship, 'hold', ship.position);
    } else if (ship.assignment === 'defend') {
      // Homeworld is currently the only persistent friendly structure.
      this.combat.mission(ship, 'defend', ship.dock);
    } else if (ship.unit.trade_value > 0 && (previous?.wasTrading || ship.assignment === 'trade' ||
        (this.autoTrade && ship.unit.default_role === 'Trade' && ship.assignment !== 'manual'))) {
      this.tradeRoutes.start(ship);
    } else if (returns.custom) returns.start(ship);
  }

  private purchaseRejection(playerId: PlayerId, offerId: string): PurchaseRejection | undefined {
    if (offerId === 'command_relay') return 'construction-unavailable';
    const unit = this.market.offeredUnit(offerId);
    if (!unit) return 'offer-unavailable';
    const player = this.players[playerId];
    if (
      this.lab &&
      this.ships.length + PLAYER_IDS.reduce((n, id) => n + this.players[id].recovery.pendingCount, 0) >= 256
    )
      return 'insufficient-capacity';
    if (!this.lab?.unlimitedTrade && player.trade < tradeUnits(unit.trade_cost)) return 'insufficient-trade';
    const contracted = this.ships.reduce((total, ship) => total + (ship.owner === playerId ? ship.capacity : 0), 0);
    if (contracted + player.recovery.pendingCapacity + unit.capacity_used > player.recovery.maximum) {
      return 'insufficient-capacity';
    }
  }

  private purchase(playerId: PlayerId, sequence: number, offerId: string) {
    const player = this.players[playerId];
    const rejection = this.purchaseRejection(playerId, offerId);
    player.lastPurchase = { tick: this.tick + 1, sequence, offerId, result: rejection ?? 'purchased' };
    if (rejection) return;

    const unit = this.market.offeredUnit(offerId)!;
    this.market.take(offerId);
    if (!this.lab?.unlimitedTrade) player.trade -= tradeUnits(unit.trade_cost);
    player.recovery.purchase({
      shipId: `${playerId}-purchase-${player.nextPurchase++}`,
      unitId: unit.id,
      orderedTick: this.tick,
      readyTick: this.tick + Math.ceil(unit.deploy_seconds * this.tickRate),
    }, unit);
  }

  private deployReadyShips(effects: RepairEffect[]) {
    let changed = false;
    for (const owner of PLAYER_IDS) {
      let berth = 0;
      this.players[owner].recovery.resolve(this.tick, owner === 'a' ? effects : [], source => {
        const ship = this.shipById.get(source);
        return source === 'home' || (ship?.owner === owner && ship.combat.disabledAt === null);
      }, () => this.ships.reduce((sum, ship) => sum +
        (ship.owner === owner && ship.combat.disabledAt === null ? ship.capacity : 0), 0),
      ({ shipId, unit, previous }) => {
        const home = this.field.homeworlds.find(site => site.id === owner)!;
        // Spread large simultaneous launches over concentric rings near home.
        const angle = berth * 2.399963;
        const radius = 355 + 24 * Math.sqrt(berth++);
        const point = { x: home.x + (home.x < this.field.width / 2 ? 1 : -1) * radius * Math.cos(angle),
          y: home.y + radius * Math.sin(angle) };
        const ship = spawnShip(shipId, owner, unit, point, this.field, this.ships);
        if (!ship) return false;
        if (previous) {
          this.ships[this.ships.indexOf(previous)] = ship;
          this.combat.redeployed(shipId);
          ship.combat.nextShot = previous.combat.nextShot;
        } else this.ships.push(ship);
        this.shipById.set(shipId, ship);
        this.restore(ship, previous);
        changed = true;
        return true;
      },this.lab);
    }
    if (changed) this.combat.refresh();
  }

  getReplay() {
    return {
      matchId: this.options.matchId,
      seed: this.options.seed,
      tick: this.tick,
      stress: this.options.stress ?? false,
      autoTrade: this.autoTrade,
      sandbox: this.options.sandbox,
      ...(this.lab
        ? { fleetEdits: this.labLog.map(({ tick, action }) => ({ tick, action: copyLabAction(action) })) }
        : {}),
      sandboxRecovery: this.recoveryLog.map(({ tick, action }) => ({ tick, action: copyAction(action) })),
      sandboxRaids: this.raidLog.map((event) => ({ ...event })),
      marketUnitIds: this.options.marketUnitIds && [...this.options.marketUnitIds],
      commands: this.commandLog.map(({ acceptedAtTick, command }) => ({
        acceptedAtTick,
        command: commandSchema.parse(command),
      })),
    };
  }
}

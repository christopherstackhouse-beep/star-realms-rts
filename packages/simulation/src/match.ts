import { commandSchema, PLAYER_IDS } from '@star-realms/protocol';
import type { Command, CommandPayload, CommandResult, Deployment, MatchEndpoint, PlayerId, PlayerProjection, PurchaseReceipt, PurchaseRejection, TradeDeposit } from '@star-realms/protocol';
import type { Catalog } from './catalog';
import { getBattlefield } from './battlefield';
import type { Battlefield } from './battlefield';
import { FleetMovement, projectFleet } from './fleets';
import type { Fleet } from './fleets';
import { projectShip, spawnShip, spawnShips, stepShips } from './ships';
import type { Ship } from './ships';
import { Market } from './market';
import { TradeRoutes } from './trade';
import { tradeAmount, tradeUnits } from './currency';
import { createSeededRng } from './rng';

const FUTURE_TICK_LIMIT = 4;

interface MatchOptions {
  readonly matchId: string;
  readonly seed: number;
  readonly catalog: Catalog;
  readonly stress?: boolean;
  readonly autoTrade?: boolean;
  readonly marketUnitIds?: readonly string[];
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
  readonly deployments: Deployment[];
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

  constructor(private readonly options: MatchOptions) {
    this.tickRate = options.catalog.balance.simulation_hz;
    this.field = getBattlefield(options.catalog.map);
    this.ships = spawnShips(options.catalog, this.field, options.stress ?? false);
    this.movement = new FleetMovement(this.field);
    this.shipById = new Map(this.ships.map(ship => [ship.id, ship]));
    this.market = new Market(options.catalog, options.seed, options.marketUnitIds);
    this.tradeRoutes = new TradeRoutes(this.field, options.catalog.balance);
    if (options.autoTrade ?? !options.stress) {
      for (const ship of this.ships) if (ship.unit.trade_value > 0) this.tradeRoutes.start(ship);
    }
    this.rng = createSeededRng(options.seed);
    const makePlayer = (): RuntimePlayer => ({
      sequence: 0, lastQueuedTick: -1, privateFixture: this.rng(), lastProbe: null,
      fleets: new Map(), groups: new Map(), nextFleet: 1,
      nextPurchase: 1, trade: tradeUnits(options.catalog.balance.starting_trade),
      deployments: [], deposits: [], lastPurchase: null,
    });
    this.players = { a: makePlayer(), b: makePlayer() };
  }

  submit(playerId: PlayerId, input: unknown): CommandResult {
    const parsed = commandSchema.safeParse(input);
    if (!parsed.success) return { accepted: false, reason: 'malformed' };

    const command = parsed.data;
    if (command.playerId !== playerId) return { accepted: false, reason: 'wrong-player' };
    if (command.matchId !== this.options.matchId) return { accepted: false, reason: 'wrong-match' };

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

  step(): void {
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
    for (const ship of this.ships) {
      const deposit = this.tradeRoutes.step(ship, this.tick);
      if (!deposit) continue;
      const player = this.players[ship.owner];
      player.trade += deposit;
      player.deposits.push({ tick: this.tick, shipId: ship.id, amount: tradeAmount(deposit) });
    }
    this.deployReadyShips();
  }

  getProjection(playerId: PlayerId): PlayerProjection {
    const player = this.players[playerId];
    const balance = this.options.catalog.balance;
    const fleet = this.ships.filter(ship => ship.owner === playerId);
    const capacityUsed = fleet.reduce((total, ship) => total + ship.capacity, 0);
    return {
      matchId: this.options.matchId,
      playerId,
      tick: this.tick,
      phase: 'battlefield',
      ships: fleet.map(projectShip),
      fleets: [...player.fleets.values()].map(projectFleet),
      controlGroups: Object.fromEntries([...player.groups].map(([group, ids]) => [group, [...ids]])),
      activeCapacity: capacityUsed,
      contractedCapacity: capacityUsed + this.pendingCapacity(player),
      market: this.market.projection(),
      deployments: player.deployments.map(deployment => ({ ...deployment })),
      deposits: player.deposits.slice(-16).map(deposit => ({ ...deposit })),
      lastPurchase: player.lastPurchase && { ...player.lastPurchase },
      tickRate: this.tickRate,
      own: {
        authority: balance.starting_authority,
        trade: tradeAmount(player.trade),
        capacity: balance.starting_capacity,
        nextSequence: player.sequence + 1,
        privateFixture: player.privateFixture,
        lastProbe: player.lastProbe,
      },
    };
  }

  /** Local tooling only. The server exclusively sends getProjection(). */
  getDevelopmentShips() {
    return this.ships.map(projectShip);
  }

  private validateOrder(playerId: PlayerId, order: CommandPayload) {
    const player = this.players[playerId];
    if ('shipIds' in order && (new Set(order.shipIds).size !== order.shipIds.length ||
        order.shipIds.some(id => this.shipById.get(id)?.owner !== playerId))) return 'invalid-ships';
    if (order.type === 'purchase') return this.purchaseRejection(playerId, order.offerId);
    if (order.type === 'trade' && order.shipIds.some(id => this.shipById.get(id)!.unit.trade_value <= 0)) {
      return 'not-trade-capable';
    }
    if ('fleetId' in order && !player.fleets.has(order.fleetId)) return 'invalid-fleet';
    if (order.type === 'move-fleet' && !player.fleets.get(order.fleetId)!.ships.size) return 'invalid-ships';
    if ('target' in order && (
      order.target.x < 0 || order.target.x > this.field.width ||
      order.target.y < 0 || order.target.y > this.field.height
    )) return 'out-of-bounds';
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
        for (const other of player.fleets.values()) other.ships.delete(id);
        target.ships.add(id);
      }
    };
    const shipsFor = (ids: Iterable<string>) => [...ids].map(id => this.shipById.get(id)!);
    const manualShips = (ids: Iterable<string>) => {
      const ships = shipsFor(ids);
      for (const ship of ships) this.tradeRoutes.stop(ship);
      return ships;
    };
    switch (order.type) {
      case 'trade':
        for (const ship of shipsFor(order.shipIds)) {
          if (order.enabled) this.tradeRoutes.start(ship);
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
        this.movement.order(manualShips(order.shipIds), order.target, order.formation);
        break;
      case 'move-fleet':
        fleet!.destination = order.target;
        this.movement.order(manualShips(fleet!.ships), order.target, fleet!.formation);
        break;
      case 'create-fleet': {
        const id = `${playerId}-fleet-${player.nextFleet++}`;
        const created: Fleet = { id, name: order.name, formation: order.formation, ships: new Set(), destination: null };
        player.fleets.set(id, created);
        attach(created, order.shipIds);
        break;
      }
      case 'fleet-members':
        if (order.action === 'add') attach(fleet!, order.shipIds);
        else for (const id of order.shipIds) fleet!.ships.delete(id);
        break;
      case 'formation':
        this.movement.reform(manualShips(order.shipIds), order.formation);
        break;
      case 'fleet-formation':
        fleet!.formation = order.formation;
        this.movement.reform(manualShips(fleet!.ships), order.formation);
        break;
      case 'assign-group':
        player.groups.set(order.group, order.shipIds);
        break;
    }
  }

  private pendingCapacity(player: RuntimePlayer) {
    return player.deployments.reduce((total, item) => total + this.market.units.get(item.unitId)!.capacity_used, 0);
  }

  private purchaseRejection(playerId: PlayerId, offerId: string): PurchaseRejection | undefined {
    if (offerId === 'command_relay') return 'construction-unavailable';
    const unit = this.market.offeredUnit(offerId);
    if (!unit) return 'offer-unavailable';
    const player = this.players[playerId];
    if (player.trade < tradeUnits(unit.trade_cost)) return 'insufficient-trade';
    const active = this.ships.reduce((total, ship) => total + (ship.owner === playerId ? ship.capacity : 0), 0);
    if (active + this.pendingCapacity(player) + unit.capacity_used > this.options.catalog.balance.starting_capacity) {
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
    player.trade -= tradeUnits(unit.trade_cost);
    player.deployments.push({
      shipId: `${playerId}-purchase-${player.nextPurchase++}`,
      unitId: unit.id,
      orderedTick: this.tick,
      readyTick: this.tick + Math.ceil(unit.deploy_seconds * this.tickRate),
    });
  }

  private deployReadyShips() {
    for (const owner of PLAYER_IDS) {
      const queue = this.players[owner].deployments;
      if (!queue.length) continue;
      const home = this.field.homeworlds.find(site => site.id === owner)!;
      const direction = home.x < this.field.width / 2 ? 1 : -1;
      const approach = { x: home.x + direction * 355, y: home.y };
      for (let index = 0; index < queue.length;) {
        const order = queue[index]!;
        if (order.readyTick > this.tick) { index += 1; continue; }
        const unit = this.market.units.get(order.unitId)!;
        const ship = spawnShip(order.shipId, owner, unit, approach, this.field, this.ships);
        if (!ship) { index += 1; continue; }
        this.ships.push(ship);
        this.shipById.set(ship.id, ship);
        if (unit.trade_value > 0 && (this.options.autoTrade ?? !this.options.stress)) this.tradeRoutes.start(ship);
        queue.splice(index, 1);
      }
    }
  }

  getReplay() {
    return {
      matchId: this.options.matchId,
      seed: this.options.seed,
      tick: this.tick,
      stress: this.options.stress ?? false,
      autoTrade: this.options.autoTrade ?? !this.options.stress,
      marketUnitIds: this.options.marketUnitIds && [...this.options.marketUnitIds],
      commands: this.commandLog.map(({ acceptedAtTick, command }) => ({
        acceptedAtTick,
        command: commandSchema.parse(command),
      })),
    };
  }
}

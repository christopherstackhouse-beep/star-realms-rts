import { commandSchema, PLAYER_IDS } from '@star-realms/protocol';
import type { Command, CommandPayload, CommandResult, MatchEndpoint, PlayerId, PlayerProjection } from '@star-realms/protocol';
import type { Catalog } from './catalog';
import { getBattlefield } from './battlefield';
import type { Battlefield } from './battlefield';
import { FleetMovement, projectFleet } from './fleets';
import type { Fleet } from './fleets';
import { projectShip, spawnShips, stepShips } from './ships';
import type { Ship } from './ships';
import { createSeededRng } from './rng';

const FUTURE_TICK_LIMIT = 4;

interface MatchOptions {
  readonly matchId: string;
  readonly seed: number;
  readonly catalog: Catalog;
  readonly stress?: boolean;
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
  private readonly shipById: ReadonlyMap<string, Ship>;

  constructor(private readonly options: MatchOptions) {
    this.tickRate = options.catalog.balance.simulation_hz;
    this.field = getBattlefield(options.catalog.map);
    this.ships = spawnShips(options.catalog, this.field, options.stress ?? false);
    this.movement = new FleetMovement(this.field);
    this.shipById = new Map(this.ships.map(ship => [ship.id, ship]));
    this.rng = createSeededRng(options.seed);
    const makePlayer = (): RuntimePlayer => ({
      sequence: 0, lastQueuedTick: -1, privateFixture: this.rng(), lastProbe: null,
      fleets: new Map(), groups: new Map(), nextFleet: 1,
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
        if (command && !this.validateOrder(playerId, command.payload)) this.applyOrder(playerId, command.payload);
      }
      this.pending.delete(this.tick);
    }
    stepShips(this.ships, this.field, 1 / this.tickRate);
    this.tick += 1;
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
      contractedCapacity: capacityUsed,
      tickRate: this.tickRate,
      own: {
        authority: balance.starting_authority,
        trade: balance.starting_trade,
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
    switch (order.type) {
      case 'probe':
        player.lastProbe = this.rng();
        break;
      case 'move':
        this.movement.order(shipsFor(order.shipIds), order.target, order.formation);
        break;
      case 'move-fleet':
        fleet!.destination = order.target;
        this.movement.order(shipsFor(fleet!.ships), order.target, fleet!.formation);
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
        this.movement.reform(shipsFor(order.shipIds), order.formation);
        break;
      case 'fleet-formation':
        fleet!.formation = order.formation;
        this.movement.reform(shipsFor(fleet!.ships), order.formation);
        break;
      case 'assign-group':
        player.groups.set(order.group, order.shipIds);
        break;
    }
  }

  getReplay() {
    return {
      matchId: this.options.matchId,
      seed: this.options.seed,
      tick: this.tick,
      stress: this.options.stress ?? false,
      commands: this.commandLog.map(({ acceptedAtTick, command }) => ({
        acceptedAtTick,
        command: commandSchema.parse(command),
      })),
    };
  }
}

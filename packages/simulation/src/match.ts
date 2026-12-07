import { commandSchema, PLAYER_IDS } from '@star-realms/protocol';
import type { Command, CommandResult, MatchEndpoint, PlayerId, PlayerProjection } from '@star-realms/protocol';
import type { Catalog } from './catalog';
import { createSeededRng } from './rng';

const FUTURE_TICK_LIMIT = 4;

interface MatchOptions {
  readonly matchId: string;
  readonly seed: number;
  readonly balance: Catalog['balance'];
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
}

export class Match implements MatchEndpoint {
  readonly tickRate: number;
  private readonly rng: () => number;
  private readonly players: Record<PlayerId, RuntimePlayer>;
  private readonly pending = new Map<number, Partial<Record<PlayerId, Command>>>();
  private readonly commandLog: ReplayEntry[] = [];
  private tick = 0;

  constructor(private readonly options: MatchOptions) {
    this.tickRate = options.balance.simulation_hz;
    this.rng = createSeededRng(options.seed);
    const makePlayer = (): RuntimePlayer => ({
      sequence: 0, lastQueuedTick: -1, privateFixture: this.rng(), lastProbe: null,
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
        if (slot[playerId]?.payload.type === 'probe') {
          this.players[playerId].lastProbe = this.rng();
        }
      }
      this.pending.delete(this.tick);
    }
    this.tick += 1;
  }

  getProjection(playerId: PlayerId): PlayerProjection {
    const player = this.players[playerId];
    const balance = this.options.balance;
    return {
      matchId: this.options.matchId,
      playerId,
      tick: this.tick,
      phase: 'foundation',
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

  getReplay() {
    return {
      matchId: this.options.matchId,
      seed: this.options.seed,
      tick: this.tick,
      commands: this.commandLog.map(({ acceptedAtTick, command }) => ({
        acceptedAtTick,
        command: { ...command, payload: { ...command.payload } },
      })),
    };
  }
}

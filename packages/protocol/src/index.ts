import { z } from 'zod';

export const PLAYER_IDS = ['a', 'b'] as const;
export type PlayerId = (typeof PLAYER_IDS)[number];

export const FOUNDATION_ROOM = 'foundation';
export const COMMAND_MESSAGE = 'command';
export const COMMAND_RESULT_MESSAGE = 'command-result';
export const PROJECTION_MESSAGE = 'projection';

export const commandSchema = z.strictObject({
  playerId: z.enum(PLAYER_IDS),
  matchId: z.string().min(1).max(128),
  sequence: z.int().positive(),
  tick: z.int().nonnegative(),
  payload: z.strictObject({ type: z.literal('probe') }),
});

export type Command = z.infer<typeof commandSchema>;

export type CommandResult =
  | { readonly accepted: true }
  | {
      readonly accepted: false;
      readonly reason:
        | 'malformed'
        | 'wrong-player'
        | 'wrong-match'
        | 'wrong-tick'
        | 'out-of-sequence'
        | 'tick-already-queued';
    };

export interface PlayerProjection {
  readonly matchId: string;
  readonly playerId: PlayerId;
  readonly tick: number;
  readonly phase: 'foundation';
  readonly tickRate: number;
  readonly own: {
    readonly authority: number;
    readonly trade: number;
    readonly capacity: number;
    readonly nextSequence: number;
    readonly privateFixture: number;
    readonly lastProbe: number | null;
  };
}

export interface MatchEndpoint {
  submit(playerId: PlayerId, command: unknown): CommandResult;
  getProjection(playerId: PlayerId): PlayerProjection;
}

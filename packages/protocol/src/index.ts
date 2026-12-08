import { z } from 'zod';

export const PLAYER_IDS = ['a', 'b'] as const;
export type PlayerId = (typeof PLAYER_IDS)[number];

export const FOUNDATION_ROOM = 'foundation';
export const COMMAND_MESSAGE = 'command';
export const COMMAND_RESULT_MESSAGE = 'command-result';
export const PROJECTION_MESSAGE = 'projection';

export const FORMATIONS = ['balanced', 'wedge', 'screen', 'spread'] as const;
export type Formation = (typeof FORMATIONS)[number];
export const FORMATION_NAMES: Record<Formation, string> = {
  balanced: 'Balanced',
  wedge: 'Offensive wedge',
  screen: 'Defensive screen',
  spread: 'Spread',
};

const entityId = z.string().min(1).max(64);
const shipIds = z.array(entityId).min(1).max(256);
const formation = z.enum(FORMATIONS);
const point = z.strictObject({ x: z.number(), y: z.number() });
const fleetId = entityId;

export const commandSchema = z.strictObject({
  playerId: z.enum(PLAYER_IDS),
  matchId: z.string().min(1).max(128),
  sequence: z.int().positive(),
  tick: z.int().nonnegative(),
  payload: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('probe') }),
    z.strictObject({ type: z.literal('purchase'), offerId: entityId }),
    z.strictObject({ type: z.literal('trade'), shipIds, enabled: z.boolean() }),
    z.strictObject({ type: z.literal('move'), target: point, shipIds, formation }),
    z.strictObject({ type: z.literal('move-fleet'), target: point, fleetId }),
    z.strictObject({ type: z.literal('create-fleet'), name: z.string().trim().min(1).max(32), shipIds, formation }),
    z.strictObject({ type: z.literal('fleet-members'), fleetId, action: z.enum(['add', 'remove']), shipIds }),
    z.strictObject({ type: z.literal('formation'), shipIds, formation }),
    z.strictObject({ type: z.literal('fleet-formation'), fleetId, formation }),
    z.strictObject({ type: z.literal('assign-group'), group: z.int().min(0).max(9), shipIds }),
  ]),
});

export type Command = z.infer<typeof commandSchema>;
export type CommandPayload = Command['payload'];

export type PurchaseRejection = 'offer-unavailable' | 'insufficient-trade' | 'insufficient-capacity' | 'construction-unavailable';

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
        | 'tick-already-queued'
        | 'invalid-ships'
        | 'invalid-fleet'
        | 'out-of-bounds'
        | 'fleet-name-in-use'
        | 'fleet-limit'
        | 'not-trade-capable'
        | PurchaseRejection;
    };

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface ShipProjection extends Point {
  readonly id: string;
  readonly owner: PlayerId;
  readonly unitId: string;
  readonly model: 'scout' | 'viper';
  readonly activity: 'idle' | 'moving' | 'outbound' | 'loading' | 'returning';
  readonly cargo: number;
  readonly heading: number;
  readonly speed: number;
  readonly radius: number;
  readonly moving: boolean;
}

export interface FleetProjection {
  readonly id: string;
  readonly name: string;
  readonly formation: Formation;
  readonly shipIds: readonly string[];
  readonly destination: Point | null;
}

export interface MarketOffer {
  readonly id: string;
  readonly unitId: string;
}

export interface Deployment {
  readonly shipId: string;
  readonly unitId: string;
  readonly orderedTick: number;
  readonly readyTick: number;
}

export interface TradeDeposit {
  readonly tick: number;
  readonly shipId: string;
  readonly amount: number;
}

export interface PurchaseReceipt {
  readonly tick: number;
  readonly sequence: number;
  readonly offerId: string;
  readonly result: 'purchased' | PurchaseRejection;
}

export interface PlayerProjection {
  readonly matchId: string;
  readonly playerId: PlayerId;
  readonly tick: number;
  readonly phase: 'battlefield';
  readonly tickRate: number;
  readonly own: {
    readonly authority: number;
    readonly trade: number;
    readonly capacity: number;
    readonly nextSequence: number;
    readonly privateFixture: number;
    readonly lastProbe: number | null;
  };
  readonly ships: readonly ShipProjection[];
  readonly fleets: readonly FleetProjection[];
  readonly controlGroups: Readonly<Partial<Record<number, readonly string[]>>>;
  readonly market: {
    readonly slots: readonly (MarketOffer | null)[];
    readonly remaining: number;
  };
  readonly deployments: readonly Deployment[];
  readonly deposits: readonly TradeDeposit[];
  readonly lastPurchase: PurchaseReceipt | null;
  readonly activeCapacity: number;
  readonly contractedCapacity: number;
}

export interface MatchEndpoint {
  submit(playerId: PlayerId, command: unknown): CommandResult;
  getProjection(playerId: PlayerId): PlayerProjection;
}

import type { Command, PlayerProjection } from '@star-realms/protocol';

/** Exercises the same command path as a human while the AI package has no gameplay rules. */
export function chooseFoundationCommand(view: PlayerProjection): Command | undefined {
  if (view.own.nextSequence !== 1) return;

  return {
    playerId: view.playerId,
    matchId: view.matchId,
    sequence: view.own.nextSequence,
    tick: view.tick,
    payload: { type: 'probe' },
  };
}

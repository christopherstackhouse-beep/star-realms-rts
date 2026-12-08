import { describe, expect, it } from 'vitest';
import { chooseFoundationCommand } from '@star-realms/ai';
import type { Command } from '@star-realms/protocol';
import { createSeededRng, loadCatalog, LocalMatchAdapter, Match } from '@star-realms/simulation';

const catalog = loadCatalog();
if (!catalog.success) throw catalog.error;
const matchOptions = { matchId: 'test-match', seed: 42, catalog: catalog.data, autoTrade: false };
const probe: Command = { playerId: 'a', matchId: matchOptions.matchId, sequence: 1, tick: 0, payload: { type: 'probe' } };

describe('headless match', () => {
  it('uses a stable, seeded RNG with a known sequence', () => {
    const rng = createSeededRng(42);
    expect([rng(), rng(), rng()]).toEqual([2581720956, 1925393290, 3661312704]);
    expect(createSeededRng(43)()).not.toBe(2581720956);
    expect(() => createSeededRng(-1)).toThrow(RangeError);
  });

  it('steps only when advanced and processes commands on their scheduled tick', () => {
    const match = new Match(matchOptions);
    expect(match.tickRate).toBe(20);
    expect(match.submit('a', { ...probe, tick: 2 })).toEqual({ accepted: true });
    expect(match.getProjection('a')).toMatchObject({ tick: 0, own: { lastProbe: null } });
    match.step();
    match.step();
    expect(match.getProjection('a')).toMatchObject({ tick: 2, own: { lastProbe: null } });
    match.step();
    expect(match.getProjection('a')).toMatchObject({ tick: 3, own: { lastProbe: 3661312704 } });
  });

  it('rejects malformed, spoofed, stale, too-early, and duplicate commands without consuming a sequence', () => {
    const match = new Match(matchOptions);

    expect(match.submit('a', { ...probe, payload: { type: 'move' } })).toEqual({ accepted: false, reason: 'malformed' });
    expect(match.submit('b', probe)).toEqual({ accepted: false, reason: 'wrong-player' });
    expect(match.submit('a', { ...probe, matchId: 'other' })).toEqual({ accepted: false, reason: 'wrong-match' });
    expect(match.submit('a', { ...probe, tick: 5 })).toEqual({ accepted: false, reason: 'wrong-tick' });
    expect(match.submit('a', { ...probe, sequence: 2 })).toEqual({ accepted: false, reason: 'out-of-sequence' });
    expect(match.getProjection('a').own.nextSequence).toBe(1);
    expect(match.submit('a', probe)).toEqual({ accepted: true });
    expect(match.submit('a', probe)).toEqual({ accepted: false, reason: 'out-of-sequence' });
    expect(match.submit('a', { ...probe, sequence: 2 })).toEqual({ accepted: false, reason: 'tick-already-queued' });

    match.step();
    expect(match.submit('a', { ...probe, sequence: 2 })).toEqual({ accepted: false, reason: 'wrong-tick' });
    expect(match.submit('a', { ...probe, sequence: 2, tick: 2 })).toEqual({ accepted: true });
    expect(match.submit('a', { ...probe, sequence: 3, tick: 1 })).toEqual({ accepted: false, reason: 'wrong-tick' });
    expect(match.getReplay().commands).toHaveLength(2);
  });

  it('replays the same seed and commands and resolves same-tick probes in player order', () => {
    const match = new Match(matchOptions);
    const playerB = { ...probe, playerId: 'b' as const };
    expect(match.submit('b', playerB).accepted).toBe(true);
    expect(match.submit('a', probe).accepted).toBe(true);
    for (let i = 0; i < 10; i += 1) match.step();
    expect(match.submit('b', { ...playerB, sequence: 2, tick: 12 }).accepted).toBe(true);
    for (let i = 10; i < 20; i += 1) match.step();

    const replay = match.getReplay();
    const replayed = new Match({ ...matchOptions, seed: replay.seed });
    for (let tick = 0; tick <= replay.tick; tick += 1) {
      const commandsAtTick = replay.commands.filter(entry => entry.acceptedAtTick === tick);
      for (const { command } of commandsAtTick.reverse()) {
        expect(replayed.submit(command.playerId, command).accepted).toBe(true);
      }
      if (tick < replay.tick) replayed.step();
    }
    expect(replay.tick).toBe(20);
    expect(replayed.getProjection('a')).toEqual(match.getProjection('a'));
    expect(replayed.getProjection('b')).toEqual(match.getProjection('b'));
    expect(replayed.getProjection('a').own.lastProbe).toBe(3661312704);
  });

  it('exposes only the addressed player and lets the AI use the shared local endpoint', () => {
    const local = new LocalMatchAdapter(new Match(matchOptions));
    const playerA = local.getProjection('a');
    const playerB = local.getProjection('b');
    const aiCommand = chooseFoundationCommand(playerB);

    expect(aiCommand).toMatchObject({ playerId: 'b', tick: 0, sequence: 1 });
    expect(local.submit('b', aiCommand)).toEqual({ accepted: true });
    local.step();

    expect(local.getProjection('a')).toEqual({ ...playerA, tick: 1 });
    expect(JSON.stringify(local.getProjection('a'))).not.toContain(String(playerB.own.privateFixture));
    expect(local.getProjection('b').own.lastProbe).not.toBeNull();
    expect(chooseFoundationCommand(local.getProjection('b'))).toBeUndefined();
  });
});

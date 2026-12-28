import { expect, it, vi } from 'vitest';
import { combatScenarios, loadCatalog, Match } from '@star-realms/simulation';
import type { CommandPayload } from '@star-realms/protocol';
import * as factory from '../../packages/simulation/src/ships';
import type { SandboxSetup } from '../../packages/simulation/src/sandbox';

const catalog = loadCatalog().data!;
const fleetId = 'a-fleet-1';
const id = 'a-sandbox-1';
const target = { x: 1380, y: 1260 };
const fixture = (sandbox: SandboxSetup = combatScenarios.fleetReintegration.setup) =>
  new Match({ matchId: 'flight', seed: 2026, catalog, sandbox });
const view = (m: Match) => m.getProjection('a');
const member = (m: Match) => view(m).ships.find(s => s.id === id)!;
function step(m: Match, n = 1) {
  for (let i = 0; i < n; i++) m.step();
  return view(m);
}
function send(m: Match, payload: CommandPayload) {
  const v = view(m);
  return m.submit('a', { playerId: 'a', matchId: v.matchId, tick: v.tick, sequence: v.own.nextSequence, payload });
}
function order(m: Match, payload: CommandPayload) {
  expect(send(m, payload)).toEqual({ accepted: true });
  return step(m);
}
function lose(m: Match, ids = [id]) {
  m.sandboxRecovery({ kind: 'disable', ids });
  return step(m);
}
function repair(m: Match) {
  m.sandboxRecovery({ kind: 'instant', recurring: false });
  return step(m);
}

it('retains group and membership, launches from home and integrates without moving established ships', () => {
  const m = fixture();
  const original = order(m, { type: 'assign-group', group: 1, shipIds: [id] });
  expect(original.fleets[0]!.mode).toBe('rejoin');
  expect(lose(m).fleets).toEqual(original.fleets);
  expect(step(m, 400).reinforcements[0]?.state).toBe('Joining');
  expect(member(m).x).toBe(955);
  expect(step(m, 80).ships[0]!.x).toBeGreaterThan(1100);
  const after = step(m, 300);
  expect(after.reinforcements).toEqual([]);
  expect(after.fleets).toEqual(original.fleets);
  expect(after.controlGroups).toEqual(original.controlGroups);
  expect(after.ships.slice(1)).toEqual(original.ships.slice(1));
  expect(member(m).x).toBeGreaterThan(2050);
  expect(m.reinforcementSearches).toBe(1);
});

it('preserves a moving fleet and refreshes the returning slot without per-tick searches', () => {
  const m = fixture();
  lose(m);
  order(m, { type: 'move-fleet', fleetId, target: { x: 2380, y: 1330 } });
  const initial = repair(m).reinforcements[0]!.destination!;
  switchMode(m, 'home');
  const moving = step(m, 80);
  expect(moving.ships[1]!.moving).toBe(true);
  expect(moving.reinforcements[0]!.destination!.y).toBeLessThan(initial.y - 80);
  expect(step(m, 600).reinforcements).toEqual([]);
  expect(member(m).y).toBeLessThan(1500);
  expect(m.reinforcementSearches).toBeLessThan(30);
});

it('changes modes during repair and flight and respects explicit overrides', () => {
  const m = fixture();
  lose(m);
  order(m, { type: 'reinforcement', fleetId, mode: 'home' });
  expect(repair(m).reinforcements[0]?.state).toBe('Home rally');
  expect(step(m, 80).ships[0]!.x).toBe(955);
  order(m, { type: 'reinforcement', fleetId, mode: 'rejoin' });
  expect(step(m, 90).ships[0]!.x).toBe(955);
  const changed = order(m, { type: 'reinforcement', fleetId, mode: 'home' });
  expect(changed.reinforcements[0]?.state).toBe('Home rally');
  expect(changed.ships[1]!.moving).toBe(false);
  expect(changed.fleets[0]?.shipIds).toContain(id);
  order(m, { type: 'move', shipIds: [id], formation: 'balanced', target });
  order(m, { type: 'reinforcement', fleetId, mode: 'rejoin' });
  expect(step(m, 350).reinforcements).toEqual([]);
  expect(member(m).y).toBeCloseTo(target.y);
});

it('clears failed offensives, honors independent flags, then accepts a fresh fleet order while disabled', () => {
  const m = fixture();
  const ids = view(m).fleets[0]!.shipIds;
  order(m, { type: 'move-fleet', fleetId, target });
  expect(lose(m, [...ids]).fleets[0]?.destination).toBeNull();
  expect(repair(m).reinforcements[0]?.state).toBe('Fleet rally');
  order(m, { type: 'clear-rally', fleetId });
  expect(view(m).reinforcements[0]?.state).toBe('Home rally');
  lose(m, view(m).ships.map(s => s.id));
  order(m, { type: 'move-fleet', fleetId, target });
  expect(repair(m).reinforcements[0]?.state).toBe('Joining');
  expect(step(m, 370).ships[0]!.y).toBeLessThan(1500);
});

it('maintains a unique contract through reserve transfer and disband', () => {
  const m = fixture(combatScenarios.recoveryUI.setup);
  expect(step(m, 81).recovery.some(j => j.shipId === id && j.state === 'reserve')).toBe(true);
  expect(view(m).fleets[0]!.shipIds).toContain(id);
  order(m, { type: 'create-fleet', name: 'Second', formation: 'balanced', shipIds: ['a-sandbox-7'] });
  order(m, { type: 'fleet-members', action: 'add', fleetId: 'a-fleet-2', shipIds: [id] });
  expect(view(m).fleets.map(f => f.shipIds.includes(id))).toEqual([false,true]);
  order(m, { type: 'disband', fleetId: 'a-fleet-2' });
  expect(send(m, { type: 'clear-rally', fleetId: 'a-fleet-2' }).accepted).toBe(false);
  m.sandboxRecovery({ kind: 'relay', enabled: true });
  expect(step(m).reinforcements).toEqual([]);
  expect(member(m).id).toBe(id);
});

it('uses visible threats only, takes a bounded detour, waits through a blockade and retries', () => {
  const setup = combatScenarios.reinforcementRoute.setup;
  const m = fixture(setup);
  m.setSandboxRaid(true);
  lose(m);
  expect(repair(m).reinforcements[0]?.reason).toBe('Taking a detour');
  expect(step(m, 410).reinforcements).toEqual([]);
  expect(m.reinforcementSearches).toBeLessThan(5);
  const blocked = fixture(setup);
  blocked.sandboxRecovery({ kind: 'blockade', enabled: true });
  lose(blocked);
  repair(blocked);
  for (let i = 0; i < 5; i++) expect(step(blocked, 20).reinforcements[0]?.state).toBe('Home rally');
  blocked.sandboxRecovery({ kind: 'blockade', enabled: false });
  expect(step(blocked, 21).reinforcements[0]?.state).toBe('Joining');
  expect(step(blocked, 400).reinforcements).toEqual([]);
  const hidden = fixture({ ...setup, ships: setup.ships.slice(0, 4).map(s => ({ ...s, x: s.x + 550 })) });
  hidden.setSandboxRaid(true);
  lose(hidden);
  expect(repair(hidden).reinforcements[0]?.reason).toBe('');
  expect(view(hidden).ships.every(s => s.owner === 'a')).toBe(true);
});

it('rejects invalid private flags and routes new combat purchases independently of traders', () => {
  const m = fixture();
  const original = view(m).homeRally;
  for (const point of [{ x: 600, y: 2000 }, { x: -2, y: 45 }, { x: NaN, y: 70 }]) {
    expect(send(m, { type: 'home-rally', target: point }).accepted).toBe(false);
  }
  expect(send(m, { type: 'fleet-rally', fleetId: 'b-fleet-1', target }).accepted).toBe(false);
  order(m, { type: 'home-rally', target });
  order(m, { type: 'fleet-rally', fleetId, target: original });
  expect(view(m).homeRally).toEqual(target);
  expect(m.getProjection('b').homeRally).not.toEqual(target);
  order(m, { type: 'purchase', offerId: view(m).market.slots[0]!.id });
  order(m, { type: 'purchase', offerId: 'explorer' });
  const launch = step(m, 160);
  expect(launch.reinforcements[0]!.destination).toEqual(target);
  const after = step(m, 1040);
  const fighter = after.ships.find(s => s.id === 'a-purchase-1')!;
  expect(Math.hypot(fighter.x-target.x, fighter.y-target.y)).toBeLessThan(22);
  expect(after.deposits.some(d => d.shipId === 'a-purchase-2')).toBe(true);
  expect(order(m, { type: 'reset-rally' }).homeRally).toEqual(original);
});

it('routes around solid terrain while respecting hold and clearing stale movement', () => {
  const m = fixture(combatScenarios.recovery.setup);
  order(m, { type: 'home-rally', target: { x: 225, y: 2000 } });
  const shipIds = ['a-sandbox-2'];
  order(m, { type: 'move', target, formation: 'spread', shipIds });
  lose(m, shipIds);
  expect(repair(m).reinforcements[0]?.reason).toBe('Taking a detour');
  for (let i = 0; i < 330; i++) {
    const ship = step(m).ships[1]!;
    expect(Math.hypot(ship.x-600,ship.y-2000)).toBeGreaterThanOrEqual(165 + ship.radius);
  }
  expect(view(m).ships[1]!.x).toBeLessThan(300);
  order(m, { type: 'combat', shipIds, order: { kind: 'hold' } });
  lose(m, shipIds);
  expect(repair(m).ships[1]).toMatchObject({ stance: 'hold', moving: false });
});

it('restores eligible escorts, prefers a fleet and drops inactive targets', () => {
  const m = fixture(combatScenarios.recovery.setup);
  const shipIds = ['a-sandbox-2'];
  const escort = { type: 'combat', shipIds, order: { kind: 'escort', targetId: 'a-sandbox-5' } } as const;
  order(m, escort);
  lose(m, shipIds);
  repair(m);
  expect(step(m, 10).ships[1]!.moving).toBe(true);
  order(m, { type: 'create-fleet', name: 'Guard', formation: 'wedge', shipIds });
  lose(m, shipIds);
  expect(repair(m).reinforcements[0]?.state).toBe('Home rally');
  order(m, { type: 'disband', fleetId });
  lose(m, ['a-sandbox-5']);
  lose(m, shipIds);
  // The fighter completes before its escort target.
  expect(step(m, 401).ships.find(s => s.id === shipIds[0])).toMatchObject({ moving: false, x: 955 });
});

it('replays seeded flight and mode changes identically', () => {
  const a = fixture();
  lose(a);
  order(a, { type: 'fleet-rally', fleetId, target });
  repair(a);
  step(a, 45);
  order(a, { type: 'reinforcement', fleetId, mode: 'home' });
  step(a, 160);
  const replay = a.getReplay();
  const b = fixture();
  for (let tick = 0; tick < replay.tick; tick++) {
    for (const c of replay.commands) if (c.acceptedAtTick === tick) b.submit('a', c.command);
    for (const c of replay.sandboxRecovery) if (c.tick === tick) b.sandboxRecovery(c.action);
    b.step();
  }
  expect(view(b)).toEqual(view(a));
});

it('clears a specific attack on recovery and obeys a fresh hold during reinforcement', () => {
  const m = fixture({ recovery: {}, ships: [
    { owner: 'a', x: 2110, y: 2000, unitId: 'viper' },
    { owner: 'a', x: 2130, y: 2200, unitId: 'viper' },
    { owner: 'b', x: 2260, y: 2000, unitId: 'scout' },
  ] });
  order(m, { type: 'combat', shipIds: [id], order: { kind: 'attack', targetId: 'b-sandbox-3' } });
  lose(m);
  repair(m);
  expect(step(m, 50).ships[0]).toMatchObject({ x: 955, moving: false, engagement: false });
  expect(view(m).fleets).toEqual([]);
  order(m, { type: 'create-fleet', name: 'Guard', formation: 'screen', shipIds: [id,'a-sandbox-2'] });
  lose(m);
  repair(m);
  expect(step(m, 40).ships[0]!.moving).toBe(true);
  order(m, { type: 'combat', shipIds: [id], order: { kind: 'hold' } });
  expect(step(m, 60).reinforcements).toEqual([]);
  expect(member(m)).toMatchObject({ moving: false, stance: 'hold' });
});

it('holds economic ships on an explicit defense assignment and resumes explicit trade without cargo', () => {
  const m = fixture(combatScenarios.recovery.setup);
  order(m, { type: 'combat', shipIds: [id], order: { kind: 'defend', target: view(m).homeRally, formation: 'screen' } });
  lose(m);
  expect(repair(m).ships[0]).toMatchObject({ activity: 'idle', cargo: 0 });
  order(m, { type: 'trade', enabled: true, shipIds: [id] });
  lose(m);
  expect(repair(m).ships[0]).toMatchObject({ activity: 'outbound', cargo: 0 });
});

it('keeps rally slots separated after a wipe and returns to home fallback on clearing the flag', () => {
  const m = fixture();
  const roster = view(m).fleets[0]!;
  lose(m, [...roster.shipIds]);
  for (let i = 0; i < roster.shipIds.length; i++) repair(m);
  expect(step(m, 260).reinforcements.every(j => j.state === 'Fleet rally')).toBe(true);
  order(m, { type: 'clear-rally', fleetId });
  const returned = step(m, 500);
  expect(returned.reinforcements.map(j => j.state)).toEqual(Array(4).fill('Home rally'));
  expect(new Set(returned.ships.map(s => s.x + ',' + s.y)).size).toBe(4);
  expect(returned.ships.every(s => s.x < 1200)).toBe(true);
});

const forward = () => fixture(combatScenarios.forwardRally.setup);
function switchMode(m: Match, mode: 'home' | 'fleet' | 'rejoin') {
  return order(m, { type: 'reinforcement', fleetId, mode });
}

it('stages two active contracts physically and leaves the established formation alone', () => {
  const m = forward();
  const before = view(m);
  expect(before.fleets[0]!.mode).toBe('fleet');
  lose(m, [id, 'a-sandbox-2']);
  repair(m);
  const launched = repair(m);
  expect(launched.ships.slice(0,2).every(s => s.x < 1100)).toBe(true);
  expect(launched.reinforcements.map(j => j.state)).toEqual(['Fleet rally','Fleet rally']);
  const staged = step(m, 400);
  expect(staged.activeCapacity).toBe(before.activeCapacity);
  expect(staged.recovery).toHaveLength(0);
  expect(staged.fleets).toEqual(before.fleets);
  expect(staged.ships.slice(2)).toEqual(before.ships.slice(2));
  expect(staged.ships.slice(0,2).every(s => s.x > 1500 && s.x < 1800 && !s.moving)).toBe(true);
  expect(staged.ships[0]!.x).not.toBe(staged.ships[1]!.x);
  expect(step(m, 600).ships).toEqual(staged.ships);
  expect(m.reinforcementSearches).toBe(2);
});

it('supports every directional change without recalling established or manually released ships', () => {
  const m = forward();
  const initial = view(m).ships.slice(1);
  lose(m);
  repair(m);
  step(m, 320);
  const searches = m.reinforcementSearches;
  const staged = member(m);
  for (const mode of ['home','rejoin','fleet','rejoin','home','fleet'] as const) {
    expect(switchMode(m, mode).fleets[0]?.mode).toBe(mode);
    expect(view(m).reinforcements[0]?.assignment).toBe('fleet');
    expect(member(m)).toEqual(staged);
    expect(m.reinforcementSearches).toBe(searches);
    expect(step(m, 10).ships.slice(1)).toEqual(initial);
  }
  order(m, { type: 'move', shipIds: [id], formation: 'spread', target });
  expect(view(m).fleets[0]!.mode).toBe('fleet');
  order(m, { type: 'fleet-rally', fleetId, target: { x: 1100, y: 2100 } });
  switchMode(m, 'home');
  expect(step(m, 450).reinforcements).toEqual([]);
  expect(member(m).x).toBeCloseTo(target.x);
  expect(member(m).y).toBeCloseTo(target.y);
});

it('requires a valid first flag, preserves preference on removal and relocates only automatic ships', () => {
  const m = fixture();
  order(m, { type: 'clear-rally', fleetId });
  expect(send(m, { type: 'reinforcement', fleetId, mode: 'fleet' }).accepted).toBe(false);
  expect(m.submit('a', { playerId: 'a', matchId: 'flight', tick: view(m).tick, sequence: view(m).own.nextSequence,
    payload: { type: 'reinforcement', fleetId, mode: 'unknown' } })).toEqual({ accepted: false, reason: 'malformed' });
  expect(send(m, { type: 'fleet-rally', fleetId, target: { x: 600,y: 2000 }, stage: true }).accepted).toBe(false);
  expect(view(m).fleets[0]!.mode).toBe('rejoin');
  lose(m);
  order(m, { type: 'fleet-rally', fleetId, target, stage: true });
  expect(repair(m).reinforcements[0]?.state).toBe('Fleet rally');
  step(m, 70);
  const cleared = order(m, { type: 'clear-rally', fleetId });
  expect(cleared.fleets[0]).toMatchObject({ mode: 'fleet', rally: null });
  expect(cleared.reinforcements[0]?.state).toBe('Home rally');
  step(m, 200);
  order(m, { type: 'fleet-rally', fleetId, target });
  expect(step(m, 350).ships[0]!.y).toBeLessThan(1400);
  order(m, { type: 'fleet-rally', fleetId, target: { x: 1450, y: 2410 } });
  expect(step(m, 400).ships[0]!.y).toBeGreaterThan(2300);
  switchMode(m, 'home');
  expect(step(m, 400).ships[0]!.y).toBeGreaterThan(2300);
  order(m, { type: 'clear-rally', fleetId });
  expect(step(m, 400).ships[0]!.x).toBe(955);
  order(m, { type: 'fleet-rally', fleetId, target });
  expect(step(m, 400).ships[0]!.y).toBeLessThan(1400);
});

it('uses the latest mode in reserve and keeps the flag after a wipe', () => {
  const m = fixture(combatScenarios.recoveryUI.setup);
  step(m, 81);
  order(m, { type: 'fleet-rally', fleetId, target });
  switchMode(m, 'fleet');
  m.sandboxRecovery({ kind: 'relay', enabled: true });
  expect(step(m).reinforcements.find(j => j.shipId === id)?.state).toBe('Fleet rally');
  const wiped = forward();
  lose(wiped, [...view(wiped).fleets[0]!.shipIds]);
  expect(repair(wiped).reinforcements[0]?.state).toBe('Fleet rally');
});

it('falls back and retries the fleet flag after a blockade with identical replay', () => {
  const m = forward();
  m.sandboxRecovery({ kind: 'blockade', enabled: true });
  lose(m);
  repair(m);
  expect(step(m, 100).reinforcements[0]?.state).toBe('Home rally');
  switchMode(m, 'home');
  m.sandboxRecovery({ kind: 'blockade', enabled: false });
  expect(step(m, 21).reinforcements[0]?.state).toBe('Fleet rally');
  order(m, { type: 'fleet-rally', fleetId, target });
  switchMode(m, 'home');
  switchMode(m, 'fleet');
  step(m, 400);
  const replay = m.getReplay();
  const copy = forward();
  for (let i=0; i<replay.tick; i++) {
    for (const c of replay.commands) if (c.acceptedAtTick === i) copy.submit('a', c.command);
    for (const c of replay.sandboxRecovery) if (c.tick === i) copy.sandboxRecovery(c.action);
    copy.step();
  }
  expect(view(copy)).toEqual(view(m));
  expect(member(m).y).toBeLessThan(1400);
});

it('keeps staging slots distinct when the wedge would run off a corner', () => {
  const m = forward();
  order(m, { type: 'fleet-rally', fleetId, target: { x: 30, y: 30 } });
  const roster = view(m).fleets[0]!.shipIds;
  lose(m, [...roster]);
  for (let i = 0; i < roster.length; i++) repair(m);
  const slots = view(m).reinforcements.map(j => j.destination!);
  expect(slots).toHaveLength(4);
  for (const [i, p] of slots.entries()) {
    expect(p.x).toBeGreaterThanOrEqual(30);
    expect(p.y).toBeGreaterThanOrEqual(30);
    for (const q of slots.slice(i + 1)) expect(Math.hypot(q.x-p.x, q.y-p.y)).toBeGreaterThan(32);
  }
});

const modes = ['fleet', 'home', 'rejoin'] as const;
for (const from of modes) for (const to of modes) {
  if (from === to) continue;
  it(`${from} → ${to} samples orders on launch after repair, reserve or berth delay`, () => {
    const timed = forward();
    switchMode(timed, from);
    lose(timed);
    switchMode(timed, to);
    switchMode(timed, from);
    expect(step(timed, 397).recovery).toHaveLength(1);
    expect(switchMode(timed, to).reinforcements[0]?.assignment).toBe(to);

    const reserve = fixture(combatScenarios.reinforcementOrders.setup);
    switchMode(reserve, from);
    reserve.sandboxRecovery({ kind: 'capacity-drill', limited: true });
    lose(reserve);
    expect(repair(reserve).recovery[0]?.blocked).toBe('capacity');
    switchMode(reserve, to);
    reserve.sandboxRecovery({ kind: 'capacity-drill', limited: false });
    expect(step(reserve).reinforcements[0]?.assignment).toBe(to);

    const waiting = forward();
    switchMode(waiting, from);
    lose(waiting);
    const spawn = vi.spyOn(factory, 'spawnShip').mockReturnValue(undefined);
    try {
      expect(repair(waiting).recovery[0]?.blocked).toBe('berth');
      expect(switchMode(waiting, to).reinforcements).toEqual([]);
    } finally {
      spawn.mockRestore();
    }
    expect(step(waiting).reinforcements[0]?.assignment).toBe(to);
  });

  it(`${from} → ${to} preserves travel, staging, established and manual orders`, () => {
    const m = forward();
    switchMode(m, from);
    const established = view(m).ships.slice(1);
    lose(m);
    repair(m);
    step(m, 15);
    expect(member(m).moving).toBe(true);
    const searches = m.reinforcementSearches;
    for (const mode of [to, from, to]) {
      expect(switchMode(m, mode).reinforcements[0]?.assignment).toBe(from);
    }
    expect(step(m, 40).reinforcements[0]?.assignment).toBe(from);
    expect(m.reinforcementSearches).toBe(searches);
    step(m, 450);
    switchMode(m, from);
    const staged = member(m);
    expect(staged.moving).toBe(false);
    switchMode(m, to);
    expect(step(m, 60).ships.slice(1)).toEqual(established);
    expect(member(m)).toEqual(staged);
    switchMode(m, from);
    order(m, { type: 'move', shipIds: [id], formation: 'balanced', target });
    switchMode(m, to);
    expect(step(m, 450).reinforcements).toEqual([]);
    expect(member(m).x).toBeCloseTo(target.x);
  });
}

it('keeps simultaneous forward launches separate from later home launches in Kestrel', () => {
  const m = forward();
  const before = view(m);
  const second = 'a-sandbox-2';
  const third = 'a-sandbox-3';
  lose(m, [id, second]);
  m.sandboxRecovery({ kind: 'instant', recurring: false });
  expect(repair(m).reinforcements.map(j => j.assignment)).toEqual(['fleet', 'fleet']);
  const pair = step(m, 500).ships.slice(0, 2);
  expect(pair.every(s => !s.moving)).toBe(true);
  switchMode(m, 'home');
  lose(m, [third]);
  repair(m);
  const mixed = step(m, 400);
  expect(mixed.ships.slice(0, 2)).toEqual(pair);
  expect(mixed.reinforcements.map(j => j.assignment)).toEqual(['fleet', 'fleet', 'home']);
  lose(m);
  repair(m);
  const relaunched = step(m, 400);
  expect(relaunched.fleets[0]!.shipIds).toEqual(before.fleets[0]!.shipIds);
  expect(relaunched.activeCapacity).toBe(before.activeCapacity);
  expect(relaunched.ships[1]).toEqual(pair[1]);
  expect(relaunched.reinforcements.find(j => j.shipId === id)?.assignment).toBe('home');
  switchMode(m, 'fleet');
  order(m, { type: 'home-rally', target });
  const relocated = step(m, 500);
  expect(relocated.ships[1]).toEqual(pair[1]);
  for (const n of [0, 2]) expect(relocated.ships[n]!.y).toBeLessThan(1450);
  order(m, { type: 'combat', shipIds: [second], order: { kind: 'hold' } });
  switchMode(m, 'home');
  order(m, { type: 'fleet-rally', fleetId, target });
  expect(step(m, 100).ships[1]).toMatchObject({ stance: 'hold', moving: false, x: pair[1]!.x });
  expect(order(m, { type: 'disband', fleetId }).fleets).toEqual([]);
  expect(view(m).reinforcements.every(j => j.assignment === 'home')).toBe(true);
});

import { expect, it } from 'vitest';
import { combatScenarios, loadCatalog, Match } from '@star-realms/simulation';
import type { CommandPayload } from '@star-realms/protocol';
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
  expect(step(m, 90).ships[0]!.x).toBeGreaterThan(1200);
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

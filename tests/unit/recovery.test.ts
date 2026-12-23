import { expect, it } from 'vitest';
import { combatScenarios, loadCatalog, Match } from '@star-realms/simulation';
import type { RecoveryAction } from '@star-realms/simulation';
import type { SandboxSetup } from '../../packages/simulation/src/sandbox';
import { combatBalance } from '../../packages/simulation/src/combat-balance';
import { SandboxClock } from '../../apps/client/src/sandbox-clock';

const catalog = loadCatalog().data!;
const base = { catalog, seed: 31, matchId: 'recovery' };
const setup = (sandbox: SandboxSetup = combatScenarios.recovery.setup) => new Match({ ...base, sandbox });
const view = (match: Match) => match.getProjection('a');
const ids = (match: Match) => view(match).ships.filter(s => s.owner === 'a').map(s => s.id);
function advance(match: Match, ticks: number) {
  for (let i = 0; i < ticks; i++) match.step();
  return view(match);
}
function act(match: Match, ...actions: RecoveryAction[]) {
  for (const action of actions) expect(match.sandboxRecovery(action)).toBe(true);
  return advance(match, 1);
}
const disable = (...ids: string[]): RecoveryAction => ({ kind: 'disable', ids });
const lose = { kind: 'relay', enabled: false } as const;
const restore = { kind: 'relay', enabled: true } as const;
const once = { kind: 'instant', recurring: false } as const;
const recurring = { kind: 'instant', recurring: true } as const;
function buy(match: Match, offerId = 'explorer') {
  const state = view(match);
  return match.submit('a', { playerId: 'a', matchId: base.matchId, sequence: state.own.nextSequence,
    tick: state.tick, payload: { type: 'purchase', offerId } });
}

it('derives every duration and physical capacity independently of role', () => {
  const ships = catalog.units.filter(u => u.type === 'ship');
  expect(ships).toHaveLength(31);
  for (const unit of ships) {
    const ticks = unit.id === 'scout' ? 300 : unit.id === 'viper' ? 400 :
      [0, 500, 600, 800, 1000, 1200, 1500, 1800, 2100][unit.trade_cost];
    expect(unit.repair_seconds * 20).toBe(ticks);
    expect(unit.capacity_used).toBe([1, 1, 1, 2, 2, 3][combatBalance.units[unit.id]!.size]);
  }
  expect(catalog.units.every(u => u.type === 'ship' || !u.capacity_used)).toBe(true);
  expect(view(new Match(base))).toMatchObject({ own: { capacity: 30 }, activeCapacity: 10, contractedCapacity: 10 });
});

it('repairs concurrently on exact boundaries with stable identity and no purchase side effects', () => {
  const m = setup();
  const before = view(m);
  const original = ids(m);
  const disabled = act(m, disable(...original));
  expect(disabled.activeCapacity).toBe(0);
  expect(disabled.contractedCapacity).toBe(6);
  expect(disabled.ships).toEqual([]);
  expect(disabled.recovery.map(j => j.readyTick)).toEqual([301, 401, 601, 601, 1501]);
  expect(advance(m, 299).ships).toEqual([]);
  const first = advance(m, 1);
  expect(first.ships[0]).toMatchObject({ id: original[0], hull: 2, activity: 'outbound', cargo: 0 });
  expect(first.own.trade).toBe(before.own.trade);
  expect(first.market).toEqual(before.market);
  expect(advance(m, 99).activeCapacity).toBe(1);
  expect(advance(m, 1).activeCapacity).toBe(2);
  expect(advance(m, 200).activeCapacity).toBe(4);
  const all = advance(m, 900);
  expect(ids(m)).toEqual(original);
  expect(all.recovery).toEqual([]);
  expect(all.contractedCapacity).toBe(6);
  expect(all.activeCapacity).toBe(6);
  expect(all.lastPurchase).toBeNull();
  expect(all.ships.find(s => s.unitId === 'battle_blob')).toMatchObject({ hull: 12, stance: 'defensive' });
  const again = act(m, disable(original[1]!));
  expect(again.recovery[0]?.readyTick).toBe(again.tick + 400);
  expect(advance(m, 400).ships.map(s => s.id)).toEqual(original);
});

it('loses a real returning cargo and resumes a fresh trade run', () => {
  const m = setup();
  for (let i = 0; i < 500 && !view(m).ships[0]!.cargo; i++) m.step();
  expect(view(m).ships[0]!.cargo).toBeGreaterThan(0);
  act(m, disable(ids(m)[0]!));
  expect(advance(m, 300).ships[0]).toMatchObject({ activity: 'outbound', cargo: 0 });
  expect(view(m).deposits.some(d => d.shipId === 'a-sandbox-1')).toBe(false);
});

it('resolves exactly one Last Stand per disablement across redeployment', () => {
  const m = setup({ recovery: {}, ships: [
    { owner: 'a', unitId: 'explorer', x: 955, y: 2000 },
    { owner: 'b', unitId: 'stealth_needle', x: 1005, y: 2000 },
  ] });
  for (let life = 1; life <= 2; life++) {
    act(m, disable('a-sandbox-1'));
    advance(m, 600);
    expect(m.getSandboxLog(true).filter(e => e.kind === 'last-stand')).toHaveLength(life);
    expect(ids(m)).toEqual(['a-sandbox-1']);
  }
});

it('keeps active ships on relay loss and atomically rejects a contested capacity purchase', () => {
  const m = setup(combatScenarios.capacityCrisis.setup);
  const before = view(m);
  const offer = before.market.slots[0]!.id;
  expect(buy(m, offer)).toEqual({ accepted: true });
  const lost = act(m, lose);
  expect(lost.lastPurchase?.result).toBe('insufficient-capacity');
  expect(lost.market).toEqual(before.market);
  expect(lost.own.trade).toBe(before.own.trade);
  expect(lost.deployments).toEqual([]);
  expect(lost.activeCapacity).toBe(34);
  expect(lost.contractedCapacity).toBe(34);
  expect(buy(m)).toEqual({ accepted: false, reason: 'insufficient-capacity' });
  const id = ids(m)[0]!;
  act(m, disable(id));
  expect(advance(m, 399).recovery[0]?.state).toBe('repairing');
  expect(advance(m, 1).recovery[0]).toMatchObject({ state: 'reserve', blocked: 'capacity' });
  expect(act(m, once).recovery).toHaveLength(1);
  expect(act(m, restore, restore)).toMatchObject({ activeCapacity: 34, contractedCapacity: 34, recovery: [], own: { capacity: 40 } });
});

it('shares reserve with pending purchases, skips heavy hulls and breaks ties by stable ID', () => {
  const m = setup(combatScenarios.readyReserve.setup);
  expect(view(m)).toMatchObject({ contractedCapacity: 34, activeCapacity: 28 });
  expect(advance(m, 80).recovery.find(j => j.unitId === 'dreadnaught')?.state).toBe('reserve');
  expect(advance(m, 40).ships.some(s => s.id === 'a-purchase-1')).toBe(true);
  const ready = advance(m, 280);
  expect(ready.activeCapacity).toBe(30);
  expect(ready.recovery.map(j => j.shipId)).toEqual(['a-sandbox-1', 'a-sandbox-3']);
  expect(ids(m)).toContain('a-sandbox-2');
  expect(act(m, disable('a-sandbox-4')).activeCapacity).toBe(30);
  expect(ids(m)).toContain('a-sandbox-3');
  expect(act(m, restore).activeCapacity).toBe(33);
  expect(advance(m, 400).activeCapacity).toBe(34);
  expect(new Set(ids(m)).size).toBe(32);
});

it('finishes pending orders and instant repairs over capacity without launching either', () => {
  const m = setup(combatScenarios.capacityCrisis.setup);
  expect(buy(m).accepted).toBe(true);
  m.step();
  expect(view(m).contractedCapacity).toBe(35);
  act(m, lose, disable('a-sandbox-1'), once);
  const blocked = advance(m, 118);
  expect(blocked.deployments).toEqual([]);
  expect(blocked.recovery.map(j => [j.origin, j.state])).toEqual([['repair', 'reserve'], ['purchase', 'reserve']]);
  expect(blocked.activeCapacity).toBe(33);
  expect(advance(m, 420).recovery).toEqual(blocked.recovery);
  expect(act(m, restore).recovery).toEqual([]);
  expect(view(m).activeCapacity).toBe(35);
  expect(view(m).own.trade).toBe(18);
});

it('retains one recurring charge, expires one-shots and invalidates disabled sources', () => {
  const m = setup();
  expect(act(m, once).storedRepairs).toEqual([]);
  expect(act(m, recurring, recurring).storedRepairs).toEqual(['home']);
  expect(act(m, disable(...ids(m))).recovery).toHaveLength(4);
  expect(view(m).storedRepairs).toEqual([]);
  const other = setup();
  const source = ids(other)[1]!;
  act(other, { ...recurring, source });
  expect(act(other, disable(source)).recovery).toHaveLength(1);
  expect(view(other).storedRepairs).toEqual([]);
});

it('replays seeded effects without replacement, isolated from opponents and network commands', () => {
  const scenario = combatScenarios.instantRepair.setup;
  const m = setup(scenario);
  const first = act(m, once, once);
  expect(first.recovery).toHaveLength(2);
  expect(new Set(first.recoveryEvents.filter(e => e.kind === 'redeployed').map(e => e.detail)).size).toBe(2);
  expect(m.getProjection('b')).toMatchObject({ recovery: [], recoveryEvents: [], storedRepairs: [], disabledShips: [] });
  act(m, recurring, once);
  const replay = m.getReplay();
  const other = setup(scenario);
  for (let tick = 0; tick < replay.tick; tick++) {
    for (const entry of replay.sandboxRecovery) if (entry.tick === tick) other.sandboxRecovery(entry.action);
    other.step();
  }
  expect(view(other)).toEqual(view(m));
  const normal = new Match(base);
  expect(normal.sandboxRecovery(once)).toBe(false);
  expect(normal.submit('a', { playerId: 'a', matchId: base.matchId, sequence: 1, tick: 0, payload: once }))
    .toEqual({ accepted: false, reason: 'malformed' });
});

it('freezes timers and reserve at victory', () => {
  const m = setup({ ...combatScenarios.siege.setup, recovery: {} });
  act(m, disable('a-sandbox-1'));
  const final = advance(m, 200);
  expect(final.outcome).toBe('defeat');
  expect(final.recovery.length).toBeGreaterThan(0);
  expect(m.sandboxRecovery(once)).toBe(false);
  expect(advance(m, 800)).toEqual(final);
});

it('runs the same recovery at 5× with different render intervals', () => {
  const direct = setup(combatScenarios.instantRepair.setup);
  const paced = setup(combatScenarios.instantRepair.setup);
  const clock = new SandboxClock(20);
  clock.setSpeed(5, 0);
  clock.setPaused(false, 0);
  for (let i = 100; i <= 6000; i += 100) clock.update(i, () => paced.step());
  expect(view(paced)).toEqual(advance(direct, 600));
});

it('launches the oldest fitting repair before lower IDs when a single slot opens', () => {
  const m = setup(combatScenarios.capacityCrisis.setup);
  act(m, lose, disable('a-sandbox-3'), once);
  act(m, disable('a-sandbox-1'), once);
  expect(view(m).recovery.map(job => job.shipId)).toEqual(['a-sandbox-3', 'a-sandbox-1']);
  // The 3-capacity Dreadnaught frees the first slot below the maximum.
  act(m, disable('a-sandbox-29'));
  expect(view(m).activeCapacity).toBe(30);
  expect(ids(m)).toContain('a-sandbox-3');
  expect(ids(m)).not.toContain('a-sandbox-1');
});

it('preserves fleet membership while replacing navigation and collecting no disabled benefits', () => {
  const m = setup();
  const id = ids(m)[1]!;
  expect(m.submit('a', { matchId: base.matchId, playerId: 'a', sequence: 1, tick: 0,
    payload: { type: 'create-fleet', name: 'Guard', formation: 'balanced', shipIds: [id] } }).accepted).toBe(true);
  m.step();
  expect(m.submit('a', { matchId: base.matchId, playerId: 'a', sequence: 2, tick: 1,
    payload: { type: 'move', target: { x: 2400, y: 2000 }, formation: 'balanced', shipIds: [id] } }).accepted).toBe(true);
  advance(m, 20);
  const disabled = act(m, disable(id));
  expect(disabled.fleets[0]?.shipIds).toEqual([id]);
  expect(disabled.ships.some(s => s.id === id)).toBe(false);
  const restored = act(m, once);
  expect(restored.fleets[0]?.shipIds).toEqual([id]);
  expect(restored.ships.find(s => s.id === id)).toMatchObject({ x: 955, y: 2000, moving: false, engagement: false });
});

it('distributes a mass launch across clear, unique berths', () => {
  const m = setup(combatScenarios.massRecovery.setup);
  const original = ids(m);
  const state = act(m, disable(...original), ...original.map(() => once));
  expect(state.activeCapacity).toBe(30);
  expect(ids(m)).toEqual(original);
  for (const [i, ship] of state.ships.entries()) {
    for (const other of state.ships.slice(0, i)) {
      expect(Math.hypot(ship.x - other.x, ship.y - other.y)).toBeGreaterThanOrEqual(ship.radius + other.radius);
    }
  }
});

it('keeps all 25 contracts and advances every Mass Casualty timer through the exact launch ticks', () => {
  const m = setup(combatScenarios.massRecovery.setup);
  const original = ids(m);
  expect(original).toHaveLength(25);
  const first = act(m, disable(...original));
  expect(first).toMatchObject({ tick: 1, activeCapacity: 0, contractedCapacity: 30,
    own: { authority: 50, trade: 20 }, outcome: 'playing' });
  expect(first.recovery).toHaveLength(25);
  const deadlines = new Map(first.recovery.map(job => [job.shipId, job.readyTick]));
  const launches: number[] = [];
  for (let tick = 2; tick <= 1501; tick++) {
    m.step();
    const state = view(m);
    expect(state.tick).toBe(tick);
    expect(state.own.authority).toBe(50);
    expect(state.outcome).toBe('playing');
    expect(state.contractedCapacity).toBe(30);
    const waiting = state.recovery.map(job => job.shipId);
    const active = state.ships.map(ship => ship.id);
    expect([...waiting, ...active].sort()).toEqual([...original].sort());
    expect([...waiting].sort()).toEqual(original.filter(id => deadlines.get(id)! > tick).sort());
    for (const job of state.recovery) {
      if (job.state !== 'repairing' || job.readyTick !== deadlines.get(job.shipId)) {
        throw new Error('Unexpected timer or reserve entry for ' + job.shipId);
      }
    }
    for (const ship of state.ships) if (deadlines.get(ship.id) === tick) {
      launches.push(tick);
      expect(ship.hull).toBe(ship.maxHull);
      if (ship.unitId === 'scout') expect(ship.activity).toBe('outbound');
    }
  }
  expect(launches).toEqual([301, 401, 601, 601, 1501].flatMap(tick => Array<number>(5).fill(tick)));
  expect(view(m).activeCapacity).toBe(30);
  const deposits = new Set(view(m).deposits.map(d => d.shipId));
  expect(view(m).ships.filter(s => s.unitId === 'scout').every(s => deposits.has(s.id))).toBe(true);
});

it('allows purchases and a home-sourced instant repair with no active ships', () => {
  const m = setup();
  act(m, disable(...ids(m)));
  expect(view(m).activeCapacity).toBe(0);
  expect(buy(m)).toEqual({ accepted: true });
  const after = act(m, once);
  expect(after.own.trade).toBe(18);
  expect(after.ships).toHaveLength(1);
  expect(after.deployments).toHaveLength(1);
  expect(after.recovery.filter(job => job.state === 'repairing')).toHaveLength(4);
});

it('fills available slots after total loss over cap and releases the rest on restoration', () => {
  const m = setup(combatScenarios.capacityCrisis.setup);
  const original = ids(m);
  const empty = act(m, lose, disable(...original));
  expect(empty).toMatchObject({ activeCapacity: 0, contractedCapacity: 34, outcome: 'playing' });
  expect(advance(m, 399).activeCapacity).toBe(0);
  expect(advance(m, 1).activeCapacity).toBe(29);
  const blocked = advance(m, 1400);
  expect(blocked.recovery.map(job => job.state)).toEqual(['reserve', 'reserve']);
  expect(blocked.own.authority).toBe(50);
  expect(act(m, restore).activeCapacity).toBe(34);
  expect(ids(m)).toEqual(original);
});

it('continues from an entirely reserved fleet with zero headroom', () => {
  const m = new Match({ ...base, catalog: { ...catalog, balance: { ...catalog.balance, starting_capacity: 0 } },
    sandbox: { ...combatScenarios.recovery.setup, recovery: { relay: true } } });
  act(m, lose, disable(...ids(m)));
  const waiting = advance(m, 1500);
  expect(waiting.activeCapacity).toBe(0);
  expect(waiting.recovery.map(j => j.state)).toEqual(Array(5).fill('reserve'));
  expect(advance(m, 10)).toMatchObject({ tick: 1511, outcome: 'playing' });
  expect(act(m, restore)).toMatchObject({ activeCapacity: 6, recovery: [] });
});

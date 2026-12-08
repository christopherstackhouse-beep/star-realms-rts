import { describe, expect, it } from 'vitest';
import type { CombatOrder, CommandPayload, PlayerId, ShipProjection } from '@star-realms/protocol';
import { combatScenarios, getBattlefield, loadCatalog, Match, weaponPeriod, weaponRange } from '@star-realms/simulation';
import { Combat } from '../../packages/simulation/src/combat';
import { combatBalance } from '../../packages/simulation/src/combat-balance';
import type { SandboxSetup, SandboxShip } from '../../packages/simulation/src/sandbox';
import { spawnSandbox } from '../../packages/simulation/src/sandbox';
import { TradeRoutes } from '../../packages/simulation/src/trade';

const result = loadCatalog();
if (!result.success) throw result.error;
const catalog = result.data;
const balance = catalog.balance;
const field = getBattlefield(catalog.map);
const unit = (id: string) => catalog.units.find(item => item.id === id)!;

function setup(sandbox: SandboxSetup) {
  return new Match({ matchId: 'combat', seed: 23, catalog, sandbox });
}
function fixture(owner: PlayerId, unitId: string, x: number, y: number, extras: Partial<SandboxShip> = {}): SandboxShip {
  return { owner, unitId, x, y, ...extras };
}
const held = { stance: 'hold' } as const;

function order(match: Match, playerId: PlayerId, payload: CommandPayload) {
  const view = match.getProjection(playerId);
  return match.submit(playerId, { playerId, matchId: view.matchId, tick: view.tick, sequence: view.own.nextSequence, payload });
}
function combatOrder(match: Match, player: PlayerId, shipIds: string[], command: CombatOrder) {
  return order(match, player, { type: 'combat', shipIds, order: command });
}
function own(match: Match, player: PlayerId, index = 0): ShipProjection {
  const ship = match.getProjection(player).ships.filter(item => item.owner === player)[index];
  if (!ship) throw new Error('Expected an active owned ship');
  return ship;
}
function step(match: Match, ticks: number) {
  for (let count = 0; count < ticks; count += 1) match.step();
}

describe('prototype weapons and orders', () => {
  it('uses catalog hull, range and cadence and delivers the Combat budget in ten seconds', () => {
    const match = setup({ ships: [fixture('a', 'viper', 2230, 2000, held), fixture('b', 'scout', 2305, 2000, held)] });
    expect(own(match, 'a')).toMatchObject({ hull: 3, maxHull: 3 });
    expect(weaponRange(unit('viper'))).toBe(75);
    expect(weaponPeriod(unit('viper'), 20)).toBe(20);
    expect(weaponPeriod(unit('corvette'), 20)).toBe(25);
    match.step();
    expect(own(match, 'b').hull).toBeCloseTo(1.9);
    step(match, 19);
    expect(own(match, 'b').hull).toBeCloseTo(1.9);
    match.step();
    expect(own(match, 'b').hull).toBeCloseTo(1.8);
    step(match, 179);
    expect(own(match, 'b').hull).toBeCloseTo(1);
    expect(own(match, 'a').hull).toBe(3);
  });

  it('hold fires in range, never chases, and cannot fire beyond the boundary', () => {
    const match = setup({ ships: [
      fixture('a', 'viper', 2200, 2000, held), fixture('b', 'scout', 2276, 2000, held),
    ] });
    const before = own(match, 'a');
    step(match, 60);
    expect(own(match, 'a')).toEqual(before);
    expect(own(match, 'b').hull).toBe(2);
    expect(match.getProjection('a').combatEffects).toEqual([]);
    expect(combatOrder(match, 'a', [before.id], { kind: 'attack', targetId: own(match, 'b').id })).toEqual({ accepted: true });
    step(match, 30);
    expect(own(match, 'a')).toEqual(before);
    expect(own(match, 'b').hull).toBe(2);
  });

  it('chooses a threat automatically and honors a visible manual target instead', () => {
    const match = setup({ ships: [
      fixture('a', 'viper', 2200, 2000, held),
      fixture('b', 'scout', 2240, 2000, held), fixture('b', 'viper', 2250, 2045, held),
    ] });
    match.step();
    expect(own(match, 'b', 0).hull).toBe(2);
    expect(own(match, 'b', 1).hull).toBeCloseTo(2.9);
    expect(combatOrder(match, 'a', [own(match, 'a').id], { kind: 'attack', targetId: own(match, 'b', 0).id })).toEqual({ accepted: true });
    step(match, 20);
    expect(own(match, 'b', 0).hull).toBeCloseTo(1.9);
    expect(own(match, 'b', 1).hull).toBeCloseTo(2.9);
  });

  it('preserves default defense, limits an aggressive chase and honors named fleet tactics', () => {
    const normal = new Match({ matchId: 'normal', seed: 4, catalog });
    expect(normal.getProjection('a').ships.filter(ship => ship.unitId === 'viper').every(ship => ship.stance === 'defensive')).toBe(true);
    const defenders = setup({ ships: [
      fixture('a', 'viper', 2130, 2000), fixture('b', 'scout', 2250, 2000, held),
    ] });
    const defender = own(defenders, 'a');
    step(defenders, 45);
    expect(own(defenders, 'a').x).toBeGreaterThan(defender.x + 15);
    expect(own(defenders, 'b').hull).toBeLessThan(2);

    const chase = (stance: 'aggressive' | 'defensive') => {
      const match = setup({ ships: [
        fixture('a', 'viper', 1550, 2000, { stance }),
        fixture('b', 'battle_blob', 1670, 2000, { hull: 11 }),
      ] });
      const a = own(match, 'a');
      const b = own(match, 'b');
      expect(combatOrder(match, 'b', [b.id], { kind: 'retreat', target: { x: 2900, y: 2000 } })).toEqual({ accepted: true });
      let farthest = a.x;
      for (let i = 0; i < 360; i += 1) {
        match.step();
        const ship = match.getProjection('a').ships.find(item => item.id === a.id);
        if (ship) farthest = Math.max(farthest, ship.x);
      }
      return farthest - a.x;
    };
    expect(chase('aggressive')).toBeGreaterThan(chase('defensive') + 100);
    expect(chase('aggressive')).toBeLessThan(combatBalance.aggressiveLeash + 30);

    expect(order(defenders, 'a', { type: 'create-fleet', name: 'Guard', shipIds: [defender.id], formation: 'balanced' })).toEqual({ accepted: true });
    defenders.step();
    expect(order(defenders, 'a', { type: 'fleet-tactics', fleetId: 'a-fleet-1', stance: 'hold', priority: 'structures' })).toEqual({ accepted: true });
    defenders.step();
    expect(own(defenders, 'a')).toMatchObject({ stance: 'hold', priority: 'structures' });
    expect(defenders.getProjection('a').fleets[0]).toMatchObject({ stance: 'hold', priority: 'structures' });
  });

  it('resumes an attack-move after disablement and retreats without attacking', () => {
    const match = setup({ ships: [
      fixture('a', 'viper', 1820, 1980, { stance: 'aggressive' }),
      fixture('b', 'scout', 1980, 2018, { hull: 0.15, stance: 'hold' }),
      fixture('b', 'scout', 2150, 2250, held),
    ] });
    const id = own(match, 'a').id;
    expect(combatOrder(match, 'a', [id], { kind: 'attack-move', target: { x: 2240, y: 1980 }, formation: 'balanced' })).toEqual({ accepted: true });
    step(match, 185);
    expect(match.getProjection('b').disabledShips).toHaveLength(1);
    expect(own(match, 'a').x).toBeCloseTo(2240);
    expect(own(match, 'a').moving).toBe(false);
    const initial = own(match, 'b').hull;
    expect(combatOrder(match, 'a', [id], { kind: 'retreat', target: { x: 1780, y: 1980 } })).toEqual({ accepted: true });
    step(match, 170);
    expect(own(match, 'a')).toMatchObject({ x: 1780, y: 1980, stance: 'hold', moving: false });
    expect(own(match, 'b').hull).toBe(initial);
  });

  it('suppresses fire on retreat even when a hostile is initially in range', () => {
    const match = setup({ ships: [
      fixture('a', 'viper', 2180, 2000), fixture('b', 'scout', 2240, 2000, held),
    ] });
    expect(combatOrder(match, 'a', [own(match, 'a').id], { kind: 'retreat', target: { x: 1700, y: 2000 } })).toEqual({ accepted: true });
    step(match, 130);
    expect(own(match, 'a').x).toBeLessThan(1840);
    expect(own(match, 'b').hull).toBe(2);
    expect(match.getProjection('a').combatEffects).toEqual([]);
  });

  it('escorts a friendly ship and rejects a hostile escort target', () => {
    const match = setup({ ships: [
      fixture('a', 'viper', 1900, 2100), fixture('a', 'scout', 2060, 2050),
      fixture('b', 'scout', 2140, 2350, held),
    ] });
    const id = own(match, 'a').id;
    expect(combatOrder(match, 'a', [id], { kind: 'escort', targetId: own(match, 'b').id })).toEqual({ accepted: false, reason: 'invalid-target' });
    expect(combatOrder(match, 'a', [id], { kind: 'escort', targetId: own(match, 'a', 1).id })).toEqual({ accepted: true });
    step(match, 70);
    const guard = own(match, 'a');
    const trader = own(match, 'a', 1);
    expect(Math.hypot(guard.x - trader.x, guard.y - trader.y)).toBeCloseTo(combatBalance.escortSpacing, 0);
  });
});

describe('trade disruption, Last Stand and fog', () => {
  it('evades nearby hostiles, waits through a safety window and resumes its route', () => {
    const match = setup({ autoTrade: true, ships: [
      fixture('a', 'scout', 835, 1930), fixture('b', 'viper', 835, 1690, held),
    ] });
    match.step();
    expect(own(match, 'a').activity).toBe('evading');
    expect(own(match, 'b').hull).toBe(3);
    const id = own(match, 'b').id;
    expect(combatOrder(match, 'b', [id], { kind: 'retreat', target: { x: 1900, y: 1700 } })).toEqual({ accepted: true });
    step(match, 25);
    expect(own(match, 'a').activity).toBe('evading');
    step(match, 160);
    expect(own(match, 'a').activity).toBe('outbound');
    step(match, 545);
    expect(match.getProjection('a').own.trade).toBeGreaterThan(0);
  });

  it('discards returning cargo, stops active behavior and keeps the disabled contract and fleet membership', () => {
    const scenario = { ships: [
      fixture('a', 'scout', 2200, 2000, { hull: 0.1 }),
      fixture('b', 'imperial_fighter', 2245, 2000, held),
    ] };
    const [carrier, attacker] = spawnSandbox(scenario, catalog, field);
    carrier!.tradeRun = { phase: 'returning', cargo: 2500, target: carrier!.dock, readyTick: 0 };
    const routes = new TradeRoutes(field, balance);
    const combat = new Combat(field, [carrier!, attacker!], balance, routes);
    combat.step(1);
    expect(carrier!.combat.disabledAt).toBe(1);
    expect(carrier!.tradeRun).toBeNull();
    expect(routes.step(carrier!, 1)).toBe(0);
    expect(carrier!.route).toEqual([]);
    expect(carrier!.speed).toBe(0);

    const match = setup(scenario);
    const id = own(match, 'a').id;
    expect(order(match, 'a', { type: 'create-fleet', name: 'Survey', shipIds: [id], formation: 'balanced' })).toEqual({ accepted: true });
    match.step();
    const view = match.getProjection('a');
    expect(view.disabledShips).toEqual([{ id, unitId: 'scout', tick: 1 }]);
    expect(view.activeCapacity).toBe(0);
    expect(view.contractedCapacity).toBe(1);
    expect(view.fleets[0]?.shipIds).toEqual([id]);
    expect(view.ships.some(ship => ship.id === id)).toBe(false);
    expect(combatOrder(match, 'a', [id], { kind: 'hold' })).toEqual({ accepted: false, reason: 'invalid-ships' });
  });

  it('shares fixed Last Stand damage only with hostile assets and triggers once', () => {
    const match = setup({ ships: [
      fixture('a', 'explorer', 2215, 2000, { hull: 0.15 }),
      fixture('a', 'scout', 2180, 2000, held),
      fixture('b', 'imperial_fighter', 2250, 2028, held),
      fixture('b', 'scout', 2250, 1972, held), fixture('b', 'scout', 2305, 2000, held),
    ] });
    match.step();
    expect(own(match, 'a').hull).toBe(2);
    expect(own(match, 'b', 0).hull).toBeCloseTo(2);
    expect(own(match, 'b', 1).hull).toBeCloseTo(1);
    expect(own(match, 'b', 2).hull).toBe(2);
    expect(match.getProjection('a').combatEffects.filter(effect => effect.kind === 'last-stand')).toHaveLength(1);
    expect(match.getProjection('b').combatEffects.filter(effect => effect.kind === 'last-stand')).toHaveLength(1);
    step(match, 2);
    expect(own(match, 'b', 1).hull).toBeCloseTo(1);
    expect(match.getProjection('a').combatEffects.filter(effect => effect.kind === 'last-stand')).toHaveLength(1);
  });

  it('resolves chained disablements deterministically in one tick', () => {
    const scenario = { ships: [
      fixture('a', 'explorer', 2215, 2000, { hull: 0.15 }),
      fixture('a', 'scout', 2215, 2034, held),
      fixture('b', 'explorer', 2260, 2010, { hull: 0.75 }),
      fixture('b', 'imperial_fighter', 2260, 1970, held),
    ] };
    const a = setup(scenario);
    const b = setup(scenario);
    a.step();
    b.step();
    const first = a.getProjection('a');
    expect(first).toEqual(b.getProjection('a'));
    expect(first.disabledShips.map(ship => ship.tick)).toEqual([1, 1]);
    expect(a.getProjection('b').disabledShips).toHaveLength(1);
    expect(first.contractedCapacity).toBe(2);
    expect(first.activeCapacity).toBe(0);
  });

  it('damages Authority at the homeworld surface and freezes a finished match', () => {
    const match = setup({ authority: { b: 0.2 }, ships: [fixture('a', 'viper', 5190, 2000, held)] });
    expect(match.getProjection('a').own.authority).toBe(50);
    match.step();
    expect(match.getProjection('b').own.authority).toBeCloseTo(0.1);
    step(match, 20);
    expect(match.getProjection('a').outcome).toBe('victory');
    expect(match.getProjection('b')).toMatchObject({ outcome: 'defeat', own: { authority: 0 }, tick: 21 });
    const final = match.getProjection('b');
    step(match, 40);
    expect(match.getProjection('b')).toEqual(final);
    expect(order(match, 'a', { type: 'probe' })).toEqual({ accepted: false, reason: 'match-ended' });
  });

  it('hides enemies outside coverage and removes the disabled Scout’s coverage in the same tick', () => {
    const match = setup({ ships: [
      fixture('a', 'scout', 2200, 2000, { hull: 0.1 }),
      fixture('b', 'imperial_fighter', 2240, 2000, held),
      fixture('b', 'scout', 2460, 2000, held), fixture('b', 'scout', 2650, 2000, held),
    ] });
    const view = match.getProjection('a');
    expect(view.ships.map(ship => ship.id)).toEqual(['a-sandbox-1', 'b-sandbox-2', 'b-sandbox-3']);
    expect(combatOrder(match, 'a', ['a-sandbox-1'], { kind: 'attack', targetId: 'b-sandbox-4' }))
      .toEqual({ accepted: false, reason: 'invalid-target' });
    match.step();
    expect(match.getProjection('a').ships).toEqual([]);
    expect(match.getProjection('a').disabledShips).toHaveLength(1);
    expect(match.getProjection('a').combatEffects.every(effect => effect.from === undefined)).toBe(true);
  });

  it.each([
    ['duel', 'beam'], ['fighters', 'beam'], ['mixed', 'evading'], ['blob', 'beam'],
    ['lastStand', 'last-stand'], ['tradeRaid', 'evading'], ['siege', 'defeat'],
  ] as const)('produces the expected event or state in the %s scenario', (name, expected) => {
    const { setup: scenario } = combatScenarios[name];
    const match = setup(scenario);
    expect(match.getDevelopmentShips()).toHaveLength(scenario.ships.length);
    let observed = false;
    for (let tick = 0; tick < 360 && !observed; tick++) {
      match.step();
      const view = match.getProjection('a');
      observed = view.combatEffects.some(effect => effect.kind === expected) ||
        view.ships.some(ship => ship.activity === expected) || view.outcome === expected;
    }
    expect(observed).toBe(true);
  });
});

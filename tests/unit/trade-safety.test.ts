import { describe, expect, it } from 'vitest';
import type { CommandPayload, PlayerId } from '@star-realms/protocol';
import { combatScenarios, getBattlefield, loadCatalog, Match, weaponRange } from '@star-realms/simulation';
import { combatBalance } from '../../packages/simulation/src/combat-balance';
import { distance } from '../../packages/simulation/src/battlefield';
import { spawnSandbox } from '../../packages/simulation/src/sandbox';
import type { SandboxSetup, SandboxShip } from '../../packages/simulation/src/sandbox';
import { stepShips } from '../../packages/simulation/src/ships';
import { TradeRoutes } from '../../packages/simulation/src/trade';

const loaded = loadCatalog();
if (!loaded.success) throw loaded.error;
const catalog = loaded.data;
const field = getBattlefield(catalog.map);
const makeMatch = (sandbox: SandboxSetup) => new Match({ matchId: 'trade-safety', seed: 23, catalog, sandbox });
const scout: SandboxShip = { owner: 'a', unitId: 'scout', x: 835, y: 2000 };
const hostile: SandboxShip = { owner: 'b', unitId: 'viper', x: 800, y: 1510, stance: 'hold' };
const raiders = combatScenarios.tradeRaid.setup;

function advance(match: Match, ticks: number) {
  for (let index = 0; index < ticks; index++) match.step();
}
function send(match: Match, playerId: PlayerId, payload: CommandPayload) {
  const view = match.getProjection(playerId);
  return match.submit(playerId, { matchId: view.matchId, playerId, tick: view.tick, sequence: view.own.nextSequence, payload });
}
const traders = (match: Match) => match.getProjection('a').ships.filter(ship => ship.owner === 'a');

describe('threat-aware trade routes', () => {
  it('finishes two uninterrupted rounds at the M2 delivery rate', () => {
    const match = makeMatch(raiders);
    advance(match, 1150);
    const view = match.getProjection('a');
    expect(view.deposits).toHaveLength(10);
    expect(view.deposits.every(deposit => deposit.amount === 0.25)).toBe(true);
    expect(view.own.trade).toBe(2.5);
    expect(match.getSandboxLog(true)).toEqual([]);
  });

  it('detours around an observed route threat and delivers without taking damage', () => {
    const match = makeMatch({ autoTrade: true, ships: [scout, hostile] });
    const expectedClearance = weaponRange(catalog.units.find(unit => unit.id === hostile.unitId)!) + combatBalance.tradeSafety.weaponBuffer;
    let closest = Infinity;
    for (let tick = 0; tick < 630; tick++) {
      match.step();
      closest = Math.min(closest, distance(traders(match)[0]!, hostile));
    }
    expect(closest).toBeGreaterThan(expectedClearance);
    expect(traders(match)[0]!.hull).toBe(2);
    expect(match.getProjection('a').own.trade).toBe(0.25);
    const events = match.getSandboxLog(true).map(event => event.kind);
    expect(events).toContain('trade-rerouted');
    expect(events).not.toContain('trade-suspended');
  });

  it('uses the same safety rules for an armed ship explicitly assigned to trade', () => {
    const match = makeMatch({ ships: [{ ...scout, unitId: 'patrol_mech' }, hostile] });
    const id = traders(match)[0]!.id;
    expect(send(match, 'a', { type: 'trade', enabled: true, shipIds: [id] })).toEqual({ accepted: true });
    advance(match, 320);
    expect(traders(match)[0]).toMatchObject({ activity: 'blockaded', hull: 5 });
    expect(match.getSandboxLog(true).some(event => event.kind === 'trade-evading')).toBe(true);
    expect(match.getProjection('b').ships.find(ship => ship.owner === 'b')!.hull).toBe(3);
  });

  it('keeps five Scouts blockaded without repeated departures and resumes after a sensor-confirmed withdrawal', () => {
    const match = makeMatch(raiders);
    expect(match.setSandboxRaid(true)).toBe(false);
    advance(match, 570);
    expect(match.getProjection('a').own.trade).toBe(1.25);
    expect(match.setSandboxRaid(true)).toBe(true);
    advance(match, 510);
    expect(traders(match)).toHaveLength(5);
    expect(traders(match).every(ship => ship.activity === 'blockaded' && ship.hull === 2)).toBe(true);
    advance(match, 620);
    expect(traders(match).every(ship => ship.activity === 'blockaded' && !ship.moving)).toBe(true);
    expect(match.getProjection('a').own.trade).toBe(1.25);
    const events = match.getSandboxLog(true).map(event => event.kind);
    expect(events.filter(kind => kind === 'trade-evading')).toHaveLength(5);
    expect(events.filter(kind => kind === 'trade-suspended')).toHaveLength(5);
    expect(events).not.toContain('trade-resumed');

    expect(match.setSandboxRaid(false)).toBe(true);
    advance(match, 600);
    expect(match.getProjection('a').own.trade).toBe(2.5);
    expect(match.getSandboxLog(true).filter(event => event.kind === 'trade-resumed')).toHaveLength(5);

    const replay = match.getReplay();
    const replayed = makeMatch(raiders);
    for (const change of replay.sandboxRaids) {
      advance(replayed, change.tick - replayed.getProjection('a').tick);
      expect(replayed.setSandboxRaid(change.active)).toBe(true);
    }
    advance(replayed, replay.tick - replayed.getProjection('a').tick);
    expect(replayed.getProjection('a')).toEqual(match.getProjection('a'));
    expect(replayed.getSandboxLog(true)).toEqual(match.getSandboxLog(true));
  });

  it('preserves a returning load through evasion and deposits it once at the dock', () => {
    const [carrier] = spawnSandbox({ ships: [scout] }, catalog, field);
    const route = new TradeRoutes(field, catalog.balance);
    carrier!.position = { x: 835, y: 1450 };
    carrier!.tradeRun = { phase: 'returning', target: carrier!.dock, cargo: 2500, readyTick: 0 };
    const risk = [{ id: 'detected', x: 835, y: 1450, radius: 140 }];
    expect(route.step(carrier!, 1, risk)).toBe(0);
    expect(carrier!.tradeSafety.activity).toBe('evading');
    expect(carrier!.tradeRun.cargo).toBe(2500);
    const deposits: number[] = [];
    for (let tick = 2; tick < 400; tick++) {
      stepShips([carrier!], field, 1 / 20);
      const deposit = route.step(carrier!, tick, risk);
      if (deposit) deposits.push(deposit);
    }
    expect(deposits).toEqual([2500]);
    expect(carrier!.tradeRun?.cargo).toBe(0);
  });

  it('lets a manual order override a blockade and then re-evaluates on Resume Auto Trade', () => {
    const match = makeMatch(raiders);
    advance(match, 570);
    match.setSandboxRaid(true);
    advance(match, 350);
    const id = traders(match)[0]!.id;
    expect(traders(match)[0]!.activity).toBe('blockaded');
    expect(send(match, 'a', { type: 'move', shipIds: [id], target: { x: 1175, y: 1940 }, formation: 'balanced' }))
      .toEqual({ accepted: true });
    advance(match, 200);
    expect(traders(match)[0]).toMatchObject({ activity: 'idle', x: 1175, y: 1940 });
    expect(send(match, 'a', { type: 'trade', shipIds: [id], enabled: true })).toEqual({ accepted: true });
    advance(match, 1);
    expect(traders(match)[0]?.activity).toBe('evading');
  });

  it('ignores unseen armed ships even when their coordinates would block the route', () => {
    const hidden = { ...hostile, y: 1080 };
    const fogged = makeMatch({ autoTrade: true, ships: [scout, hidden] });
    const empty = makeMatch({ autoTrade: true, ships: [scout] });
    for (let tick = 0; tick < 100; tick++) {
      fogged.getDevelopmentShips();
      fogged.step();
      empty.step();
      expect(fogged.getProjection('a').ships).toEqual(empty.getProjection('a').ships);
    }
    expect(fogged.getSandboxLog(true)).toEqual([]);
    advance(fogged, 400);
    expect(fogged.getSandboxLog(true).some(event => event.kind === 'trade-suspended')).toBe(true);
  });
});

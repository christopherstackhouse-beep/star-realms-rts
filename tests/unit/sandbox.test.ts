import { describe, expect, it } from 'vitest';
import { combatScenarios, loadCatalog, Match } from '@star-realms/simulation';
import { SandboxClock, SANDBOX_SPEEDS } from '../../apps/client/src/sandbox-clock';
import type { SandboxSetup } from '../../packages/simulation/src/sandbox';

const result = loadCatalog();
if (!result.success) throw result.error;
const catalog = result.data;
const matchFor = (sandbox: SandboxSetup) => new Match({ matchId: 'sandbox', seed: 23, catalog, sandbox });

describe('local combat sandbox diagnostics', () => {
  it('starts equally matched full-health Vipers on each side, behind trading Scouts', () => {
    const match = matchFor(combatScenarios.mixed.setup);
    const ships = match.getDevelopmentShips();
    expect(ships.filter(ship => ship.owner === 'a' && ship.unitId === 'scout' && ship.activity === 'outbound')).toHaveLength(4);
    const viper = catalog.units.find(unit => unit.id === 'viper')!;
    for (const side of ['a', 'b']) {
      const military = ships.filter(ship => ship.owner === side && ship.unitId !== 'scout');
      expect(military).toHaveLength(4);
      expect(military.every(ship => ship.unitId === 'viper' && ship.hull === viper.hull)).toBe(true);
      expect(military.reduce((total, ship) => total + catalog.units.find(unit => unit.id === ship.unitId)!.combat_value, 0)).toBe(4);
    }
    for (let tick = 0; tick < 240; tick++) match.step();
    const forces = match.getDevelopmentShips().filter(ship => ship.unitId === 'viper');
    expect(forces).toHaveLength(8);
    expect(forces.every(ship => ship.hull < viper.hull && ship.hull > viper.hull / 2)).toBe(true);
    expect(match.getSandboxLog(true).some(event => event.kind === 'trade-evading')).toBe(true);
    expect(match.getSandboxLog(true).some(event => event.kind === 'trade-rerouted')).toBe(true);
  });

  it('logs simultaneous weapons and the catalog Last Stand split without leaking hidden hull under fog', () => {
    const match = matchFor(combatScenarios.lastStand.setup);
    for (let tick = 0; tick < 21; tick++) match.step();
    expect(match.getProjection('a').ships).toEqual([]);
    expect(match.getDevelopmentShips().filter(ship => ship.owner === 'b')).toHaveLength(3);
    const log = match.getSandboxLog(true);
    const grouped = log.find(event => event.kind === 'damage' && event.cause === 'weapon' && event.after === 0);
    expect(grouped).toMatchObject({ tick: 21, before: 0.5, after: 0, sources: [
      { amount: 0.2 }, { amount: 0.2 }, { amount: 0.2 },
    ] });
    const activation = log.find(event => event.kind === 'last-stand');
    const catalogDamage = catalog.units.find(unit => unit.id === 'explorer')!.last_stand_damage;
    expect(activation?.targets).toHaveLength(3);
    expect(activation?.total).toBe(catalogDamage);
    expect(activation?.targets.reduce((sum, item) => sum + item.share, 0)).toBeCloseTo(catalogDamage);
    const damage = log.filter(event => event.kind === 'damage').filter(event => event.cause === 'last-stand');
    expect(damage).toHaveLength(3);
    expect(damage.reduce((sum, event) => sum + event.before - event.after, 0)).toBeCloseTo(catalogDamage);
    expect(match.getSandboxLog(false).find(event => event.kind === 'last-stand')?.targets).toEqual([]);
    expect(match.getSandboxLog(false)).not.toContainEqual(damage[0]);
  });

  it('bounds the journal even during sustained combat and clears it on a fresh scenario', () => {
    const match = matchFor(combatScenarios.mixed.setup);
    for (let tick = 0; tick < 600; tick++) match.step();
    const entries = match.getSandboxLog(true);
    expect(entries).toHaveLength(200);
    expect(entries[0]!.id).toBeGreaterThan(1);
    expect(matchFor(combatScenarios.mixed.setup).getSandboxLog(true)).toEqual([]);
  });

  it('keeps revealed ships outside sensor coverage ineligible and rejects taking control of them', () => {
    const setup: SandboxSetup = { ships: [
      { owner: 'a', unitId: 'viper', x: 2200, y: 2050, stance: 'aggressive' },
      { owner: 'b', unitId: 'viper', x: 2400, y: 2050, stance: 'aggressive' },
    ] };
    const revealed = matchFor(setup);
    const fogged = matchFor(setup);
    const projection = revealed.getProjection('a');
    const [friendly, enemy] = revealed.getDevelopmentShips();
    expect(projection.ships).toEqual([friendly]);
    expect(revealed.submit('a', { playerId: 'a', matchId: projection.matchId, tick: 0, sequence: 1,
      payload: { type: 'move', shipIds: [enemy!.id], target: { x: 2200, y: 2000 }, formation: 'balanced' },
    })).toEqual({ accepted: false, reason: 'invalid-ships' });
    expect(revealed.submit('a', { playerId: 'a', matchId: projection.matchId, tick: 0, sequence: 1,
      payload: { type: 'combat', shipIds: [friendly!.id], order: { kind: 'attack', targetId: enemy!.id } },
    })).toEqual({ accepted: false, reason: 'invalid-target' });
    for (let tick = 0; tick < 60; tick++) {
      revealed.getDevelopmentShips();
      revealed.getSandboxLog(true);
      revealed.step();
      fogged.step();
    }
    expect(revealed.getProjection('a')).toEqual(fogged.getProjection('a'));
    expect(revealed.getDevelopmentShips()).toEqual(fogged.getDevelopmentShips());
    expect(revealed.getSandboxLog(true)).toEqual([]);
  });
});

describe('sandbox clock', () => {
  it('starts paused, advances exactly one game second, then resumes and pauses at the selected speed', () => {
    const clock = new SandboxClock(20);
    let ticks = 0;
    const tick = () => { ticks += 1; };
    clock.update(1000, tick);
    expect(ticks).toBe(0);
    clock.advanceSecond(tick);
    expect(ticks).toBe(20);
    clock.setSpeed(0.5, 1000);
    clock.setPaused(false, 1000);
    clock.advanceSecond(tick);
    clock.update(1200, tick);
    expect(ticks).toBe(22);
    clock.setPaused(true, 1200);
    clock.update(1400, tick);
    expect(ticks).toBe(22);
  });

  it.each(SANDBOX_SPEEDS)('resolves identical combat per tick at %sx', speed => {
    const direct = matchFor(combatScenarios.mixed.setup);
    const paced = matchFor(combatScenarios.mixed.setup);
    const clock = new SandboxClock(paced.tickRate);
    clock.setSpeed(speed, 0);
    clock.setPaused(false, 0);
    for (let time = 25; time <= 12_000 / speed; time += 25) clock.update(time, () => paced.step());
    for (let ticks = 0; ticks < 240; ticks++) direct.step();
    expect(paced.getProjection('a')).toEqual(direct.getProjection('a'));
    expect(paced.getSandboxLog(true)).toEqual(direct.getSandboxLog(true));
  });
});

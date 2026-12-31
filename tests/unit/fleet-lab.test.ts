import { expect, it } from 'vitest';
import {
  Match,
  combatScenarios,
  fleetPresets,
  labDefaults,
  isPlayableShip,
  loadCatalog,
} from '@star-realms/simulation';
import { Market } from '../../packages/simulation/src/market';

const catalog = loadCatalog().data!;
const base = { matchId: 'lab', seed: 2026, catalog };
function scenario(name: keyof typeof fleetPresets) {
  return new Match({ ...base, sandbox: fleetPresets[name].setup });
}
const spawn = { kind: 'spawn', owner: 'a', unitId: 'scout', point: { x: 1100, y: 1700 }, count: 1 } as const;

it('restricts editing and the historical design at every entry point', () => {
  const ordinary = new Match(base);
  expect(ordinary.editFleet(spawn)).toBe(false);
  expect(ordinary.getReplay()).not.toHaveProperty('fleetEdits');
  expect(() => new Market(catalog, 1, ['stealth_needle'])).toThrow();
  const lab = scenario('approvedFleet');
  expect(lab.editFleet({ ...spawn, unitId: 'stealth_needle' })).toBe(false);
  const playable = catalog.units
    .filter(isPlayableShip)
    .map((u) => u.id)
    .sort();
  expect(playable).toHaveLength(30);
  expect(
    lab
      .getDevelopmentShips()
      .map((s) => s.unitId)
      .sort(),
  ).toEqual(playable);
  lab.editFleet({ kind: 'clear', owner: 'a' });
  for (const unitId of playable) expect(lab.editFleet({ ...spawn, unitId })).toBe(true);
  expect(lab.getDevelopmentShips()).toHaveLength(30);
  const copy = scenario('approvedFleet');
  for (const { action } of lab.getReplay().fleetEdits!) copy.editFleet(action);
  expect(copy.getDevelopmentShips()).toEqual(lab.getDevelopmentShips());
});
it('holds disabled ships, repairs once, then removes them', () => {
  const lab = scenario('approvedFleet');
  const ids = lab.getDevelopmentShips().map((s) => s.id);
  const options = { ...labDefaults('parade'), instantRepair: true, noRecovery: true };
  lab.editFleet({ kind: 'options', options });
  lab.editFleet({ kind: 'disable', ids });
  lab.step();
  lab.step();
  expect(lab.getDevelopmentShips()).toHaveLength(0);
  expect(lab.getProjection('a').disabledShips).toHaveLength(30);
  lab.editFleet({ kind: 'options', options: { ...options, noRecovery: false } });
  lab.step();
  lab.step();
  expect(lab.getDevelopmentShips()).toHaveLength(30);
  lab.editFleet({ kind: 'remove', ids: lab.getDevelopmentShips().map((s) => s.id) });
  expect(lab.getDevelopmentShips()).toHaveLength(0);
});
it('opens with a regular economy and only scripts local waves', () => {
  const lab = scenario('openSkirmish');
  expect(lab.getProjection('a').own.trade).toBe(new Match(base).getProjection('a').own.trade);
  lab.editFleet({ kind: 'options', options: { ...labDefaults('open'), raidSeconds: 1 } });
  for (let i = 0; i < 21; i++) lab.step();
  expect(lab.getDevelopmentShips().filter((s) => s.unitId === 'blob_fighter')).toHaveLength(4);
});
const counts = {
  approvedFleet: 30,
  starEmpire: 12,
  machineCult: 12,
  blobFleet: 20,
  empireVsBlob: 32,
  convoy: 17,
  capitals: 7,
  mixedBattle: 50,
  largeBattle: 200,
  openSkirmish: 20,
};
for (const name of Object.keys(counts) as (keyof typeof counts)[]) {
  it(
    'deploys ' + name,
    () => {
      expect(combatScenarios[name]).toBe(fleetPresets[name]);
      const lab = scenario(name);
      expect(lab.getDevelopmentShips()).toHaveLength(counts[name]);
      const mode = fleetPresets[name].setup.fleetLab;
      if (mode === 'battle' || mode === 'convoy') {
        for (let i = 0; i < 200; i++) lab.step();
        expect(lab.getDevelopmentShips().length).toBeLessThan(counts[name]);
        expect(lab.getSandboxLog(true).length).toBeGreaterThan(0);
      }
    },
    30000,
  );
}

it('commands every design through the normal order path', () => {
  const lab = scenario('approvedFleet');
  const fleet = lab.getDevelopmentShips();
  for (const [i, ship] of fleet.entries()) {
    const command = {
      matchId: 'lab',
      playerId: 'a',
      tick: i,
      sequence: i + 1,
      payload: { type: 'move', shipIds: [ship.id], formation: 'balanced', target: { x: 2400, y: 2650 } },
    };
    expect(lab.submit('a', command).accepted, ship.unitId).toBe(true);
    lab.step();
  }
  for (let i = 0; i < 30; i++) lab.step();
  const moved = lab.getDevelopmentShips();
  for (const ship of fleet) {
    const current = moved.find((s) => s.id === ship.id)!;
    expect(Math.hypot(current.x - ship.x, current.y - ship.y), ship.unitId).toBeGreaterThan(0);
  }
});

it('rejects fleet edits on the wire and allows accelerated purchases only locally', () => {
  const command = { matchId: 'lab', playerId: 'a', tick: 0, sequence: 1 };
  const normal = new Match(base);
  expect(normal.submit('a', { ...command, payload: spawn })).toEqual({ accepted: false, reason: 'malformed' });
  const lab = scenario('openSkirmish');
  lab.editFleet({
    kind: 'options',
    options: { ...labDefaults('open'), unlimitedTrade: true, instantDeployment: true },
  });
  expect(lab.submit('a', { ...command, payload: { type: 'purchase', offerId: 'explorer' } }).accepted).toBe(true);
  lab.step();
  expect(lab.getDevelopmentShips().some((s) => s.unitId === 'explorer')).toBe(true);
});

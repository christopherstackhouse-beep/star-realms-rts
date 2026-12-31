import { expect, it, vi } from 'vitest';
import { combatScenarios, loadCatalog, Match } from '@star-realms/simulation';
import type { RecoveryAction } from '@star-realms/simulation';
import * as ships from '../../packages/simulation/src/ships';
import { BattlefieldCamera } from '../../apps/client/src/camera';
import { hulls, pose, progress } from '../../apps/client/src/wreckage';

const catalog = loadCatalog().data!;
const units = new Map(catalog.units.map(u => [u.id,u]));
const fixture = (scenario: keyof typeof combatScenarios = 'wreckage') =>
  new Match({ matchId: 'wreck', seed: 5, catalog, sandbox: combatScenarios[scenario].setup });
const view = (m: Match) => m.getProjection('a');
const wrecks = (m: Match) => hulls(view(m),units);
function advance(m: Match, ticks: number) {
  for (let i=0; i<ticks; i++) m.step();
}
function act(m: Match, ...actions: RecoveryAction[]) {
  for (const a of actions) expect(m.sandboxRecovery(a)).toBe(true);
  m.step();
}
const id = 'a-sandbox-2';
const lose = { kind: 'disable', ids: [id] } as const;
const instant = { kind: 'instant', recurring: false } as const;

it('reconstructs unique losses from snapshots with stable contracts, including zero-frame repairs', () => {
  const m = fixture();
  expect(wrecks(m)).toEqual([]);
  act(m,lose,instant);
  expect(wrecks(m)).toEqual([]);
  act(m,lose,lose);
  expect(wrecks(m)).toHaveLength(1);
  const first = wrecks(m)[0]!;
  expect(first.job?.shipId).toBe(id);
  expect(hulls(JSON.parse(JSON.stringify(view(m))),units)).toEqual([first]);
  advance(m,399);
  expect(wrecks(m)[0]?.key).toBe(first.key);
  m.step();
  expect(wrecks(m)).toEqual([]);
  expect(view(m).ships.filter(s => s.id === id)).toHaveLength(1);
  advance(m,80);
  act(m,lose);
  expect(wrecks(m)[0]?.anchor).not.toEqual(first.anchor);
  expect(wrecks(m)[0]?.key).not.toBe(first.key);
  expect(wrecks(fixture())).toEqual([]);
});

it('retains both disabled hulls through reserve and excludes the waiting purchase', () => {
  const m = fixture('wreckageCapacity');
  expect(view(m).deployments).toHaveLength(1);
  act(m,{ kind: 'relay', enabled: false },instant,instant);
  advance(m,120);
  expect(view(m).recovery).toHaveLength(3);
  expect(wrecks(m)).toHaveLength(2);
  for (const h of wrecks(m)) expect(progress(h.job!,h.unit,view(m))).toMatchObject({ percent: 100, status: 'Awaiting fleet capacity' });
  expect(view(m)).toMatchObject({ activeCapacity: 30, contractedCapacity: 33 });
  act(m,{ kind: 'relay', enabled: true });
  expect(wrecks(m)).toEqual([]);
  expect(view(m).activeCapacity).toBe(33);
});

it('keeps a completed hull until a physical berth is available', () => {
  const m = fixture();
  act(m,lose);
  const spawn = vi.spyOn(ships,'spawnShip').mockReturnValue(undefined);
  try {
    act(m,instant);
    const h = wrecks(m)[0]!;
    expect(progress(h.job!,h.unit,view(m)).status).toBe('Awaiting available launch position');
  } finally { spawn.mockRestore(); }
  m.step();
  expect(wrecks(m)).toEqual([]);
});

it('keeps drift bounded, static when reduced and independent of gameplay RNG and replay', () => {
  const m = fixture('massWreckage');
  const camera = new BattlefieldCamera(6000,4000,{ x: 600,y: 2000 });
  const options = { units, selected: null, still: false, symbols: true, cinematic: false, roster: true,
    quality: 'high' as const, inspect: () => undefined };
  act(m,{ kind: 'disable', ids: view(m).ships.map(s => s.id) });
  expect(view(m).activeCapacity).toBe(0);
  expect(wrecks(m)).toHaveLength(40);
  advance(m,150);
  for (const h of wrecks(m)) {
    const p = pose(h,view(m),options,camera);
    expect(p).toEqual(pose(h,view(m),options,camera));
    expect(Math.hypot(p.x-h.anchor.x,p.y-h.anchor.y)).toBeLessThanOrEqual(35);
    expect(pose(h,view(m),{ ...options, still: true },camera)).toMatchObject(h.anchor);
  }
  act(m,instant,instant);
  const replay = fixture('massWreckage');
  const log = m.getReplay();
  for (let i=0; i<log.tick; i++) {
    for (const a of log.sandboxRecovery) if (a.tick === i) replay.sandboxRecovery(a.action);
    replay.step();
  }
  expect(view(replay)).toEqual(view(m));
  advance(m,2200);
  expect(view(m).ships).toHaveLength(40);
  expect(wrecks(m)).toEqual([]);
});

it('leaves movement and fire through disabled hulls identical to an empty lane', () => {
  function lane(y: number) {
    const m = new Match({ catalog, matchId: 'lane', seed: 23, sandbox: { recovery: { disabled: 1 }, ships: [
      { owner: 'a', unitId: 'explorer', x: 1900, y },
      { owner: 'a', unitId: 'viper', x: 1790, y: 2000 },
      { owner: 'b', unitId: 'viper', x: 2300, y: 2000, stance: 'hold' },
    ] } });
    expect(m.submit('a',{ matchId: 'lane', playerId: 'a', tick: 0, sequence: view(m).own.nextSequence,
      payload: { type: 'move', shipIds: [id], formation: 'balanced', target: { x: 2220,y: 2000 } } }).accepted).toBe(true);
    return m;
  }
  const through = lane(2000);
  const clear = lane(2500);
  let crossed = false;
  let damaged = false;
  for (let i=0;i<130;i++) {
    through.step();
    clear.step();
    const v = view(through);
    expect(v.ships).toEqual(view(clear).ships);
    crossed ||= v.ships.some(s => s.id === id && s.x > 1900);
    damaged ||= v.ships.some(s => s.hull < s.maxHull);
    expect(v.own.trade).toBe(20);
  }
  expect(crossed && damaged).toBe(true);
});

it('rejects movement and attacks against disabled contracts, even when the wreck is visible', () => {
  const m = fixture('wreckageVisibility');
  expect(view(m).enemyWreckage).toHaveLength(1);
  const command = { matchId: 'wreck', playerId: 'a', sequence: view(m).own.nextSequence, tick: 0 };
  expect(m.submit('a',{ ...command, payload: { type: 'move', shipIds: ['a-sandbox-1'],
    formation: 'balanced',target: { x: 1800,y: 1900 } } }).accepted).toBe(false);
  expect(m.submit('a',{ ...command, payload: { type: 'combat', shipIds: [id],
    order: { kind: 'attack',targetId: 'b-sandbox-3' } } }).accepted).toBe(false);
  act(m,{ kind: 'picket',near: false });
  expect(view(m).enemyWreckage).toEqual([]);
  expect(wrecks(m)).toHaveLength(1);
});

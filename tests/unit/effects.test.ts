import { expect, it } from 'vitest';
import { combatScenarios, loadCatalog, Match } from '@star-realms/simulation';
import { EffectHistory, limits, profile, profiles, styles } from '../../apps/client/src/effect-profiles';

const catalog = loadCatalog().data!;
const units = new Map(catalog.units.map(u=>[u.id,u]));
function fixture(id: keyof typeof combatScenarios) {
  const match = new Match({catalog,seed:42,matchId:'effects',sandbox:combatScenarios[id].setup});
  const history = new EffectHistory(match.getProjection('a'),units);
  function step(...actions: Parameters<Match['sandboxRecovery']>[0][]) {
    actions.forEach(a=>match.sandboxRecovery(a));
    match.step();
    const v = match.getProjection('a');
    history.update(v);
    return v;
  }
  return {match,history,step};
}
const disable = {kind:'disable',ids:['a-sandbox-1']} as const;
const instant = {kind:'instant',recurring:false} as const;

it('covers the roster and scales detail without dropping the basic cue',()=>{
  const ships = catalog.units.filter(u=>u.type==='ship');
  expect(ships).toHaveLength(31);
  expect(profiles.map(p=>p.seconds)).toEqual([.5,.8,1.2,1.8,2.5,3.5]);
  expect(profiles.map(p=>p.pieces)).toEqual([3,4,7,10,15,22]);
  for (const u of ships) {
    const p = profile(u);
    expect(p.kind).toBe(styles[u.faction].kind);
    expect(p.seconds).toBeGreaterThan(0);
    expect(p.sockets.discharge.length).toBeGreaterThanOrEqual(2);
  }
  expect(combatScenarios.destructionScale.setup.ships.map(s=>profile(units.get(s.unitId)!).size)).toEqual([0,1,2,3,4,5]);
  expect((['low','medium','high'] as const).map(q=>limits(q,false,false).fragments)).toEqual([45,108,180]);
  expect(limits('high',true,false).sparks).toBe(0);
});

it('tracks consecutive losses once and drops stale, interrupted and same-tick effects',()=>{
  const {history,step,match} = fixture('capitalDestruction');
  const v = step(disable);
  expect(v.recovery[0]!.readyTick).toBe(1+units.get('dreadnaught')!.repair_seconds*20);
  const first = [...history.bursts.values()][0]!;
  history.update(v);
  expect([...history.bursts.values()]).toEqual([first]);
  expect(first.tick).toBe(1);
  expect(new EffectHistory(v,units).bursts.size).toBe(0);
  step(instant);
  expect(history.echoes.size).toBe(1);
  expect(history.bursts.size).toBe(0);
  step(disable);
  expect(history.echoes.size).toBe(0);
  expect([...history.bursts.values()][0]?.tick).toBe(3);
  match.step();
  step();
  expect(history.bursts.size).toBe(0);
  const immediate = fixture('capitalDestruction');
  expect(immediate.step(disable,instant).recovery).toHaveLength(0);
  expect(immediate.history.echoes.size+immediate.history.bursts.size).toBe(0);
});

it('waits for successful launch and excludes new purchases',()=>{
  const {history,step} = fixture('retrieval');
  step({kind:'disable',ids:['a-sandbox-1','a-sandbox-2','a-sandbox-3']});
  const v = step({kind:'relay',enabled:false},instant,instant,instant);
  expect(v.recovery.map(j=>j.state)).toEqual(['reserve','reserve','reserve']);
  expect(history.echoes.size).toBe(0);
  step({kind:'relay',enabled:true});
  expect(history.echoes.size).toBe(3);
  for (let i=0;i<25;i++) step();
  expect(history.echoes.size).toBe(0);
  const purchase = fixture('wreckageCapacity');
  const job = purchase.match.getProjection('a').recovery.find(j=>!j.loss)!;
  for (let i=0;i<job.readyTick;i++) purchase.step();
  expect(purchase.match.getProjection('a').ships.some(s=>s.id===job.shipId)).toBe(true);
  expect(purchase.history.echoes.size).toBe(0);
});

it('follows one actual offensive event without changing combat or recovery',()=>{
  const {history,step} = fixture('lastStandEffects');
  const control = fixture('lastStandEffects').match;
  const action = {kind:'disable',ids:['a-sandbox-2']} as const;
  control.sandboxRecovery(action);
  for (let i=0;i<40;i++) {
    control.step();
    const v = i ? step() : step(action);
    history.update(v);
    expect(v).toEqual(control.getProjection('a'));
    if (!i) {
      expect(history.stands.size).toBe(1);
      expect(v.enemyWreckage).toHaveLength(1);
    }
  }
});

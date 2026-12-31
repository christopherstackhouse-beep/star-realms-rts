// npx tsx tests/wreckage-benchmark.ts
import { loadCatalog, Match } from '@star-realms/simulation';
import type { PlayerProjection } from '@star-realms/protocol';
import type { SandboxShip } from '../packages/simulation/src/sandbox';

const catalog = loadCatalog().data!;
const wing: SandboxShip[] = Array.from({ length: 200 }, (_, i) => ({
  owner: 'a', unitId: 'viper', x: 1700 + i%20*42, y: 1810 + Math.floor(i/20)*42,
}));
const combat: SandboxShip[] = wing.map((s,i) => ({ ...s, owner: i%20 < 10 ? 'a' : 'b',
  x: s.x + (i%20 < 10 ? -50 : 50), stance: 'aggressive' }));
function fixture(ships: SandboxShip[], capacity = 200, disabled = 0, picket = false) {
  return new Match({ matchId: 'bench', seed: 42, catalog: { ...catalog, balance: {
    ...catalog.balance, starting_capacity: capacity } }, sandbox: { ships, recovery: { disabled, picket } } });
}
function tick(m: Match) {
  const start = performance.now();
  m.step();
  const split = performance.now();
  m.getProjection('a');
  m.getProjection('b');
  const end = performance.now();
  if (end - start > 50) console.log(JSON.stringify({ slowTick: m.getProjection('a').tick, step: +(split-start).toFixed(3), projections: +(end-split).toFixed(3) }));
  return end-start;
}
function sizes(v: PlayerProjection) {
  const bytes = Buffer.byteLength(JSON.stringify(v));
  const previous = JSON.stringify(v,(key,val) => key === 'enemyWreckage' || key === 'lossHeading' ? undefined : val);
  return [bytes,bytes-Buffer.byteLength(previous)];
}
function report(name: string,m: Match, samples: number[]) {
  const spikes = samples.flatMap((ms,i) => ms>50 ? [[i,+ms.toFixed(3)]] : []);
  samples.sort((a,b) => a-b);
  const q = (p: number) => +samples[Math.ceil(samples.length*p)-1]!.toFixed(3);
  console.log(JSON.stringify({ name,n:samples.length,median:q(.5),p95:q(.95),p99:q(.99),worst:q(1),
    spikes,a:sizes(m.getProjection('a')),b:sizes(m.getProjection('b')) }));
}
const active = fixture(combat);
report('combat',active,Array.from({ length: 400 },()=>tick(active)));
const fleet = fixture(wing);
const ids = fleet.getProjection('a').ships.map(s => s.id);
const losses: number[] = [];
const launches: number[] = [];
for (let i=0;i<20;i++) {
  fleet.sandboxRecovery({ kind: 'disable', ids });
  losses.push(tick(fleet));
  if (fleet.getProjection('a').disabledShips.length !== 200) throw new Error('Loss count');
  const samples: number[] = [];
  for (let j=0;j<399;j++) {
    if (i === 0) samples.push(tick(fleet));
    else fleet.step();
  }
  if (i === 0) report('repair',fleet,samples);
  launches.push(tick(fleet));
  if (fleet.getProjection('a').ships.length !== 200) throw new Error('Launch count');
}
const lost = fixture(wing,200,200);
report('disable',lost,losses);
report('launch',fleet,launches);
const reserve = fixture(wing,0,200);
for (let i=0;i<400;i++) reserve.step();
if (reserve.getProjection('a').recovery.filter(j => j.blocked === 'capacity').length !== 200) throw new Error('Reserve count');
report('reserve',reserve,Array.from({ length: 400 },()=>tick(reserve)));
const coverage = fixture([{ owner:'a',unitId:'explorer',x:1150,y:2200 },
  { owner:'a',unitId:'scout',x:1900,y:2000,stance:'hold' },
  ...wing.map(s => ({ ...s, owner: 'b' as const }))],200,1,true);
const visibility = Array.from({ length: 398 },(_,i) => {
  coverage.sandboxRecovery({ kind: 'picket',near:i%2 === 1 });
  const duration = tick(coverage);
  if (!!coverage.getProjection('a').enemyWreckage.length !== (i%2 === 1)) throw new Error('Coverage');
  return duration;
});
report('coverage',coverage,visibility);

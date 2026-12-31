// Run with node --cpu-prof --import tsx tests/projection-benchmark.ts.
import { loadCatalog, Match, wreckField } from '@star-realms/simulation';

const catalog = loadCatalog().data!;
const ships = wreckField(200,16);
const sensors = ships.slice(0,80).map(s=>({...s,owner:'b' as const}));
const match = new Match({ catalog, seed:4, matchId:'profile',
  sandbox:{ships:[...ships,...sensors],recovery:{disabled:200}} });
const visible = match.getProjection('b').enemyWreckage.length;
const samples = [];
for (let i=0;i<2400;i++) {
  const t = performance.now();
  match.getProjection('a');
  match.getProjection('b');
  samples.push(performance.now()-t);
}
samples.sort((a,b)=>a-b);
console.log({ visible, median:samples[1200], p95:samples[2280], p99:samples[2376],
  worst:samples.at(-1), spikes:samples.filter(v=>v>50) });

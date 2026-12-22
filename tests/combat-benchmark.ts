// Run with npx tsx tests/combat-benchmark.ts from the workspace root.
import { loadCatalog, Match } from '@star-realms/simulation';

const result = loadCatalog();
if (!result.success) throw result.error;
const ships = (['a', 'b'] as const).flatMap((owner, side) =>
  Array.from({ length: 100 }, (_, index) => ({
    owner, unitId: side ? 'blob_fighter' : 'imperial_fighter', stance: 'aggressive' as const,
    x: 2300 + (side ? 1 : -1) * (75 + 38 * (index % 10)), y: 1829 + 38 * Math.floor(index / 10),
  })));

for (let run = 1; run <= 3; run++) {
  const match = new Match({ catalog: result.data, matchId: 'bench', seed: 23, sandbox: { ships } });
  const samples: number[] = [];
  for (let i = 0; i < 400; i++) {
    const start = performance.now();
    match.step();
    match.getProjection('a');
    match.getProjection('b');
    if (i >= 20) samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  const ms = (p: number) => samples[Math.floor(samples.length * p)]!.toFixed(3);
  console.log({ run, medianMs: ms(.5), p95Ms: ms(.95), maxMs: samples.at(-1)!.toFixed(3),
    survivors: match.getDevelopmentShips().length });
}

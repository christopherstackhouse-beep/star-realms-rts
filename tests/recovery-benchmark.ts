import { loadCatalog, Match } from '@star-realms/simulation';

const catalog = loadCatalog().data!;
const ships = Array.from({ length: 200 }, (_, i) => ({
  owner: 'a' as const, unitId: 'viper', x: 900 + 45 * (i % 20), y: 1650 + 45 * Math.floor(i / 20),
}));
function fixture(capacity: number) {
  return new Match({ seed: 4, matchId: 'bench', sandbox: { ships, recovery: {} },
    catalog: { ...catalog, balance: { ...catalog.balance, starting_capacity: capacity } } });
}
function timed(m: Match) {
  const start = performance.now();
  m.step();
  m.getProjection('a');
  m.getProjection('b');
  return performance.now() - start;
}
function report(label: string, samples: number[]) {
  const sorted = samples.sort((a, b) => a - b);
  const value = (p: number) => sorted[Math.ceil(sorted.length * p) - 1]!.toFixed(3);
  console.log(label, samples.length, value(.5), value(.95), value(1));
}
function disableAll(m: Match) {
  m.sandboxRecovery({ kind: 'disable', ids: m.getProjection('a').ships.map(s => s.id) });
  m.step();
}
const mass = fixture(200);
for (let i = 0; i < 20; i++) timed(mass);
report('active', Array.from({ length: 380 }, () => timed(mass)));
const bursts: number[] = [];
for (let i = 0; i < 20; i++) {
  disableAll(mass);
  const samples = Array.from({ length: 399 }, () => timed(mass));
  if (!i) report('repairing', samples);
  bursts.push(timed(mass));
  if (mass.getProjection('a').activeCapacity !== 200) throw new Error('Incomplete launch');
}
report('redeploy', bursts);
const limited = fixture(30);
disableAll(limited);
for (let i = 0; i < 400; i++) limited.step();
if (limited.getProjection('a').recovery.length !== 170) throw new Error('Expected 170 in reserve');
report('reserve', Array.from({ length: 380 }, () => timed(limited)));
report('relay changes', Array.from({ length: 380 }, (_, i) => {
  limited.sandboxRecovery({ kind: 'relay', enabled: i % 2 === 0 });
  return timed(limited);
}));

import { fleetPresets, Match, loadCatalog } from '@star-realms/simulation';
const catalog = loadCatalog().data!;
for (const name of ['normal', 'approvedFleet', 'mixedBattle', 'half', 'largeBattle', 'recovery'] as const) {
  const large = fleetPresets.largeBattle.setup;
  const sandbox =
    name === 'normal'
      ? undefined
      : name === 'half'
        ? { ...large, ships: large.ships.filter((_, i) => i % 100 >= 25 && i % 100 < 75) }
        : fleetPresets[name === 'recovery' ? 'approvedFleet' : name].setup;
  const match = new Match({ matchId: 'bench', seed: 2026, catalog, ...(sandbox ? { sandbox } : {}) });
  const ships = match.getDevelopmentShips();
  if (name === 'recovery') match.editFleet({ kind: 'disable', ids: ships.map((s) => s.id) });
  const ticks = name === 'recovery' ? 2400 : 200;
  const samples: number[] = [];
  for (let i = 0; i < ticks; i++) {
    const start = performance.now();
    match.step();
    match.getProjection('a');
    match.getProjection('b');
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log(
    name,
    ships.length,
    match.getDevelopmentShips().length,
    ticks,
    [
      samples.reduce((a, b) => a + b, 0) / ticks,
      ...[0.5, 0.95, 0.99].map((q) => samples[Math.ceil(ticks * q) - 1]!),
    ].map((v) => v.toFixed(3)),
  );
}

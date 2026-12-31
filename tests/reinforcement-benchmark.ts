import { loadCatalog, Match } from '@star-realms/simulation';
import type { CommandPayload } from '@star-realms/protocol';

const data = loadCatalog().data!;
const catalog = { ...data, balance: { ...data.balance, starting_capacity: 200 } };
const ships = Array.from({ length: 200 }, (_, i) => ({
  owner: 'a' as const, unitId: 'viper', x: 1900 + 50*(i%10), y: 1450 + 54*Math.floor(i/10),
}));
function run(change: boolean, threats: boolean, staging?: 'mixed' | 'relocate') {
  const m = new Match({ catalog, matchId: 'flight', seed: 41, sandbox: { recovery: {},
    ships: threats ? [...ships, { owner: 'a', unitId: 'viper', x: 1230, y: 2000, stance: 'hold' },
      { owner: 'b', unitId: 'viper', x: 1490, y: 2000, stance: 'hold' }] : ships } });
  if (threats) m.sandboxRecovery({ kind: 'relay', enabled: true });
  function issue(payload: CommandPayload) {
    const v = m.getProjection('a');
    if (!m.submit('a', { tick: v.tick, sequence: v.own.nextSequence, matchId: v.matchId, playerId: 'a', payload }).accepted) {
      throw new Error(payload.type);
    }
  }
  const ids = m.getProjection('a').ships.slice(0,200).map(s => s.id);
  const fleets = Array.from({length:10}, (_, i) => 'a-fleet-' + (i+1));
  for (const [i, fleetId] of fleets.entries()) {
    issue({ type: 'create-fleet', name: fleetId, shipIds: ids.slice(i*20, i*20+20), formation: 'balanced' });
    m.step();
    issue({ type: 'fleet-rally', fleetId, target: { x: 1100, y: 1200 + i*125 } });
    m.step();
    if (staging) {
      const mode = staging === 'mixed' ? (['rejoin', 'home', 'fleet'] as const)[i%3]! : 'fleet';
      issue({ type: 'reinforcement', fleetId, mode });
      m.step();
    }
  }
  m.sandboxRecovery({ kind: 'disable', ids: ids.filter((_,i) => i%2 === 0) });
  m.step();
  for (let i=0; i<389; i++) m.step();
  for (const [i, fleetId] of fleets.entries()) {
    issue({ type: 'move-fleet', fleetId, target: { x: 2720, y: 1200 + 150*i } });
    m.step();
  }
  const samples: number[] = [];
  for (let i=0; i<400; i++) {
    if (staging === 'relocate' && i%60 < 10) {
      issue({ type: 'fleet-rally', fleetId: fleets[i%10]!,
        target: { x: i%120 < 60 ? 1780 : 1250, y: 1250 + 155*(i%10) } });
    }
    if (change && i > 0 && i%40 < 10) issue({ type: 'reinforcement', fleetId: fleets[i%10]!,
      mode: i%80 < 40 ? 'home' : 'rejoin' });
    const start = performance.now();
    m.step();
    const v = m.getProjection('a');
    m.getProjection('b');
    samples.push(performance.now()-start);
    if (!i && (v.reinforcements.length !== 100 || v.activeCapacity < 200)) throw new Error('Incomplete burst');
  }
  for (const [tick, ms] of samples.entries()) if (ms > 50) console.log("Over budget", tick, ms);
  const burst = samples[0]!;
  samples.sort((a,b) => a-b);
  console.log({ change, threats, staging, burst, median: samples[199], p95: samples[379], worst: samples[399],
    searches: m.reinforcementSearches, perTick: m.reinforcementSearches/samples.length });
}
run(false,false);
run(false,true);
run(true,true);
run(false,true,'mixed');
run(false,true,'relocate');

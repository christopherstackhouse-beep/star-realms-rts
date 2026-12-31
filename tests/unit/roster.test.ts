import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Match, loadCatalog } from '@star-realms/simulation';
import { Recovery } from '../../packages/simulation/src/recovery';
import { RecoveryRoster } from '../../apps/client/src/recovery-roster';
import { BattlefieldCamera } from '../../apps/client/src/camera';

it('distinguishes berth delays from capacity and omits pending purchases from the repair list', () => {
  const catalog = loadCatalog().data!;
  const view = new Match({ catalog, matchId: 'berth', seed: 9 }).getProjection('a');
  const units = new Map(catalog.units.map(u => [u.id, u]));
  const camera = new BattlefieldCamera(6000, 4000, { x: 600, y: 2000 });
  const ledger = new Recovery(30, 42);
  const render = () => renderToStaticMarkup(createElement(RecoveryRoster, {
    view: { ...view, ...ledger.snapshot() }, units, camera, locate: () => undefined,
  }));
  ledger.purchase({ shipId: 'a-purchase-1', unitId: 'viper', orderedTick: 0, readyTick: 40 }, units.get('viper')!);
  expect(render()).not.toContain('Viper');
  expect(render()).not.toContain('All ships operational');
  ledger.resolve(40, [], () => true, () => 10, () => false);
  expect(render()).toContain('Awaiting an available deployment position');
  expect(render()).toContain('0 awaiting capacity');
  expect(render()).toContain('New purchase');
  ledger.resolve(41, [], () => true, () => 30, () => false);
  expect(render()).toContain('Awaiting fleet capacity');
  expect(render()).not.toContain('available deployment position');
  ledger.resolve(42, [], () => true, () => 10, () => true);
  expect(render()).toContain('All ships operational');
});

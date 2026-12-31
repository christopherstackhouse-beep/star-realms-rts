import { arrange, members, readSelection } from '../../apps/client/src/yard/layout';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { Box3, Vector3 } from 'three';
import { decode, designs, manifest, meshes, ModelPool, type Design } from '../../apps/client/src/yard/models';
import { fleet, initial, preview, Resources, ships } from '../../apps/client/src/yard/preview';

function bytes(d: Design) {
  return Uint8Array.from(readFileSync('apps/client/public' + d.path)).buffer;
}
const scout = designs[0]!;
it('rejects invalid design metadata', () => {
  for (const patch of [
    { length: 0 },
    { scale: -1 },
    { sha256: 'invalid' },
    { path: '/models/../Test.glb' },
    { hull: '' },
  ]) {
    expect(manifest.safeParse([{ ...scout, ...patch }]).success).toBe(false);
  }
  expect(manifest.safeParse([scout, scout]).success).toBe(false);
});
it.each(designs)('checks $name bytes, geometry, normalization and hardpoints', async (d) => {
  const data = bytes(d);
  expect(createHash('sha256').update(new Uint8Array(data)).digest('hex')).toBe(d.sha256);
  const unit = ships.find((s) => s.id === d.id)!;
  expect(unit).toMatchObject({ name: d.name, faction: d.faction });
  const m = await decode(d, data);
  expect([m.triangles, m.parts.length, +m.size.x.toFixed(3)]).toEqual(
    {
      scout: [10688, 5, 1],
      viper: [6620, 9, 1.15],
      explorer: [17396, 8, 1.65],
      federation_shuttle: [7756, 7, 1.1],
      cutter: [4612, 5, 1.4],
      embassy_yacht: [9400, 5, 1.85],
      freighter: [13828, 17, 2.4],
      trade_escort: [5108, 5, 2.1],
      flagship: [16588, 6, 3.2],
      command_ship: [28064, 11, 4.5],
      imperial_fighter: [3604, 6, 1.2],
      corvette: [4604, 10, 1.55],
      imperial_frigate: [7688, 9, 2.15],
      survey_ship: [5528, 7, 1.8],
      battlecruiser: [6520, 8, 3.4],
      dreadnaught: [8780, 13, 4.75],
      trade_bot: [3604, 5, 1],
      missile_bot: [4456, 4, 1.1],
      supply_bot: [10632, 10, 1.65],
      patrol_mech: [8520, 7, 1.9],
      battle_mech: [7528, 7, 2.4],
      missile_mech: [9188, 8, 3],
      blob_fighter: [2884, 2, 1.15],
      trade_pod: [6316, 4, 1.3],
      battle_pod: [9012, 3, 1.4],
      ram: [3100, 2, 1.8],
      blob_destroyer: [6080, 5, 2.4],
      battle_blob: [5906, 5, 3.2],
      blob_carrier: [4964, 5, 3.75],
      mothership: [29330, 8, 5],
    }[d.id],
  );
  expect(new Box3().setFromObject(m.root, true).getCenter(new Vector3()).length()).toBeLessThan(1e-6);
  expect(m.size.z / m.size.x).toBeCloseTo(m.raw.z / m.raw.x);
  expect(d.forwardYaw).toBe(180);
  for (const mesh of meshes(m.root)) {
    const pos = mesh.geometry.getAttribute('position');
    expect(pos.array.every(Number.isFinite)).toBe(true);
    expect(mesh.geometry.index?.array.every((i) => i < pos.count)).toBe(true);
  }
  expect(m.engines).toHaveLength(d.engines.length);
  for (const socket of m.engines) {
    expect(socket.position.x).toBeLessThan(0);
    if (['Neutral', 'Trade Federation'].includes(d.faction))
      expect(socket.position.x).toBeCloseTo(d.id === 'embassy_yacht' ? -0.69463 : -d.length / 2);
    expect(socket.radius).toBeGreaterThan(0);
  }
  expect(m.weapons.length).toBe(d.anchors.tips?.length ?? d.weapons.length);
  if (['Neutral', 'Trade Federation'].includes(d.faction))
    expect(m.weapons).toHaveLength(
      ['viper', 'cutter'].includes(d.id) ? 2 : ['trade_escort', 'flagship', 'command_ship'].includes(d.id) ? 4 : 0,
    );
  if (d.id === 'viper') expect(m.weapons[0]!.position.x).toBeCloseTo(0.28897, 4);
  expect(m.parts).toEqual(expect.arrayContaining([d.hull, ...d.detachable]));
});
it('shares a single parse, isolates edits and waits for the final lease', async () => {
  const load = vi.fn((d: Design) => decode(d, bytes(d)));
  const pool = new ModelPool(load);
  const [a, b] = await Promise.all([pool.acquire(scout), pool.acquire(scout)]);
  expect(load).toHaveBeenCalledTimes(1);
  const first = meshes(a.root)[0]!,
    other = meshes(b.root)[0]!;
  expect(first.geometry).toBe(other.geometry);
  expect(first.material).not.toBe(other.material);
  const released = vi.spyOn(first.geometry, 'dispose');
  const r = new Resources();
  const update = preview(a, r);
  update({ ...initial, state: 'Disablement', hidden: scout.engines }, 1, 1, 10);
  const drive = scout.engines[0]!;
  expect(a.parts.get(drive)!.visible).toBe(false);
  expect(b.parts.get(drive)!.visible).toBe(true);
  update(initial, 2, 0, 10);
  expect(a.parts.get(drive)!.position).toEqual(b.parts.get(drive)!.position);
  const stress = fleet([a.model], 200, r);
  expect(stress.group.children).toHaveLength(a.model.meshCount + 2);
  r.dispose();
  a.dispose();
  pool.dispose();
  await Promise.resolve();
  expect(released).not.toHaveBeenCalled();
  b.dispose();
  b.dispose();
  expect(released).toHaveBeenCalledOnce();
});
it('rejects missing nodes and retries failed downloads', async () => {
  await expect(decode({ ...scout, hull: 'Missing' }, bytes(scout))).rejects.toThrow('Missing component');
  await expect(decode(scout, new ArrayBuffer(32))).rejects.toThrow('Invalid GLB');
  const load = vi.fn((d: Design) => decode(d, bytes(d))).mockRejectedValueOnce(Error('offline'));
  const pool = new ModelPool(load);
  await expect(pool.acquire(scout)).rejects.toThrow('offline');
  (await pool.acquire(scout)).dispose();
  pool.dispose();
  expect(load).toHaveBeenCalledTimes(2);
});

it('retires an in-flight load once when the view closes', async () => {
  const model = await decode(scout, bytes(scout));
  const released = vi.spyOn(meshes(model.root)[0]!.geometry, 'dispose');
  const pool = new ModelPool(async () => model);
  const pending = pool.acquire(scout);
  pool.dispose();
  await expect(pending).rejects.toThrow('Pool closed');
  expect(released).toHaveBeenCalledOnce();
});

it('limits fleet routes to approved models', () => {
  expect(members('all')).toHaveLength(30);
  expect(['star-empire', 'machine-cult', 'blob'].map((f) => members(f).length)).toEqual([6, 6, 8]);
  expect(members('trade-federation')).toHaveLength(7);
  expect(readSelection(new URLSearchParams('compare=all,bogus&ship=no&count=300'))).toMatchObject({
    mode: 'Inspect',
    id: 'scout',
    count: 25,
  });
  expect(readSelection(new URLSearchParams('stress=neutral&ship=command_ship'))).toMatchObject({ id: 'mixed' });
  expect(members('scout,federation_shuttle')).toHaveLength(2);
});
it('frames disjoint spheres across scales and viewport shapes', async () => {
  const models = await Promise.all(designs.map((d) => decode(d, bytes(d))));
  for (const [w, h] of [
    [320, 510],
    [844, 250],
    [900, 650],
    [1800, 600],
  ] as const)
    for (const normalized of [true, false]) {
      const diam = models.map((m) => m.size.length() / (normalized ? m.size.x : 1));
      const { cells, vertical } = arrange(diam, w, h);
      cells.forEach(({ x, y }, i) => {
        const r = diam[i]! / 2;
        expect(Math.abs(x) + r).toBeLessThan((vertical * w) / h / 2);
        expect(Math.abs(y) + r).toBeLessThan(vertical / 2);
        cells
          .slice(0, i)
          .forEach((c, j) => expect(Math.hypot(c.x - x, c.y - y)).toBeGreaterThan(r + diam[j]! / 2));
      });
    }
});

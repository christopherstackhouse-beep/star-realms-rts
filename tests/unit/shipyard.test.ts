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
  expect([m.triangles, m.parts.length, m.size.x]).toEqual(
    {
      scout: [10688, 5, 1],
      viper: [6620, 9, 1.2],
      explorer: [17396, 8, 1.6],
    }[d.id],
  );
  expect(new Box3().setFromObject(m.root, true).getCenter(new Vector3()).length()).toBeLessThan(1e-6);
  expect(m.size.z / m.size.x).toBeCloseTo(m.raw.z / m.raw.x);
  expect(m.engines).toHaveLength(2);
  for (const socket of m.engines) expect(socket.position.x).toBeCloseTo(-d.length / 2);
  expect(m.weapons).toHaveLength(unit.combat_value ? 2 : 0);
  for (const socket of m.weapons) expect(socket.position.x).toBeCloseTo(0.30153, 4);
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

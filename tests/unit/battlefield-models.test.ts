import { readFileSync } from 'node:fs';
import { Box3, Scene, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { battlefieldModels, buildBatches } from '../../apps/client/src/battlefield-models';
import { ModelPool, decode, designs, type Design } from '../../apps/client/src/yard/models';
import { FrameSamples, readScale } from '../../apps/client/src/frame-samples';

function load(d: Design) {
  return decode(d, Uint8Array.from(readFileSync('apps/client/public' + d.path)).buffer);
}
it.each(designs)('batches $name without losing geometry, materials or centering', async (design) => {
  const pool = new ModelPool(load);
  const lease = await pool.acquire(design, false);
  const batches = buildBatches(lease, 256);
  expect(batches).toHaveLength(lease.model.materials);
  expect(batches.reduce((n, b) => n + b.geometry.index!.count / 3, 0)).toBe(lease.model.triangles);
  const box = new Box3();
  for (const b of batches) {
    expect(b.instanceMatrix).toBe(batches[0]!.instanceMatrix);
    b.geometry.computeBoundingBox();
    box.union(b.geometry.boundingBox!);
    b.geometry.dispose();
    b.dispose();
  }
  expect(box.getCenter(new Vector3()).length()).toBeLessThan(1e-5);
  expect(box.getSize(new Vector3()).x).toBeCloseTo(design.length, 5);
  lease.dispose();
  pool.dispose();
});
it('loads a projected unit once, clears retired instances and releases batches', async () => {
  const scene = new Scene(),
    loader = vi.fn(load);
  const fleet = battlefieldModels(scene, 256, new ModelPool(loader));
  expect(fleet.lookup('unregistered')).toBeUndefined();
  fleet.lookup('trade_escort');
  fleet.lookup('trade_escort');
  await vi.waitFor(() => expect(fleet.revision).toBe(1));
  expect(loader).toHaveBeenCalledTimes(1);
  const { batches } = fleet.lookup('trade_escort')!;
  const disposed = vi.spyOn(batches[0]!.geometry, 'dispose');
  fleet.begin();
  batches[0]!.count = 4;
  fleet.finish();
  expect(batches.every((b) => b.visible && b.count === 4)).toBe(true);
  fleet.begin();
  fleet.finish();
  expect(batches.every((b) => !b.visible && b.count === 0)).toBe(true);
  fleet.dispose();
  expect(scene.children).toHaveLength(0);
  expect(disposed).toHaveBeenCalledOnce();
});
it('uses the slowest percent of the rolling frame window and resets samples', () => {
  const frames = new FrameSamples();
  frames.record(0);
  for (let i = 1; i < 100; i++) frames.record(i * 10);
  const stats = frames.record(1100)!;
  expect(stats.low).toBeCloseTo(1000 / 110);
  expect(stats.average).toBeCloseTo(100000 / 1100);
  for (let i = 1; i <= 300; i++) frames.record(1100 + i * 10);
  expect(frames.record(4700)!.low).toBeCloseTo(3000 / 620);
  frames.reset();
  expect(frames.record(6000)).toBeUndefined();
  expect(frames.record(6020)?.low).toBe(50);
  expect(['0', '4', 'NaN', null, '1.75'].map(readScale)).toEqual([1, 1, 1, 1, 1.75]);
});

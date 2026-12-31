import { DynamicDrawUsage, InstancedMesh, type BufferGeometry, type Material, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { designs, meshes, ModelPool, type Lease } from './yard/models';

const registry = new Map(designs.map((d) => [d.id, d]));
export const referenceLength = 26;

// Bake authored transforms once. Keep every triangle and the original PBR materials.
export function buildBatches(lease: Lease, limit: number) {
  const groups = new Map<Material, BufferGeometry[]>();
  const batches: InstancedMesh[] = [];
  lease.root.updateMatrixWorld(true);
  try {
    for (const m of meshes(lease.root)) {
      const group = groups.get(m.material) ?? [];
      group.push(m.geometry.clone().applyMatrix4(m.matrixWorld));
      groups.set(m.material, group);
    }
    for (const [material, parts] of groups) {
      const geometry = mergeGeometries(parts);
      if (!geometry) throw Error('Incompatible primitives');
      const batch = new InstancedMesh(geometry, material, limit);
      // All material subsets of a hull use the same transforms.
      if (batches.length) batch.instanceMatrix = batches[0]!.instanceMatrix;
      batch.instanceMatrix.setUsage(DynamicDrawUsage);
      batch.count = 0;
      batch.frustumCulled = false; // culled per ship before submission
      batches.push(batch);
    }
    return batches;
  } catch (error) {
    release(batches);
    throw error;
  } finally {
    for (const parts of groups.values()) for (const part of parts) part.dispose();
  }
}
function release(batches: InstancedMesh[]) {
  for (const batch of batches) {
    batch.removeFromParent();
    batch.dispose();
    batch.geometry.dispose();
  }
}
export function battlefieldModels(scene: Scene, limit: number, pool = new ModelPool()) {
  const failures = new Set<string>();
  const requested = new Set<string>();
  const loaded = new Map<string, { lease: Lease; batches: InstancedMesh[]; radius: number }>();
  let disposed = false,
    revision = 0;
  return {
    get revision() {
      return revision;
    },
    failed(id: string) {
      return failures.has(id) || !registry.has(id);
    },
    lookup(id: string) {
      const design = registry.get(id);
      if (!design || disposed) return;
      if (!requested.has(id)) {
        requested.add(id);
        void pool
          .acquire(design, false)
          .then((lease) => {
            if (disposed) {
              lease.dispose();
              return;
            }
            try {
              const batches = buildBatches(lease, limit);
              scene.add(...batches);
              loaded.set(id, { lease, batches, radius: lease.model.size.length() / 2 });
              revision++;
            } catch (error) {
              lease.dispose();
              throw error;
            }
          })
          .catch((error) => {
            if (!disposed) {
              failures.add(id);
              revision++;
              console.warn('Using tactical fallback for ' + id, error);
            }
          });
      }
      return loaded.get(id);
    },
    begin() {
      for (const { batches } of loaded.values()) batches[0]!.count = 0;
    },
    finish() {
      for (const { batches } of loaded.values()) {
        const first = batches[0]!;
        for (const batch of batches) {
          batch.count = first.count;
          batch.visible = first.count > 0;
        }
        if (first.count) {
          first.instanceMatrix.clearUpdateRanges();
          first.instanceMatrix.addUpdateRange(0, first.count * 16);
          first.instanceMatrix.needsUpdate = true;
        }
      }
    },
    dispose() {
      disposed = true;
      for (const { lease, batches } of loaded.values()) {
        release(batches);
        lease.dispose();
      }
      loaded.clear();
      pool.dispose();
    },
  };
}

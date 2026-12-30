import { z } from 'zod';
import { Box3, Group, Mesh, MeshStandardMaterial, Texture, Vector3, MathUtils } from 'three';
import type { Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import records from './ships.json';

const names = z.array(z.string().min(1));
const path = z.string().regex(/^\/models\/[a-z-]+\/[A-Za-z0-9_-]+\.glb$/);
export const manifest = z
  .array(
    z
      .object({
        id: z.string().min(1),
        name: z.string().min(1),
        faction: z.string().min(1),
        path,
        version: z.string().min(1),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        length: z.number().positive(),
        forwardYaw: z.number(),
        upRoll: z.number(),
        offset: z.tuple([z.number(), z.number(), z.number()]),
        scale: z.number().positive(),
        hull: z.string().min(1),
        engines: names,
        weapons: names,
        cargo: names,
        detachable: names,
        emissive: names,
        lod: z.array(path),
        anchors: z.object({
          engineMaterial: z.string(),
          muzzleMaterial: z.string(),
          impacts: names,
          sensors: names,
          // Inferred face centers in file space, before correction.
          tips: z
            .array(z.object({ part: z.string(), at: z.tuple([z.number(), z.number(), z.number()]) }))
            .optional(),
        }),
      })
      .strict(),
  )
  .min(1)
  .refine((items) => new Set(items.map((i) => i.id)).size === items.length, 'Duplicate model ID');
export const designs = manifest.parse(records);
export type Design = (typeof designs)[number];
export type PartMesh = Mesh<import('three').BufferGeometry, MeshStandardMaterial>;
export function meshes(root: Object3D) {
  const list: PartMesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh) list.push(o as PartMesh);
  });
  return list;
}
export function components(root: Object3D) {
  const parts = new Map<string, Object3D>();
  root.traverse((o) => {
    if (o.userData.name) parts.set(o.userData.name, o);
  });
  return parts;
}
function release(root: Object3D) {
  const all = meshes(root);
  for (const geometry of new Set(all.map((m) => m.geometry))) geometry.dispose();
  const textures = new Set<Texture>();
  for (const material of new Set(all.map((m) => m.material))) {
    for (const v of Object.values(material)) if (v instanceof Texture) textures.add(v);
    material.dispose();
  }
  textures.forEach((t) => t.dispose());
}
const bounds = (root: Object3D) => new Box3().setFromObject(root, true);
export function normalize(scene: Group, d: Design) {
  const raw = bounds(scene).getSize(new Vector3());
  const pivot = new Group();
  pivot.add(scene);
  pivot.rotation.set(0, MathUtils.degToRad(d.forwardYaw), MathUtils.degToRad(d.upRoll), 'YZX');
  const box = bounds(pivot);
  const span = box.getSize(new Vector3()).x;
  if (!Number.isFinite(span) || span <= 0) throw Error('Invalid hull bounds');
  const scale = (d.length * d.scale) / span;
  pivot.scale.setScalar(scale);
  pivot.position
    .copy(box.getCenter(new Vector3()))
    .multiplyScalar(-scale)
    .add(new Vector3(...d.offset));
  const root = new Group();
  root.add(pivot);
  const size = bounds(root).getSize(new Vector3());
  if (!size.toArray().every((v) => Number.isFinite(v) && v > 0)) throw Error('Invalid model dimensions');
  const parts = components(root);
  const all = meshes(root);
  const materials = new Set(all.map((m) => m.material));
  for (const name of [
    d.hull,
    ...d.engines,
    ...d.weapons,
    ...d.cargo,
    ...d.detachable,
    ...d.anchors.impacts,
    ...d.anchors.sensors,
  ]) {
    if (!parts.has(name)) throw Error('Missing component ' + name);
  }
  for (const name of d.emissive)
    if (!all.some((m) => m.material.name === name)) throw Error('Missing material ' + name);
  function socket(name: string, material: string, forward: boolean) {
    const surface = meshes(parts.get(name)!).find((m) => m.material.name === material);
    if (!surface) throw Error('Missing attachment surface ' + name);
    const b = bounds(surface);
    // Ion primitives can include unrelated lights. Isolate the end face.
    const face = new Box3(),
      point = new Vector3();
    const vertices = surface.geometry.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      point.fromBufferAttribute(vertices, i).applyMatrix4(surface.matrixWorld);
      if (Math.abs(point.x - (forward ? b.max.x : b.min.x)) < 1e-5) face.expandByPoint(point);
    }
    return { name, position: face.getCenter(new Vector3()), radius: face.getSize(new Vector3()).y / 2 };
  }
  const center = bounds(parts.get(d.hull)!).getCenter(new Vector3());
  const tips = d.anchors.tips?.map(({ part: name, at }) => {
    if (!d.weapons.includes(name)) throw Error('Unknown weapon ' + name);
    const position = new Vector3(...at).applyMatrix4(pivot.matrixWorld);
    const surface = meshes(parts.get(name)!).find((m) => m.material.name === d.anchors.muzzleMaterial);
    if (!surface || !bounds(surface).expandByScalar(0.001).containsPoint(position))
      throw Error('Invalid muzzle ' + name);
    return { name, position, radius: 0.02 };
  });
  return {
    center,
    root,
    raw,
    size,
    d,
    engines: d.engines.map((n) => socket(n, d.anchors.engineMaterial, false)),
    weapons: tips ?? d.weapons.map((n) => socket(n, d.anchors.muzzleMaterial, true)),
    parts: [...parts.keys()],
    materials: materials.size,
    meshCount: all.length,
    vertices: all.reduce((v, m) => v + m.geometry.attributes.position!.count, 0),
    triangles: all.reduce((v, m) => v + (m.geometry.index?.count ?? m.geometry.attributes.position!.count) / 3, 0),
  };
}
export async function decode(d: Design, bytes: ArrayBuffer) {
  if (new DataView(bytes).getUint32(0, true) !== 0x46546c67) throw Error('Invalid GLB header');
  const start = performance.now();
  const { scene } = await new GLTFLoader().parseAsync(bytes, '');
  try {
    return { ...normalize(scene, d), bytes: bytes.byteLength, parseMs: performance.now() - start };
  } catch (error) {
    release(scene);
    throw error;
  }
}
async function download(d: Design) {
  const response = await fetch(d.path);
  if (!response.ok) throw Error(d.path + ' HTTP ' + response.status);
  const bytes = await response.arrayBuffer();
  if (crypto.subtle) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    if (Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') !== d.sha256)
      throw Error('Checksum mismatch ' + d.name);
  }
  return decode(d, bytes);
}
export type Model = Awaited<ReturnType<typeof decode>>;

// A lease pins the source until all of its instances have been released.
export class ModelPool {
  private sources = new Map<string, Promise<Model>>();
  private refs = new Map<Model, number>();
  private closed = false;
  private released = new WeakSet<Model>();
  private retire(model: Model) {
    if (this.released.has(model)) return;
    this.released.add(model);
    this.refs.delete(model);
    release(model.root);
  }
  constructor(private load = download) {}
  async acquire(d: Design, editable = true) {
    if (this.closed) throw Error('Pool closed');
    const key = d.id + '/' + d.path + '@' + d.version;
    let pending = this.sources.get(key);
    if (!pending) {
      pending = this.load(d).catch((e) => {
        this.sources.delete(key);
        throw e;
      });
      this.sources.set(key, pending);
    }
    const model = await pending;
    if (this.closed) throw Error('Pool closed');
    this.refs.set(model, (this.refs.get(model) ?? 0) + 1);
    const root = model.root.clone();
    const copies = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    if (editable)
      for (const m of meshes(root)) {
        if (!copies.has(m.material)) copies.set(m.material, m.material.clone());
        m.material = copies.get(m.material)!;
      }
    let done = false;
    return {
      model,
      root,
      parts: components(root),
      dispose: () => {
        if (done) return;
        done = true;
        root.removeFromParent();
        copies.forEach((m) => m.dispose());
        const remaining = this.refs.get(model)! - 1;
        this.refs.set(model, remaining);
        if (this.closed && !remaining) this.retire(model);
      },
    };
  }
  dispose() {
    if (this.closed) return;
    this.closed = true;
    for (const pending of this.sources.values())
      void pending.then(
        (m) => {
          if (!this.refs.get(m)) this.retire(m);
        },
        () => {},
      );
    this.sources.clear();
  }
}
export type Lease = Awaited<ReturnType<ModelPool['acquire']>>;

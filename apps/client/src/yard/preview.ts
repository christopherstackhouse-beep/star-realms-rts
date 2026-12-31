import * as T from 'three';
import { profile, retrievalDuration } from '../effect-profiles';
import { isPlayableShip, loadCatalog } from '@star-realms/simulation';
import { components, designs, meshes, type Lease, type Model } from './models';

export const ships = loadCatalog().data!.units.filter(isPlayableShip);
for (const d of designs) {
  if (!ships.some((u) => u.id === d.id && u.name === d.name && u.faction === d.faction))
    throw Error('Unknown ship design ' + d.id);
}
export const initial = {
  grid: false,
  boxes: false,
  markers: false,
  boundaries: false,
  wire: false,
  silhouette: false,
  fit: false,
  orthographic: false,
  rotate: false,
  speed: 1,
  transition: true,
  light: 'Studio',
  background: 'Nebula',
  exposure: 0.77,
  ambient: 1,
  directional: 1,
  azimuth: 35,
  engine: 'Idle',
  emission: 1,
  glow: 1,
  length: 1,
  variation: true,
  quality: 'High',
  still: false,
  paused: false,
  rate: 1,
  repeat: false,
  shot: 0,
  state: 'Operational',
  revision: 0,
  highlight: '',
  hidden: [] as string[],
};
export type Settings = typeof initial;
export function defaults() {
  const o = { ...initial };
  try {
    o.still =
      (localStorage.getItem('frontier.still') ??
        String(matchMedia('(prefers-reduced-motion: reduce)').matches)) === 'true';
    o.quality =
      localStorage.getItem('frontier.reduced') === 'true'
        ? 'Low'
        : ({ low: 'Low', medium: 'Medium' }[localStorage.getItem('frontier.quality') ?? ''] ?? 'High');
  } catch {
    o.still = true;
  }
  return o;
}
export class Resources {
  private owned = new Set<{ dispose(): void }>();
  keep<A extends { dispose(): void }>(a: A) {
    this.owned.add(a);
    return a;
  }
  dispose() {
    this.owned.forEach((a) => a.dispose());
    this.owned.clear();
  }
}
const heat = new T.Color(0.32, 0.042, 0.008);
const X = new T.Vector3(1, 0, 0);
const clamp = (v: number) => T.MathUtils.clamp(v, 0, 1);
export function thrust(o: Settings, time: number) {
  const power = { Idle: 0.28, Cruise: 0.65, Maximum: 1 }[o.engine] ?? 0;
  return power * (o.variation && !o.still && o.quality !== 'Low' ? 1 + 0.045 * Math.sin(19 * time) : 1);
}
// Rear-facing tapered additive cones. +Y of the cone points down the exhaust axis.
export function plume(r: Resources) {
  const geo = r.keep(new T.ConeGeometry(1, 1, 16, 1, true).translate(0, 0.5, 0).rotateZ(Math.PI / 2));
  const colors = [];
  for (let i = 0; i < geo.attributes.position!.count; i++) {
    const f = 1 + geo.attributes.position!.getX(i);
    colors.push(0.42 * f, 0.84 * f, f);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const mat = r.keep(
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  return { geo, mat };
}
export function preview(lease: Lease, r: Resources) {
  const { model, root, parts } = lease;
  const unit = ships.find((u) => u.id === model.d.id)!;
  const fx = profile(unit);
  const markers = new T.Group();
  const boundaries = new T.Group();
  const bounds = r.keep(new T.Box3Helper(new T.Box3().setFromObject(root), 0x5ddfc4));
  const hud = new T.Group();
  root.add(hud);
  hud.add(markers, boundaries, bounds);
  const arrow = new T.ArrowHelper(X, new T.Vector3(), model.size.x * 0.72, 0xffcb78, 0.065, 0.04);
  markers.add(arrow);
  // ArrowHelper shares its geometry globally.
  r.keep(arrow.line.material as T.Material);
  r.keep(arrow.cone.material as T.Material);
  function dot(parent: T.Group, color: string, radius: number, at: T.Vector3, overlay = false) {
    const mat = r.keep(
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        depthTest: !overlay,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const ball = new T.Mesh(r.keep(new T.SphereGeometry(radius, 12, 8)), mat);
    ball.position.copy(at);
    ball.renderOrder = overlay ? 8 : 2;
    parent.add(ball);
    return ball;
  }
  dot(markers, '#bc86ff', 0.03, model.center, true);
  dot(markers, 'white', 0.021, new T.Vector3(), true);
  const partsData = [...parts].map(([name, part], i) => {
    const box = new T.Box3().setFromObject(part, true);
    boundaries.add(r.keep(new T.Box3Helper(box, new T.Color().setHSL(i / parts.size, 0.7, 0.65))));
    const delta = box.getCenter(new T.Vector3());
    delta.y += (i % 2 ? 1 : -1) * 0.14;
    delta.normalize().multiplyScalar((0.25 + i * 0.024) * model.size.x);
    const origin = part.position.clone();
    const displacement = part.parent!.worldToLocal(part.getWorldPosition(new T.Vector3()).add(delta)).sub(origin);
    const rot = part.rotation.clone();
    const surfaces = meshes(part).map((m) => {
      const mat = r.keep(m.material.clone());
      const original = m.material;
      m.material = mat;
      const overlay = new T.Mesh(
        m.geometry,
        r.keep(new T.MeshBasicMaterial({ color: 0x59e7ff, wireframe: true, transparent: true, opacity: 0.38 })),
      );
      overlay.visible = false;
      m.add(overlay);
      return { original, mat, overlay };
    });
    return { name, part, origin, rot, displacement, surfaces };
  });
  const { geo, mat } = plume(r);
  const engines = model.engines.map((s) => {
    dot(markers, '#37daff', 0.024, s.position, true);
    const exhaust = new T.Mesh(geo, mat);
    exhaust.position.copy(s.position);
    hud.add(exhaust);
    return { s, exhaust, halo: dot(hud, '#8be1ff', s.radius * 1.08, s.position) };
  });
  const guns = model.weapons.map((s) => {
    dot(markers, '#ff9562', 0.024, s.position, true);
    const end = s.position.clone();
    end.x = model.size.x * 0.8;
    const beam = new T.Mesh(
      r.keep(new T.CylinderGeometry(0.005, 0.005, end.x - s.position.x, 8).rotateZ(Math.PI / 2)),
      r.keep(new T.MeshBasicMaterial({ color: 0xffe3aa, transparent: true })),
    );
    beam.position.lerpVectors(s.position, end, 0.5);
    const target = new T.Mesh(
      r.keep(new T.TorusGeometry(0.037, 0.003, 6, 24)),
      r.keep(new T.MeshBasicMaterial({ color: 0xff9054 })),
    );
    target.position.copy(end);
    target.rotateY(Math.PI / 2);
    hud.add(beam, target);
    return { s, beam, target, flash: dot(hud, '#ffcb77', 0.042, s.position) };
  });
  const ring = new T.Mesh(
    r.keep(new T.RingGeometry(0.95, 1, 64, 1, 0, Math.PI * 2)),
    r.keep(new T.MeshBasicMaterial({ side: T.DoubleSide, transparent: true, color: 0xffbc6b, depthWrite: false })),
  );
  ring.rotateX(-Math.PI / 2);
  hud.add(ring);
  const flash = dot(hud, fx.hot, 0.23, new T.Vector3());
  const sparks = Array.from({ length: 24 }, (_, i) => ({
    ball: dot(hud, fx.edge, 0.007 + (i % 4) * 0.002, new T.Vector3()),
    dir: new T.Vector3(Math.cos(i * 2.4), Math.sin(i * 15) * 0.6, Math.sin(i * 2.4)).multiplyScalar(
      0.4 + (i % 7) * 0.09,
    ),
  }));
  function update(o: Settings, time: number, age: number, shotAge: number) {
    boundaries.visible = o.boundaries;
    bounds.visible = o.boxes;
    markers.visible = o.markers;
    const scan = o.state === 'Retrieval';
    const stand = o.state === 'Last Stand' && unit.last_stand_damage > 0;
    const loss = o.state === 'Disablement' || stand;
    const wreck = o.state === 'Wreckage' || scan;
    const t = scan ? clamp(age / retrievalDuration(unit)) : loss ? clamp(age / fx.seconds) : 0;
    const damage = wreck ? 1 : loss ? t : ({ Light: 0.2, Moderate: 0.48, Critical: 0.8 }[o.state] ?? 0);
    const broken = wreck ? 1 : loss ? clamp(age / 1.4) : 0;
    const power = thrust(o, time) * (1 - damage);
    mat.opacity = clamp(power * o.glow * 0.84);
    for (const { s, exhaust, halo } of engines) {
      halo.visible = exhaust.visible = power > 0 && !o.silhouette && !o.hidden.includes(s.name);
      halo.material.opacity = clamp(power * o.glow);
      exhaust.scale.set(power * o.length * s.radius * 6, s.radius, s.radius);
    }
    for (const { s, beam, flash, target } of guns) {
      const pulse = o.repeat ? shotAge % 0.85 : shotAge;
      target.visible = (o.repeat || shotAge < 1) && !wreck && !loss && !o.hidden.includes(s.name);
      flash.visible = beam.visible = target.visible && pulse < 0.23;
      flash.material.opacity = beam.material.opacity = clamp(1 - pulse / 0.23) * (o.still ? 0.4 : 1);
    }
    flash.visible = loss && t < 1 && !o.still;
    flash.scale.setScalar(0.25 + t * 1.8);
    flash.material.opacity = (1 - t) ** 2;
    ring.visible = (scan || stand) && t < 1;
    ring.scale.setScalar(scan ? 1 - t : 0.2 + t);
    ring.material.color.set(scan ? 0x8befff : 0xffaa45);
    ring.material.opacity = 0.85 * (1 - t);
    sparks.forEach(({ ball, dir }, i) => {
      ball.visible =
        (scan || loss) && !o.still && t < 1 && i < (o.quality === 'Low' ? 6 : o.quality === 'Medium' ? 14 : 24);
      ball.position.copy(dir).multiplyScalar(scan ? 1 - t : t);
      ball.material.color.set(scan ? '#89eaff' : fx.edge);
      ball.material.opacity = 1 - t;
    });
    for (const { name, part, origin, displacement, rot, surfaces } of partsData) {
      const drift = model.d.detachable.includes(name) ? broken * (o.still ? 0.23 : 1) : 0;
      part.visible = !o.hidden.includes(name) && (!scan || t < 1);
      part.position.copy(origin).addScaledVector(displacement, drift);
      part.rotation.copy(rot);
      part.rotation.z += drift * 0.74;
      part.rotation.x += drift * 0.51;
      for (const { mat, original, overlay } of surfaces) {
        overlay.visible = o.wire && !scan;
        mat.color.copy(original.color).multiplyScalar(1 - 0.75 * damage);
        mat.emissive.copy(original.emissive);
        mat.emissiveIntensity = original.emissiveIntensity * (1 - damage);
        if (model.d.engines.includes(name)) mat.emissiveIntensity *= o.emission * power * 2;
        if (damage > 0 && !scan) mat.emissive.lerp(heat, damage).multiplyScalar(0.45 + damage);
        if (damage > 0 && !scan) mat.emissiveIntensity += damage * 0.45;
        if (scan || o.highlight === name || o.silhouette) {
          mat.color.set(0x000000);
          mat.emissive.set(o.silhouette ? 0xdbeeff : scan ? 0x50d7fc : 0x18cca6);
          mat.emissiveIntensity = 1;
        }
        mat.transparent = scan || original.transparent;
        mat.opacity = original.opacity * (scan ? 1 - t : 1);
      }
    }
  }
  return update;
}

export function fleet(models: Model[], count: number, r: Resources) {
  const group = new T.Group();
  const cols = Math.ceil(Math.sqrt(count * 1.6));
  const dx = Math.max(...models.map((m) => m.size.x)) * 1.32,
    dz = Math.max(...models.map((m) => m.size.z)) * 1.3;
  const rows = Math.ceil(count / cols);
  const engineBatches: T.InstancedMesh[] = [];
  const ions = new Set<T.MeshStandardMaterial>();
  const { geo, mat } = plume(r);
  models.forEach((model, id) => {
    const positions: T.Matrix4[] = [];
    for (let i = id; i < count; i += models.length)
      positions.push(
        new T.Matrix4().makeTranslation(
          ((i % cols) - (Math.min(cols, count - Math.floor(i / cols) * cols) - 1) / 2) * dx,
          0,
          (Math.floor(i / cols) - (rows - 1) / 2) * dz,
        ),
      );
    if (!positions.length) return;
    const batch = (g: T.BufferGeometry, m: T.Material, base: T.Matrix4) => {
      const instance = r.keep(new T.InstancedMesh(g, m, positions.length));
      positions.forEach((pos, i) => instance.setMatrixAt(i, pos.clone().multiply(base)));
      group.add(instance);
      return instance;
    };
    model.root.updateMatrixWorld(true);
    const parts = components(model.root);
    const drives = new Set(model.d.engines.flatMap((n) => meshes(parts.get(n)!)));
    for (const m of meshes(model.root)) {
      const ion = drives.has(m) && m.material.name === model.d.anchors.engineMaterial;
      const material = ion ? r.keep(m.material.clone()) : m.material;
      if (ion) ions.add(material);
      batch(m.geometry, material, m.matrixWorld);
    }
    for (const s of model.engines)
      engineBatches.push(
        batch(geo, mat, new T.Matrix4().makeScale(s.radius * 5, s.radius, s.radius).setPosition(s.position)),
      );
  });
  return {
    group,
    update: (o: Settings, time: number) => {
      mat.opacity = thrust(o, time) * 0.82;
      ions.forEach((m) => (m.emissiveIntensity = mat.opacity * 2));
      engineBatches.forEach((b) => (b.visible = mat.opacity > 0));
    },
  };
}

import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ZOOM_LEVELS } from '../camera';
import { arrange, members, type Selection } from './layout';
import { designs, ModelPool, type Lease, type Model } from './models';
import { fleet, preview, Resources, type Settings } from './preview';

export const views: Record<string, [number, number, number]> = {
  'Three-quarter': [0.84, 0.64, 1],
  Front: [1, 0, 0],
  Rear: [-1, 0, 0],
  Top: [0, 1, 0.0001],
  Bottom: [0, -1, 0.0001],
  Port: [0, 0, -1],
  Starboard: [0, 0, 1],
  Battlefield: [0.15, 1, 0.54],
};
const zoom = new Map<string, number>();
for (const [name, distance] of Object.entries(ZOOM_LEVELS)) {
  const label = name[0]!.toUpperCase() + name.slice(1) + ' zoom';
  views[label] = [0, Math.sin(1.07), Math.cos(1.07)];
  zoom.set(label, distance / ZOOM_LEVELS.cinematic);
}
export const lights: Record<string, [number, number, number, number]> = {
  Studio: [0.88, 2.2, 2.85, 0.85],
  Battlefield: [1.65, 2.5, 0.45, 0.35],
  'Deep space': [0.18, 3.3, 4.4, 0.24],
  Inspection: [2.5, 1.2, 1.4, 1.45],
};
export interface Report {
  fps: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
}
export function createScene(
  canvas: HTMLCanvasElement,
  get: () => Settings,
  ready: (models: Model[]) => void,
  fail: (reason: string) => void,
  report: (info: Report) => void,
) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: get().quality !== 'Low', alpha: true });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene();
  const generator = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = generator.fromScene(room, 0.04, 0.1, 100, { size: 64 });
  scene.environment = env.texture;
  room.dispose();
  generator.dispose();
  const key = new T.DirectionalLight(0xfff0db);
  const rim = new T.DirectionalLight(0x82caff);
  const fill = new T.HemisphereLight(0xdceaff, 0xa3b4db);
  const grid = new T.GridHelper(40, 200, 0x5ca9c0, 0x588199);
  grid.material.transparent = true;
  grid.material.opacity = 0.26;
  grid.position.y = -0.53;
  scene.add(key, rim, fill, grid);
  const pool = new ModelPool();
  const perspective = new T.PerspectiveCamera(34, 1, 0.005, 450);
  const ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0.005, 450);
  let camera: T.PerspectiveCamera | T.OrthographicCamera = perspective;
  const controls = new OrbitControls<T.PerspectiveCamera | T.OrthographicCamera>(camera, canvas);
  controls.mouseButtons.MIDDLE = T.MOUSE.PAN;
  controls.zoomToCursor = false;
  controls.minZoom = 0.25;
  controls.maxZoom = 14;
  let resources = new Resources();
  let leases: Lease[] = [];
  let updates: ReturnType<typeof preview>[] = [];
  let batch: ReturnType<typeof fleet> | undefined;
  let selection: Selection = { group: 'neutral', id: 'scout', count: 1, mode: 'Inspect' };
  let span = 1,
    aspect = 1,
    factor = 1,
    vertical = 1;
  let cells: ReturnType<typeof arrange>['cells'] = [];
  let version = 0,
    disposed = false,
    lost = false;
  let direction = new T.Vector3(...views['Three-quarter']!).normalize();
  let destination: T.Vector3 | null = null;
  const cancel = () => {
    destination = null;
  };
  controls.addEventListener('start', cancel);
  function fit(immediate = true) {
    const multi = selection.mode === 'Compare';
    if (multi && leases.length) {
      const layout = arrange(
        leases.map((l) => l.model.size.length() * l.root.scale.x),
        canvas.clientWidth || 1,
        canvas.clientHeight || 1,
      );
      cells = layout.cells;
      span = layout.vertical;
    }
    if (batch) {
      const size = new T.Box3().setFromObject(batch.group).getSize(new T.Vector3());
      span = Math.max(size.z, size.x / aspect);
    }
    vertical = (multi ? span : (batch ? span : Math.max(span, span / aspect)) * 1.19) * factor;
    const dist = (vertical * 0.5) / Math.tan(T.MathUtils.degToRad(17));
    perspective.far = ortho.far = Math.max(450, dist * 6);
    ortho.left = (-vertical * aspect) / 2;
    ortho.right = -ortho.left;
    ortho.top = vertical / 2;
    ortho.bottom = -ortho.top;
    ortho.zoom = 1;
    ortho.updateProjectionMatrix();
    perspective.aspect = aspect;
    perspective.updateProjectionMatrix();
    controls.minDistance = span * 0.11;
    controls.maxDistance = dist * 5;
    controls.target.set(0, 0, 0);
    destination = direction.clone().multiplyScalar(dist);
    if (immediate || get().still || !get().transition) {
      camera.position.copy(destination);
      destination = null;
    }
    controls.update();
  }
  function preset(name: string, immediate = false) {
    factor = zoom.get(name) ?? 1;
    direction = new T.Vector3(...views[name]!).normalize();
    fit(immediate);
  }
  const reset = () => preset(selection.mode === 'Stress' ? 'Top' : 'Three-quarter');
  canvas.addEventListener('dblclick', reset);
  const resize = () => {
    const w = canvas.clientWidth || 1,
      h = canvas.clientHeight || 1;
    aspect = w / h;
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, get().quality === 'Low' ? 1 : get().quality === 'Medium' ? 1.3 : 2),
    );
    renderer.setSize(w, h, false);
    if (camera.position.length()) direction = camera.position.clone().normalize();
    fit();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const clear = () => {
    resources.dispose();
    resources = new Resources();
    if (batch) scene.remove(batch.group);
    batch = undefined;
    leases.forEach((l) => l.dispose());
    leases = [];
    updates = [];
  };
  let time = 0,
    started = 0,
    fired = -100,
    revision = -1,
    shot = 0;
  let previous = get();
  function measure() {
    if (!batch) {
      const multi = selection.mode === 'Compare';
      if (!multi && leases.length) span = leases[0]!.model.size.length();
      for (const l of leases) l.root.scale.setScalar(multi && get().fit ? 1 / l.model.size.x : 1);
    }
    fit();
  }
  async function select(next: Selection) {
    const start = performance.now();
    const token = ++version;
    const stress = next.mode === 'Stress';
    const modeChange = selection.mode !== next.mode;
    selection = next;
    if (modeChange) factor = 1;
    if (modeChange) direction = new T.Vector3(...views[stress ? 'Top' : 'Three-quarter']!).normalize();
    else if (camera.position.length()) direction = camera.position.clone().sub(controls.target).normalize();
    clear();
    const items =
      next.mode === 'Compare' || next.id === 'mixed'
        ? members(next.group)
        : designs.filter((d) => d.id === next.id);
    const results = await Promise.allSettled(items.map((d) => pool.acquire(d, false)));
    const loaded = results.flatMap((v) => (v.status === 'fulfilled' ? [v.value] : []));
    const error = results.find((v) => v.status === 'rejected');
    if (error || token !== version || !loaded.length || lost) {
      loaded.forEach((l) => l.dispose());
      if (token === version && !lost) fail(String(error?.reason ?? 'No approved model'));
      return;
    }
    leases = loaded;
    try {
      const models = leases.map((l) => l.model);
      if (stress) {
        batch = fleet(models, next.count, resources);
        scene.add(batch.group);
      } else
        for (const l of leases) {
          updates.push(preview(l, resources));
          scene.add(l.root);
        }
      measure();
      started = time;
      shot = get().shot;
      fired = -100;
      const materials = new Set<T.Material>();
      scene.traverse((obj) => {
        if (obj instanceof T.Mesh) materials.add(obj.material);
      });
      canvas.dataset.materials = String(materials.size);
      canvas.dataset.loadMs = (performance.now() - start).toFixed(1);
      ready(models);
    } catch (e) {
      clear();
      fail(String(e));
    }
  }
  let frame = 0,
    last = performance.now(),
    frames = 0,
    stamp = last;
  const axis = new T.Vector3();
  const draw = (now: number) => {
    if (disposed || lost) return;
    const o = get();
    const delta = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (!o.paused) time += delta * o.rate;
    if (o.revision !== revision) {
      started = time;
      revision = o.revision;
      fired = -100;
    }
    if (o.shot !== shot) {
      shot = o.shot;
      fired = time;
    }
    if (o.orthographic !== (camera === ortho)) {
      direction = camera.position.clone().sub(controls.target).normalize();
      camera = o.orthographic ? ortho : perspective;
      controls.object = camera;
      fit();
    }
    if (o.fit !== previous.fit) measure();
    if (o.quality !== previous.quality) resize();
    previous = o;
    if (destination) {
      // Spherical path avoids passing through the hull on opposite presets.
      const from = camera.position.clone().normalize();
      const target = destination.clone().normalize();
      const turn = new T.Quaternion().setFromUnitVectors(from, target);
      const f = 1 - Math.exp(-delta * 9);
      from.applyQuaternion(new T.Quaternion().slerp(turn, f));
      camera.position.copy(
        from.multiplyScalar(T.MathUtils.lerp(camera.position.length(), destination.length(), f)),
      );
      if (camera.position.distanceTo(destination) < span * 0.002) {
        camera.position.copy(destination);
        destination = null;
      }
    }
    controls.autoRotate = o.rotate && !o.paused && !o.still && !destination;
    controls.autoRotateSpeed = o.speed * 2;
    controls.update(delta);
    const [a, k, b, e] = lights[o.light]!;
    const angle = (o.azimuth * Math.PI) / 180;
    key.position.set(Math.cos(angle), 0.9, Math.sin(angle));
    rim.position.set(-Math.cos(angle), 0.35, -Math.sin(angle));
    key.intensity = k * o.directional;
    rim.intensity = b * o.directional;
    fill.intensity = a * o.ambient;
    scene.environmentIntensity = e * o.ambient;
    renderer.toneMappingExposure = o.exposure;
    grid.visible = o.grid;
    if (selection.mode === 'Compare') {
      camera.updateMatrixWorld();
      const labels = canvas.parentElement!.querySelectorAll<HTMLElement>('.yard-names strong');
      leases.forEach((l, i) => {
        const cell = cells[i]!;
        l.root.position.set(cell.x, cell.y, 0).applyQuaternion(camera.quaternion);
        const label = labels[i];
        if (label) {
          axis
            .set(cell.x, cell.y - cell.bottom, 0)
            .applyQuaternion(camera.quaternion)
            .project(camera);
          label.style.left = (axis.x + 1) * 50 + '%';
          label.style.top = (1 - axis.y) * 50 + '%';
          label.style.width = cell.width + 'px';
        }
      });
    }
    updates.forEach((update) => update(o, time, time - started, time - fired));
    batch?.update(o, time);
    renderer.render(scene, camera);
    frames++;
    if (now - stamp >= 500) {
      const { render, memory } = renderer.info;
      report({
        fps: Math.round((frames * 1000) / (now - stamp)),
        calls: render.calls,
        triangles: render.triangles,
        ...memory,
      });
      frames = 0;
      stamp = now;
    }
    canvas.dataset.view =
      camera.position
        .toArray()
        .map((x) => x.toFixed(3))
        .join(',') +
      ',' +
      camera.zoom.toFixed(2);
    canvas.dataset.frame = String(renderer.info.render.frame);
    canvas.dataset.render = [
      renderer.info.render.calls,
      renderer.info.render.triangles,
      renderer.info.memory.geometries,
      renderer.info.memory.textures,
    ].join(',');
    canvas.dataset.preview = o.state;
    canvas.dataset.engines = o.engine;
    frame = requestAnimationFrame(draw);
  };
  const contextLost = (event: Event) => {
    event.preventDefault();
    lost = true;
    cancelAnimationFrame(frame);
    fail('WebGL context lost. Reload to restore the viewport.');
  };
  canvas.addEventListener('webglcontextlost', contextLost);
  resize();
  frame = requestAnimationFrame(draw);
  return {
    select,
    preset,
    reset,
    dispose() {
      disposed = true;
      version++;
      cancelAnimationFrame(frame);
      canvas.removeEventListener('dblclick', reset);
      canvas.removeEventListener('webglcontextlost', contextLost);
      observer.disconnect();
      controls.dispose();
      clear();
      pool.dispose();
      grid.dispose();
      env.dispose();
      renderer.dispose();
    },
  };
}

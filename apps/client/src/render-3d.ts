import { battlefieldModels, referenceLength } from './battlefield-models';
import { Frustum, Matrix4, Sphere } from 'three';
import { SHAPES } from './silhouettes';
import {
  AmbientLight, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight,
  DodecahedronGeometry, DoubleSide, DynamicDrawUsage, ExtrudeGeometry, Float32BufferAttribute,
  GridHelper, Group, IcosahedronGeometry, InstancedMesh, LineBasicMaterial, LineLoop,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Points, PointsMaterial, RingGeometry,
  Scene, Shape, ShapeGeometry, SphereGeometry, TorusGeometry, WebGLRenderer,
} from 'three';
import type { Material } from 'three';
import type { Point, ShipProjection } from '@star-realms/protocol';
import type { Battlefield } from '@star-realms/simulation';
import type { BattlefieldCamera } from './camera';

const OWNERS = { a: 0x61ebd4, b: 0xb798fb };
export const MAP_COLORS = { moon: '#70c6e8', mine: '#c49d74', relay: '#afb1ff', station: '#86eac1', stronghold: '#ef9d90', defense_station: '#a8c7ff', salvage_field: '#e0cb83' };
const SHIP_LIMIT = 256;

function outline(unit: ShipProjection['model']) {
  const shape = new Shape();
  for (const [index, [x, y]] of SHAPES[unit].entries()) {
    if (index === 0) shape.moveTo(x!, y!);
    else shape.lineTo(x!, y!);
  }
  shape.closePath();
  return shape;
}

export function createBattlefieldRenderer(canvas: HTMLCanvasElement, field: Battlefield, low: boolean) {
  const scene = new Scene();
  scene.background = new Color(0x070d1b);
  const renderer = new WebGLRenderer({ canvas, antialias: !low, powerPreference: low ? 'low-power' : 'high-performance' });
  const light = new DirectionalLight(0xa8d4ff, 2.5);
  light.position.set(-2500, 3800, -1500);
  const rim = new DirectionalLight(0xfff2d6, 1.45);
  rim.position.set(1500, 1800, 3100);
  scene.add(light, rim, new AmbientLight(0xd7e3fc, 1.75));
  const dummy = new Object3D();

  function at(object: Object3D, point: Point, up = 0) {
    object.position.set(point.x - field.width / 2, up, point.y - field.height / 2);
  }

  function ring(inner: number, outer: number, color: number, opacity: number) {
    const geometry = new RingGeometry(inner, outer, 64);
    geometry.rotateX(-Math.PI / 2);
    return new Mesh(geometry, new MeshBasicMaterial({ color, opacity, transparent: opacity < 1, side: DoubleSide }));
  }

  const borderGeo = new BufferGeometry();
  const x = field.width / 2;
  const z = field.height / 2;
  borderGeo.setAttribute('position', new Float32BufferAttribute([-x, 0, -z, x, 0, -z, x, 0, z, -x, 0, z], 3));
  scene.add(new LineLoop(borderGeo, new LineBasicMaterial({ color: 0x537891 })));

  const grid = new GridHelper(field.width, 24, 0x2d526b, 0x1b334c);
  grid.scale.z = field.height / field.width;
  grid.position.y = -2;
  grid.material.transparent = true;
  grid.material.opacity = 0.43;
  scene.add(grid);

  const stars: number[] = [];
  for (let index = 0; index < (low ? 420 : 1100); index += 1) {
    stars.push(((index * 673) % 11731) - 5865, -60 - ((index * 311) % 3600), ((index * 971) % 10009) - 5004);
  }
  const starGeo = new BufferGeometry();
  starGeo.setAttribute('position', new Float32BufferAttribute(stars, 3));
  scene.add(new Points(starGeo, new PointsMaterial({ color: 0xa3b8d1, size: 7, opacity: 0.79, transparent: true })));

  const globe = new SphereGeometry(1, low ? 18 : 32, low ? 12 : 24);
  for (const home of field.homeworlds) {
    const group = new Group();
    const color = home.id === 'a' ? OWNERS.a : OWNERS.b;
    const planet = new Mesh(globe, new MeshStandardMaterial({
      color: home.id === 'a' ? 0x207a80 : 0x65508a, roughness: 0.82, flatShading: true,
      emissive: home.id === 'a' ? 0x0c2438 : 0x1f153d, emissiveIntensity: 0.45,
    }));
    planet.scale.setScalar(115);
    planet.position.y = 60;
    const orbit = ring(149, 153, color, 0.78);
    const outer = ring(177, 179, color, 0.35);
    const atmosphere = new Mesh(globe, new MeshBasicMaterial({ color, opacity: 0.13, transparent: true, depthWrite: false }));
    atmosphere.scale.setScalar(119);
    atmosphere.position.y = 60;
    group.add(planet, orbit, outer, atmosphere);
    at(group, home);
    scene.add(group);
  }

  const icosahedron = new IcosahedronGeometry(1, 0);
  const torus = new TorusGeometry(1, 0.13, 6, 18);
  const cylinder = new CylinderGeometry(0.62, 1, 1.3, 6);
  for (const site of field.objectives) {
    const group = new Group();
    const color = new Color(MAP_COLORS[site.type]);
    const geometry = site.type === 'moon' ? globe : site.type === 'station' ? torus :
      site.type === 'relay' ? cylinder : icosahedron;
    const feature = new Mesh(geometry, new MeshStandardMaterial({
      color, roughness: 0.77, flatShading: true, emissive: color, emissiveIntensity: 0.16,
    }));
    feature.scale.setScalar(site.type === 'stronghold' ? 70 : site.type === 'moon' ? 49 : 38);
    feature.position.y = site.type === 'moon' ? 30 : 43;
    feature.rotation.set(site.type === 'station' ? Math.PI / 2 : 0.2, 0.42, 0.1);
    group.add(feature, ring(74, 77, color.getHex(), 0.62));
    at(group, site);
    scene.add(group);
  }

  const rocksPerField = low ? 20 : 52;
  if (field.fields.length) {
    const rocks = new InstancedMesh(new DodecahedronGeometry(1), new MeshStandardMaterial({
      color: 0x89746d, flatShading: true, roughness: 0.94,
    }), field.fields.length * rocksPerField);
    for (const [f, zone] of field.fields.entries()) {
      for (let i = 0; i < rocksPerField; i += 1) {
        const r = zone.radius * Math.sqrt((i + 0.7) / rocksPerField);
        const theta = i * 2.39996;
        at(dummy, { x: zone.x + r * Math.cos(theta), y: zone.y + r * Math.sin(theta) }, 8 + (i * 31) % 43);
        dummy.scale.setScalar(5 + (i * 11) % 12);
        dummy.rotation.set(i * 1.45, i * 0.8, i * 1.3);
        dummy.updateMatrix();
        rocks.setMatrixAt(f * rocksPerField + i, dummy.matrix);
      }
      const edge = ring(zone.radius - 2, zone.radius, 0xbda17e, 0.4);
      at(edge, zone);
      scene.add(edge);
    }
    scene.add(rocks);
  }

  const selectionGeo = new RingGeometry(1.7, 1.86, 22);
  selectionGeo.rotateX(-Math.PI / 2);
  const selection = new InstancedMesh(selectionGeo, new MeshBasicMaterial({ color: 0xe1fff0, side: DoubleSide }), SHIP_LIMIT);
  const engineGeo = new CircleGeometry(0.23, 10);
  engineGeo.rotateX(-Math.PI / 2);
  const engines = new InstancedMesh(engineGeo, new MeshBasicMaterial({ color: 0xbceffd, side: DoubleSide }), SHIP_LIMIT);
  const target = ring(24, 28, 0x86f6bf, 0.94);
  target.visible = false;
  scene.add(selection, target, engines);
  const batches = new Map<string, { models: InstancedMesh; icons: InstancedMesh }>();
  for (const unitId of ['scout', 'viper'] as const) {
    const shape = outline(unitId);
    const solid = new ExtrudeGeometry(shape, { depth: 0.32, bevelSize: 0.055, bevelThickness: 0.08, bevelSegments: 1, steps: 1 });
    solid.rotateX(Math.PI / 2);
    const flat = new ShapeGeometry(shape);
    flat.rotateX(Math.PI / 2);
    for (const owner of ['a', 'b'] as const) {
      const models = new InstancedMesh(solid, new MeshStandardMaterial({
        color: OWNERS[owner], emissive: OWNERS[owner], emissiveIntensity: 0.25, flatShading: true, roughness: 0.49,
      }), SHIP_LIMIT);
      const icons = new InstancedMesh(flat, new MeshBasicMaterial({ color: OWNERS[owner], side: DoubleSide }), SHIP_LIMIT);
      batches.set(`${owner}-${unitId}`, { models, icons });
      scene.add(models, icons);
    }
  }
  const fleet = battlefieldModels(scene, SHIP_LIMIT);
  const frustum = new Frustum(), projection = new Matrix4(), bounds = new Sphere();
  const teams = new InstancedMesh(new RingGeometry(0.94, 1, 32).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ side: DoubleSide, transparent: true, opacity: 0.66, depthWrite: false }), SHIP_LIMIT);
  const colors = { a: new Color(OWNERS.a), b: new Color(OWNERS.b) };
  scene.add(teams);
  let visible = 0,
    glbs = 0,
    icons = 0,
    failed = 0;
  let gpu: string | undefined;
  const dynamic = [teams, selection, engines, ...[...batches.values()].flatMap(batch => [batch.models, batch.icons])];
  for (const mesh of dynamic) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
  }

  return {
    preload(ships:readonly ShipProjection[]){
      for(const id of new Set(ships.map(ship=>ship.unitId)))fleet.lookup(id);
    },
    get revision() { return fleet.revision; },
    metrics() {
      if (!gpu) {
        const gl = renderer.getContext();
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      }
      return {
        visible,
        glbs,
        breakdown: `Icons ${icons} · Loading ${visible - glbs - icons - failed} · Failed ${failed}`,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        gpu,
      };
    },
    stats() {
      const materials = new Set<Material>();
      scene.traverse(object => {
        if (object instanceof Mesh || object instanceof Points || object instanceof LineLoop || object instanceof GridHelper) {
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
        }
      });
      return [renderer.info.render.calls,renderer.info.memory.geometries,materials.size].join(",");
    },
    resize(width: number, height: number) {
      renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio, 1.5));
      renderer.setSize(width, height, false);
    },
    draw(rig: BattlefieldCamera, ships: readonly ShipProjection[], selected: ReadonlySet<string>, destination: Point | null, multiplier = 1, full = false) {
      const distant = !full && rig.distance > 3300;
      const length = referenceLength * multiplier;
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(rig.camera.projectionMatrix, rig.camera.matrixWorldInverse));
      visible = glbs = icons = failed = 0;
      fleet.begin();
      grid.visible = rig.distance > 1000;
      for (const mesh of dynamic) mesh.count = 0;
      for (const ship of ships) {
        const model = distant ? undefined : fleet.lookup(ship.unitId);
        const scale = distant ? Math.max(ship.radius, rig.distance * 0.005) : ship.radius * multiplier;
        at(dummy, ship, 9);
        const radius = model ? model.radius * length : scale * 1.86;
        bounds.center.copy(dummy.position);
        bounds.radius = radius;
        if (!frustum.intersectsSphere(bounds)) continue;
        visible++;
        dummy.rotation.set(0, -ship.heading, 0);
        dummy.scale.setScalar(model ? length : scale);
        dummy.updateMatrix();
        if (model) {
          const first = model.batches[0]!;
          first.setMatrixAt(first.count++, dummy.matrix);
          glbs++;
          dummy.position.y = 2;
          dummy.scale.setScalar(radius);
          dummy.updateMatrix();
          teams.setColorAt(teams.count, colors[ship.owner]);
          teams.setMatrixAt(teams.count++, dummy.matrix);
        } else {
          if (distant) icons++;
          else if (fleet.failed(ship.unitId)) failed++;
          const batch = batches.get(`${ship.owner}-${ship.model}`)!;
          const mesh = distant ? batch.icons : batch.models;
          mesh.setMatrixAt(mesh.count++, dummy.matrix);
          if (!distant && !low) {
            dummy.position.x -= Math.cos(ship.heading) * scale;
            dummy.position.z -= Math.sin(ship.heading) * scale;
            dummy.position.y = 11;
            dummy.updateMatrix();
            engines.setMatrixAt(engines.count++, dummy.matrix);
          }
        }
        if (selected.has(ship.id)) {
          at(dummy, ship, 3);
          dummy.scale.setScalar(model ? radius * 0.65 : scale);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          selection.setMatrixAt(selection.count++, dummy.matrix);
        }
      }
      fleet.finish();
      if (teams.instanceColor && teams.count) teams.instanceColor.needsUpdate = true;
      for (const mesh of dynamic) {
        mesh.visible = mesh.count > 0;
        if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
      }
      target.visible = destination !== null;
      if (destination) at(target, destination, 4);
      renderer.render(scene, rig.camera);
    },
    dispose() {
      fleet.dispose();
      const geometries = new Set<BufferGeometry>();
      const materials = new Set<Material>();
      scene.traverse(object => {
        if (object instanceof Mesh || object instanceof Points || object instanceof LineLoop || object instanceof GridHelper) {
          geometries.add(object.geometry);
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
        }
        if (object instanceof InstancedMesh) object.dispose();
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      renderer.dispose();
    },
  };
}

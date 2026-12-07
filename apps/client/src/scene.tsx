import { useEffect, useRef, useState } from 'react';
import {
  AmbientLight, BufferGeometry, Color, DirectionalLight, Float32BufferAttribute,
  GridHelper, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera,
  Points, PointsMaterial, Scene, TorusGeometry, WebGLRenderer,
} from 'three';

function createPlaceholder() {
  const scene = new Scene();
  const camera = new PerspectiveCamera(42, 1, 0.1, 130);
  camera.position.set(19, 16, 30);
  camera.lookAt(0, 0, 0);

  const grid = new GridHelper(70, 35, 0x31586f, 0x183344);
  grid.position.y = -2.6;
  grid.material.transparent = true;
  grid.material.opacity = 0.38;
  scene.add(grid, new AmbientLight(0xb3c9e8, 2.1));

  const light = new DirectionalLight(0x98e2ff, 3.2);
  light.position.set(-5, 8, 4);
  scene.add(light);

  const starPositions: number[] = [];
  for (let i = 0; i < 360; i += 1) {
    starPositions.push(((i * 479) % 701) / 7 - 50, ((i * 107) % 263) / 8 - 7, ((i * 157) % 503) / 8 - 46);
  }
  const stars = new BufferGeometry();
  stars.setAttribute('position', new Float32BufferAttribute(starPositions, 3));
  scene.add(new Points(stars, new PointsMaterial({ color: 0x8caec6, size: 0.11, opacity: 0.7, transparent: true })));

  const rocks = new IcosahedronGeometry(1);
  const ring = new TorusGeometry(2.9, 0.025, 6, 96);
  const rockMaterial = new MeshStandardMaterial({ color: 0x263e58, flatShading: true, roughness: 0.86 });
  const rockField = new Group();
  for (let i = 0; i < 21; i += 1) {
    const rock = new Mesh(rocks, rockMaterial);
    rock.position.set(((i * 89) % 109) / 3 - 17, ((i * 23) % 17) / 9 - 1, ((i * 41) % 113) / 4 - 14);
    rock.rotation.set(i * 0.4, i * 0.9, i * 0.3);
    rock.scale.setScalar(0.18 + ((i * 7) % 9) / 14);
    rockField.add(rock);
  }
  scene.add(rockField);

  const buildMarker = (x: number, z: number, hue: number) => {
    const marker = new Group();
    const material = new MeshStandardMaterial({
      color: new Color(hue), emissive: new Color(hue), emissiveIntensity: 0.52,
      roughness: 0.37, metalness: 0.28, flatShading: true,
    });
    const crystal = new Mesh(rocks, material);
    crystal.position.y = 1;
    crystal.scale.set(1.48, 2.4, 1.48);
    crystal.rotation.y = 0.34;
    const orbit = new Mesh(ring, material);
    orbit.rotation.x = Math.PI / 2;
    const inner = new Mesh(ring, material);
    inner.rotation.x = Math.PI / 2;
    inner.scale.setScalar(0.77);
    marker.add(crystal, orbit, inner);
    marker.position.set(x, 0, z);
    scene.add(marker);
  };
  buildMarker(-7, 3, 0x49e1d4);
  buildMarker(7, -3, 0x9472dd);

  return { scene, camera };
}

export default function PlaceholderScene() {
  const surface = useRef<HTMLCanvasElement>(null);
  const [rendererState, setRendererState] = useState<'loading' | 'webgl' | 'fallback'>('loading');

  useEffect(() => {
    const canvas = surface.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
    } catch {
      setRendererState('fallback');
      return;
    }

    const { scene, camera } = createPlaceholder();
    const draw = () => {
      const { clientWidth, clientHeight } = host;
      if (!clientWidth || !clientHeight) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      renderer.setSize(clientWidth, clientHeight, false);
      camera.aspect = clientWidth / clientHeight;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(host);
    setRendererState('webgl');

    return () => {
      observer.disconnect();
      scene.traverse(object => {
        if (object instanceof Mesh || object instanceof Points || object instanceof GridHelper) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) material.dispose();
        }
      });
      renderer.dispose();
    };
  }, []);

  return (
    <div className="scene" role="img" aria-label="Placeholder space scene with teal and violet markers" data-renderer={rendererState}>
      <canvas ref={surface} aria-hidden="true" />
      {rendererState === 'fallback' && (
        <div className="scene-fallback" aria-hidden="true"><i /><i /></div>
      )}
    </div>
  );
}

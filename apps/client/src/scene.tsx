import { PerformancePanel, type Monitor } from './PerformancePanel';
import { createDestructionLayer } from './destruction';
import { createWreckLayer } from './wreckage';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { Point, ShipProjection } from '@star-realms/protocol';
import type { Battlefield } from '@star-realms/simulation';
import type { BattlefieldCamera } from './camera';
import { drawCombatEffects, drawDiagnostic } from './combat-effects';
import { bindFieldControls } from './controls';
import type { FieldActions } from './controls';
import { createFallbackRenderer, drawMinimap } from './render-2d';
import { createBattlefieldRenderer } from './render-3d';
import type { BattlefieldSession } from './session';

const SITE_NAMES = {
  moon: 'Resource moon',
  mine: 'Asteroid mine',
  relay: 'Comms relay',
  station: 'Trading station',
  stronghold: 'Pirate stronghold',
  defense_station: 'Defense station',
  salvage_field: 'Salvage field',
};

interface SceneProps {
  modelScale:number;
  fullModels:boolean;
  monitor:boolean;
  closeMonitor():void;
  field: Battlefield;
  camera: BattlefieldCamera;
  session: BattlefieldSession;
  actions: FieldActions;
  reduced: boolean;
  cinematic: boolean;
  leaveCinematic(): void;
  children: ReactNode;
}

export default function FrontierScene({ modelScale, fullModels, monitor, closeMonitor, field, camera, session, actions, reduced, cinematic, leaveCinematic, children }: SceneProps) {
  const surface = useRef<HTMLCanvasElement>(null);
  const effectsLayer = useRef<HTMLCanvasElement>(null);
  const fallback = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLElement>(null);
  const selection = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const minimap = useRef<HTMLCanvasElement>(null);
  const sink=useRef<Monitor|null>(null);
  const display=useRef({modelScale,fullModels});
  display.current={modelScale,fullModels};
  const [rendererState, setRendererState] = useState<'loading' | 'webgl' | 'fallback'>('loading');
  const currentActions = useRef(actions);
  currentActions.current = actions;

  const sites = [
    ...field.homeworlds.map(home => ({ ...home, name: home.id === session.current.playerId ? 'Homeworld A' : 'Homeworld B', tone: home.id, up: 150 })),
    ...field.objectives.map(site => ({ ...site, name: SITE_NAMES[site.type], tone: 'neutral', up: site.type === 'stronghold' ? 120 : 76 })),
  ];

  useEffect(() => {
    const canvas = surface.current;
    const alternate = fallback.current;
    const host = stage.current;
    const box = selection.current;
    const miniature = minimap.current;
    const effectsCanvas = effectsLayer.current;
    const effectsContext = effectsCanvas?.getContext('2d');
    if (!canvas || !alternate || !host || !box || !miniature) return;

    let paint: ReturnType<typeof createBattlefieldRenderer> | ReturnType<typeof createFallbackRenderer>;
    try {
      paint = createBattlefieldRenderer(canvas, field, reduced);
      paint.preload(session.ships);
      setRendererState('webgl');
    } catch {
      paint = createFallbackRenderer(alternate, field);
      setRendererState('fallback');
    }

    const positions = [
      ...field.homeworlds.map(site => ({ ...site, up: 150 })),
      ...field.objectives.map(site => ({ ...site, up: site.type === 'stronghold' ? 120 : 76 })),
    ];
    const labelElements = [...(labels.current?.children ?? [])] as HTMLElement[];
    let rendered: readonly ShipProjection[] = session.ships;
    const noSelection = new Set<string>();
    const wrecks = createWreckLayer();
    const effects = createDestructionLayer();
    let lastView = '';
    let lastTarget: Point | null = null;
    let previousSelection: ReadonlySet<string> | undefined;
    let paintedShips: readonly ShipProjection[] | undefined;
    let sampleFrames = 0;
    let sampleStart = 0;
    const controls = bindFieldControls(canvas, host, box, camera, session, wrecks, () => currentActions.current, () => rendered, field.homeworlds);
    let width = 0;
    let height = 0;
    const resize = () => {
      width = host.clientWidth;
      height = host.clientHeight;
      if (!width || !height) return;
      lastView = "";
      camera.resize(width, height);
      paint.resize(width, height);
      if (effectsCanvas && effectsContext) {
        const ratio = reduced ? 1 : Math.min(2, window.devicePixelRatio);
        effectsCanvas.width = Math.round(width * ratio);
        effectsCanvas.height = Math.round(height * ratio);
        effectsContext.setTransform(ratio, 0, 0, ratio, 0, 0);
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    let animation = 0;
    let lastFrame = 0;
    let lastPaint = 0;
    let lastMap = 0;

    let universeTick = -1;
    let observedAt = 0;
    let previous: ReadonlyMap<string, ShipProjection> = new Map();
    function animate(now: number) {
      animation = requestAnimationFrame(animate);
      if (!width || !height || (reduced && now - lastPaint < 32)) return;
      lastPaint = now;
      const dt = lastFrame ? Math.min(0.09, (now - lastFrame) / 1000) : 0;
      lastFrame = now;
      controls.update(dt);
      camera.update(dt);
      if (universeTick !== session.current.tick) {
        universeTick = session.current.tick;
        observedAt = now;
        previous = new Map(session.previous.map(ship => [ship.id, ship]));
      }
      const clock = session.sandboxClock;
      const frozen = clock?.paused || (clock && session.current.outcome !== 'playing');
      const blend = frozen ? 1 : Math.max(0, Math.min(1, (now - session.updatedAt) / session.renderPeriod));
      rendered = frozen || blend===1 ? session.ships : session.ships.map(ship => {
        const old = previous.get(ship.id);
        if (!old || (old.x === ship.x && old.y === ship.y && old.heading === ship.heading)) return ship;
        const angle = Math.atan2(Math.sin(ship.heading - old.heading), Math.cos(ship.heading - old.heading));
        return { ...ship, x: old.x + (ship.x - old.x) * blend, y: old.y + (ship.y - old.y) * blend, heading: old.heading + angle * blend };
      });

      const cinematic = currentActions.current.wrecks.cinematic;
      // The independent canvas effects keep animating when the 3D world is unchanged.
      const selected = cinematic ? noSelection : currentActions.current.selected;
      const target = cinematic ? null : session.lastTarget;
      const {modelScale,fullModels}=display.current;
      const viewKey=[width,height,camera.x,camera.y,camera.pitch,camera.yaw,camera.distance,paint.revision,modelScale,fullModels].join('/');
      const changed = paintedShips?.length !== rendered.length || rendered.some((ship,i)=>{
        const old=paintedShips?.[i];
        return !old || old.id!==ship.id || old.unitId!==ship.unitId || old.owner!==ship.owner ||
          old.x!==ship.x || old.y!==ship.y || old.heading!==ship.heading || old.radius!==ship.radius ||
          previousSelection?.has(ship.id)!==selected.has(ship.id);
      });
      if (changed || target!==lastTarget || viewKey!==lastView) {
        paint.draw(camera, rendered, selected, target, modelScale, fullModels);
        previousSelection = selected;
        paintedShips = rendered;
        lastView = viewKey;
        lastTarget = target;
      }
      if (effectsContext) {
        const tickRate = session.current.tickRate;
        effectsContext.clearRect(0, 0, width, height);
        const options = currentActions.current.wrecks;
        const count = wrecks.draw(effectsContext, camera, width, height, session.current, options, (hits,tile) => {
          effects.draw(effectsContext,camera,width,height,session.current,options,hits,session.effects,tile,!alternate!.hidden);
        });
        if (clock) {
          const fx = Object.values(effects.stats).join(',');
          if (host!.dataset.fx !== fx) host!.dataset.fx = fx;
          sampleFrames++;
          if (now-sampleStart>500) {
            host!.dataset.paintFps = String(Math.round(1000*sampleFrames/(now-sampleStart)));
            sampleFrames=0;
            sampleStart=now;
          }
        }
        if (host!.dataset.wrecks !== String(count)) host!.dataset.wrecks = String(count);
        const stats = drawCombatEffects(effectsContext, camera, width, height, rendered, currentActions.current.selected,
          session.current.combatEffects, tickRate, universeTick / tickRate +
          (frozen ? 0 : Math.min(1/tickRate, Math.max(0, now - observedAt) * (clock?.speed ?? 1) / 1000)),
          cinematic,session.effects.stands,options.still);
        const { marker, trainingFlags } = currentActions.current;
        const flags = trainingFlags ? [trainingFlags.home, trainingFlags.fleet] : [marker];
        for (const flag of flags) {
          if (!flag) continue;
          const p = camera.screen(flag, width, height);
          if (p.visible) {
            effectsContext.save();
            effectsContext.translate(p.x, p.y);
            const forward = flag === trainingFlags?.fleet;
            effectsContext.strokeStyle = effectsContext.fillStyle = forward ? '#ffd27e' : '#70ffe1';
            if (trainingFlags) {
              effectsContext.font = 'bold 12px system-ui';
              effectsContext.fillText(forward ? 'Fleet point' : 'Home rally', 7, -37);
            }
            effectsContext.lineWidth = 2;
            effectsContext.beginPath();
            effectsContext.ellipse(0, 0, 12, 6, 0, 0, Math.PI * 2);
            effectsContext.moveTo(0, 0);
            effectsContext.lineTo(0, -31);
            effectsContext.stroke();
            effectsContext.fill(new Path2D('M0 -31 L20 -25 L0 -19Z'));
            effectsContext.restore();
          }
        }
        if (session.diagnostics && !currentActions.current.wrecks.cinematic) {
          const selected = currentActions.current.selected;
          const ship = rendered.find(item => selected.has(item.id)) ?? rendered.find(item => item.owner === 'a');
          const info = ship && session.diagnostic(ship.id);
          if (ship && info) drawDiagnostic(effectsContext, camera, width, height, ship, info);
        }
        if (host!.dataset.healthBars !== String(stats.bars)) host!.dataset.healthBars = String(stats.bars);
        if (host!.dataset.combatEffects !== String(stats.displayed)) host!.dataset.combatEffects = String(stats.displayed);
      }
      for (const [index, site] of positions.entries()) {
        const label = labelElements[index];
        if (!label) continue;
        const screen = camera.screen(site, width, height, site.up);
        label.hidden = !screen.visible || screen.x < 30 || screen.x > width - 30 || screen.y < 24 || screen.y > height - 18;
        if (!label.hidden) label.style.transform = `translate(${Math.round(screen.x)}px,${Math.round(screen.y)}px) translate(-50%,-100%)`;
      }
      if (now - lastMap > 90) {
        lastMap = now;
        drawMinimap(miniature!, field, camera, rendered, { width, height });
        host!.dataset.cameraX = camera.x.toFixed(2);
        host!.dataset.cameraY = camera.y.toFixed(2);
        host!.dataset.cameraDistance = camera.distance.toFixed(2);
        host!.dataset.cameraYaw = camera.yaw.toFixed(4);
        host!.dataset.cameraPitch = camera.pitch.toFixed(4);
      }
      const monitor=sink.current;
      if(import.meta.env.DEV && monitor)host!.dataset.frameTick=String(universeTick);
      const sample=monitor?.frames.record(now);
      if(monitor && sample){
        const { visible, glbs, calls, triangles, gpu, breakdown } = paint.metrics();
        const view=session.current;
        const wreckage=view.recovery.filter(job=>job.loss).length+view.enemyWreckage.length;
        const quality=currentActions.current.wrecks.quality;
        monitor.publish([
          `FPS ${sample.current.toFixed(2)} · avg ${sample.average.toFixed(2)} · 1% low ${sample.low.toFixed(2)}`,
          `Frame ${sample.ms.toFixed(1)} ms · Sim ${session.stepMs.toFixed(2)} ms`,
          `Ships ${rendered.length} · Visible ${visible} · Wrecks ${wreckage}`,
          `GLB ${glbs} · Placeholders ${visible-glbs}`,
          breakdown,
          `Triangles ${triangles} · Calls ${calls}`,
          `${'stats' in paint?'WebGL 2':'Canvas 2D'} · ${reduced?'Reduced':'Standard'} · FX ${quality}`,
          `Scale ${modelScale.toFixed(2)}× · ${fullModels?'Full':'Auto'}`,
          `GPU ${gpu}`,
        ].join('\n'));
        if(import.meta.env.DEV){
          if('stats' in paint)host!.dataset.resources=paint.stats();
          host!.dataset.shipCount=String(rendered.length);
          host!.dataset.tiles=String(wrecks.tiles());
        }
      }
    }
    animation = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(animation);
      observer.disconnect();
      controls.dispose();
      paint.dispose();
    };
  }, [camera, field, reduced, session]);

  function centerMinimap(event: React.MouseEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const point: Point = event.detail === 0 ? { x: field.width / 2, y: field.height / 2 } : {
      x: (event.clientX - rect.left) / rect.width * field.width,
      y: (event.clientY - rect.top) / rect.height * field.height,
    };
    camera.focus(point);
  }

  return (
    <section ref={stage} className={`frontier${cinematic ? ' cinematic' : ''}`} aria-label="The Frontier battlefield" data-renderer={rendererState}>
      <canvas ref={fallback} className="battlefield-fallback" aria-hidden="true" hidden={rendererState !== 'fallback'} />
      <canvas ref={surface} className={`battlefield-surface${rendererState === 'fallback' ? ' transparent' : ''}`} tabIndex={0} aria-label="Battlefield controls" />
      <canvas ref={effectsLayer} className="combat-layer" aria-hidden="true" />
      <div ref={labels} className="site-labels" aria-hidden="true">
        {sites.map(site => <span key={site.id} data-tone={site.tone} hidden>{site.name}</span>)}
      </div>
      <div ref={selection} className="selection-box" hidden />
      {!cinematic && (
        <div className="field-heading">
          <h2>The Frontier</h2>
          <span>6,000 × 4,000</span>
        </div>
      )}
      <div className="map-overlay" hidden={cinematic}>
        <div className="map-caption"><span>Tactical map</span><span aria-hidden="true">N ↑</span></div>
        <button className="minimap" type="button" aria-label="Navigate minimap" onClick={centerMinimap}>
          <canvas ref={minimap} width={270} height={180} aria-hidden="true" />
        </button>
      </div>
      {monitor && <PerformancePanel sink={sink} close={closeMonitor} />}
      {children}
      {cinematic && <button className="exit-cinematic" onClick={leaveCinematic}>Exit cinematic <kbd>Esc</kbd></button>}
      {rendererState === 'fallback' && !cinematic && <span className="renderer-label">2D tactical view</span>}
    </section>
  );
}

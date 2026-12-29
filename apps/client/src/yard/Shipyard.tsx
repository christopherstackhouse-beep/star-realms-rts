import { useEffect, useRef, useState } from 'react';
import { designs, type Model } from './models';
import { createScene, lights, views, type Mode, type Selection, type Report } from './scene';
import { defaults, ships, type Settings } from './preview';
import './shipyard.css';

const modes: Mode[] = ['Inspect', 'Compare', 'Stress'];
const counts = [1, 10, 25, 50, 100, 200];
function readSelection(): Selection {
  const q = new URLSearchParams(location.search);
  const mode = q.get('stress') === 'neutral' ? 'Stress' : q.get('compare') === 'neutral' ? 'Compare' : 'Inspect';
  const id = designs.find((d) => d.id === q.get('ship'))?.id ?? (mode === 'Stress' ? 'mixed' : 'scout');
  const count = Number(q.get('count'));
  return { mode, id, count: counts.includes(count) ? count : 25 };
}
function readout(rows: Record<string, string | number>) {
  return (
    <dl>
      {Object.entries(rows).map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
const dimensions = (v: Model['raw']) =>
  v
    .toArray()
    .map((n) => n.toFixed(3))
    .join(' × ');
export function Shipyard() {
  const [selection, setSelection] = useState(readSelection);
  const { id, mode, count } = selection;
  const inspect = mode === 'Inspect',
    stress = mode === 'Stress';
  const [models, setModels] = useState<Model[]>([]);
  const [stats, report] = useState<Report>();
  const [error, fail] = useState('');
  const [o, set] = useState(() => ({ ...defaults(), engine: stress ? 'Off' : 'Idle' }));
  const [hide, setHide] = useState(false);
  const [panel, toggle] = useState(innerWidth > 980);
  const [rail, showRail] = useState(innerWidth > 980);
  const [faction, choose] = useState('Neutral');
  const [view, setView] = useState(stress ? 'Top' : 'Three-quarter');
  const ref = useRef<HTMLCanvasElement>(null);
  const settings = useRef(o);
  settings.current = o;
  const scene = useRef<ReturnType<typeof createScene> | null>(null);
  const ship = ships.find((s) => s.id === id);
  const model = models[0];
  const patch = (p: Partial<Settings>) => set((prev) => ({ ...prev, ...p }));
  const resetParts = () => patch({ hidden: [], highlight: '' });
  const resetModel = () =>
    patch({
      hidden: [],
      highlight: '',
      state: 'Operational',
      paused: false,
      repeat: false,
      revision: o.revision + 1,
    });
  const resetView = () => {
    scene.current?.reset();
    setView(stress ? 'Top' : 'Three-quarter');
  };
  useEffect(() => {
    document.title = 'Shipyard · Star Realms RTS';
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHide(false);
    };
    const narrow = matchMedia('(max-width:980px)');
    const adapt = () => {
      toggle(!narrow.matches);
      showRail(!narrow.matches);
    };
    narrow.addEventListener('change', adapt);
    window.addEventListener('keydown', key);
    try {
      scene.current = createScene(ref.current!, () => settings.current, setModels, fail, report);
    } catch {
      fail('WebGL 2 unavailable. Enable hardware acceleration or return to the game for tactical view.');
    }
    return () => {
      narrow.removeEventListener('change', adapt);
      window.removeEventListener('keydown', key);
      scene.current?.dispose();
    };
  }, []);
  useEffect(() => {
    if (scene.current) void scene.current.select(selection);
  }, [selection]);
  function switchTo(next: Selection) {
    const q = new URLSearchParams({ shipyard: 'true' });
    if (next.mode === 'Stress') {
      q.set('stress', 'neutral');
      q.set('count', String(next.count));
    }
    if (next.mode === 'Compare') q.set('compare', 'neutral');
    else if (next.id !== 'mixed') q.set('ship', next.id);
    history.replaceState(null, '', '?' + q);
    if (scene.current && !ref.current?.getContext('webgl2')?.isContextLost()) fail('');
    setModels([]);
    report(undefined);
    setSelection(next);
    resetModel();
    if (next.mode !== mode) {
      setView(next.mode === 'Stress' ? 'Top' : 'Three-quarter');
      patch({ engine: next.mode === 'Stress' ? 'Off' : 'Idle', fit: false, silhouette: false, wire: false });
    }
    if (innerWidth <= 980) showRail(false);
  }
  function flag(k: keyof Settings, label: string) {
    return (
      <label className="yard-check">
        <input type="checkbox" checked={!!o[k]} onChange={(e) => patch({ [k]: e.target.checked })} />
        {label}
      </label>
    );
  }
  function range(k: keyof Settings, label: string, max = 2) {
    return (
      <label>
        {label}
        <input
          type="range"
          min="0"
          max={max}
          step={max > 10 ? 5 : 0.05}
          value={Number(o[k])}
          onChange={(e) => patch({ [k]: +e.target.value })}
        />
      </label>
    );
  }
  function choice(k: keyof Settings, label: string, options: string[]) {
    return (
      <label>
        {label}
        <select value={String(o[k])} onChange={(e) => patch({ [k]: e.target.value })}>
          {options.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
    );
  }
  const status = error ? 'Error' : model ? 'Ready' : 'Loading';
  const weapon = inspect && !!model?.weapons.length;
  return (
    <main className={'yard' + (hide ? ' clean' : '')} data-status={status}>
      <header>
        <div className="yard-logo">
          <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M16 2 29 9v14l-13 7L3 23V9Z" />
            <path fill="currentColor" d="M16 8 23 22l-7-4-7 4Z" />
          </svg>
          <h1>Shipyard</h1>
          <small>STAR REALMS RTS</small>
        </div>
        <nav>
          {modes.map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => switchTo({ mode: m, id: m === 'Stress' ? 'mixed' : (ship?.id ?? 'scout'), count })}
            >
              {m}
            </button>
          ))}
        </nav>
        <a href="?">Return to game</a>
      </header>
      <div className="yard-work">
        {rail && (
          <aside className="yard-list">
            <h2>
              Fleet register{' '}
              <button aria-label="Close register" onClick={() => showRail(false)}>
                ×
              </button>
            </h2>
            <label>
              Faction
              <select value={faction} onChange={(e) => choose(e.target.value)}>
                {[...new Set(ships.map((s) => s.faction))].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
            {stress && (
              <button aria-pressed={id === 'mixed'} onClick={() => switchTo({ ...selection, id: 'mixed' })}>
                Mixed neutral
              </button>
            )}
            {ships
              .filter((s) => s.faction === faction)
              .map((s, i) => {
                const d = designs.find((d) => d.id === s.id);
                return (
                  <button
                    className="yard-unit"
                    key={s.id}
                    disabled={!d}
                    aria-label={s.name}
                    aria-pressed={mode !== 'Compare' && id === s.id}
                    onClick={() => switchTo({ ...selection, id: s.id, mode: stress ? 'Stress' : 'Inspect' })}
                  >
                    <span>{String(i + 1).padStart(2, '0')}</span>
                    <div>
                      {s.name}
                      <small>{d ? s.ship_class : 'Unavailable'}</small>
                    </div>
                    {d && <b>{d.length.toFixed(1)}×</b>}
                  </button>
                );
              })}
          </aside>
        )}
        <section className="yard-stage" data-background={o.background}>
          <canvas ref={ref} aria-label="3D ship viewport" />
          <div className="yard-toolbar">
            {!rail && (
              <button
                onClick={() => {
                  showRail(true);
                  if (innerWidth <= 980) toggle(false);
                }}
              >
                Ships
              </button>
            )}
            <span className="yard-live">
              {status} · {stats?.fps ?? '—'} FPS
            </span>
            <button onClick={() => setHide(true)}>Present</button>
            {!panel && (
              <button
                onClick={() => {
                  toggle(true);
                  if (innerWidth <= 980) showRail(false);
                }}
              >
                Details
              </button>
            )}
          </div>
          {error ? (
            <div className="yard-message" role="alert">
              {error}
              <br />
              <a href={location.href}>Reload</a> · <a href="?">Return to game</a>
            </div>
          ) : !model ? (
            <div className="yard-message" role="status">
              Loading model…
            </div>
          ) : null}
          {mode === 'Compare' ? (
            <div className="yard-names">
              {models.map((m) => (
                <strong key={m.d.id}>
                  {m.d.name} <small>{o.fit ? 'Fitted' : m.d.length.toFixed(1) + '×'}</small>
                </strong>
              ))}
            </div>
          ) : (
            <div className="yard-caption">
              <small>NEUTRAL / {stress ? 'FLEET TEST' : ship?.ship_class?.toUpperCase()}</small>
              <h2>{stress ? count + ' × ' + (ship?.name ?? 'Mixed fleet') : ship?.name}</h2>
            </div>
          )}
          <small className="yard-hint">Drag to orbit · Scroll to zoom · Right-drag to pan</small>
          {hide && (
            <button className="yard-exit" onClick={() => setHide(false)} aria-label="Exit presentation">
              ×
            </button>
          )}
        </section>
        {panel && (
          <aside className="yard-info">
            <h2>
              Inspection{' '}
              <button aria-label="Close details" onClick={() => toggle(false)}>
                ×
              </button>
            </h2>
            {inspect && ship && (
              <details open>
                <summary>Specifications</summary>
                {readout({
                  Hull: ship.hull,
                  Speed: ship.speed_relative,
                  Capacity: ship.capacity_used,
                  Repair: ship.repair_seconds + ' s',
                  Sensors: ship.sensor_radius,
                  Trade: ship.trade_value,
                  Combat: ship.combat_value,
                  Range: ship.weapon_range,
                  ...(ship.last_stand_damage ? { 'Last Stand': ship.last_stand_damage } : {}),
                })}
              </details>
            )}
            {!stress && (
              <details open>
                <summary>View options</summary>
                {mode === 'Compare' && flag('fit', 'Fit individually')}
                {flag('grid', 'Measurement grid')}
                {flag('wire', 'Wireframe')}
                {flag('silhouette', 'Silhouette')}
                {flag('boxes', 'Bounding boxes')}
                {flag('markers', 'Origin, forward & sockets')}
                {flag('boundaries', 'Part boundaries')}
              </details>
            )}
            <details>
              <summary>Camera & graphics</summary>
              {flag('orthographic', 'Orthographic')}
              {flag('rotate', 'Auto rotate')}
              {range('speed', 'Spin speed', 4)}
              {flag('transition', 'Smooth transitions')}
              {flag('still', 'Reduced motion')}
              {choice('quality', 'Quality', ['Low', 'Medium', 'High'])}
            </details>
            <details>
              <summary>Lighting</summary>
              {choice('light', 'Lighting preset', Object.keys(lights))}
              {choice('background', 'Background', ['Nebula', 'Midnight', 'Slate', 'Black'])}
              {range('exposure', 'Exposure')}
              {range('ambient', 'Ambient')}
              {range('directional', 'Directional')}
              {range('azimuth', 'Light direction', 360)}
            </details>
            {!stress && (
              <details>
                <summary>Propulsion</summary>
                {range('emission', 'Emission')}
                {range('glow', 'Glow')}
                {range('length', 'Exhaust length')}
                {flag('variation', 'Variation')}
              </details>
            )}
            {inspect && model && (
              <details>
                <summary>Components</summary>
                {model.parts.map((n) => (
                  <div className="yard-part" key={n}>
                    <input
                      aria-label={'Show ' + n}
                      type="checkbox"
                      checked={!o.hidden.includes(n)}
                      onChange={(e) =>
                        patch({ hidden: e.target.checked ? o.hidden.filter((h) => h !== n) : [...o.hidden, n] })
                      }
                    />
                    <button
                      aria-pressed={o.highlight === n}
                      onClick={() => patch({ highlight: o.highlight === n ? '' : n })}
                    >
                      {n}
                    </button>
                  </div>
                ))}
                <button onClick={resetParts}>Reset Components</button>
              </details>
            )}
            <details open={stress}>
              <summary>Diagnostics</summary>
              {readout({
                Loading: status,
                Quality: o.quality,
                FPS: stats?.fps ?? 0,
                'Draw calls': stats?.calls ?? 0,
                'Drawn triangles': stats?.triangles ?? 0,
                Geometries: stats?.geometries ?? 0,
                Textures: stats?.textures ?? 0,
              })}
              {models.map((m) => (
                <section key={m.d.id}>
                  <h3>{m.d.name}</h3>
                  {readout({
                    ID: m.d.id,
                    File: m.d.path.split('/').pop()!,
                    Version: m.d.version,
                    Validation: window.crypto.subtle ? 'SHA-256 + nodes' : 'Nodes only',
                    Triangles: m.triangles,
                    Vertices: m.vertices,
                    Meshes: m.meshCount,
                    Components: m.parts.length,
                    Materials: m.materials,
                    'Relative length': m.d.length.toFixed(1),
                    'Raw XYZ': dimensions(m.raw),
                    'Visual XYZ': dimensions(m.size),
                    Bytes: m.bytes,
                    Parse: m.parseMs.toFixed(1) + ' ms',
                  })}
                </section>
              ))}
            </details>
          </aside>
        )}
      </div>
      <footer>
        <div>
          <label>
            View
            <select
              value={view}
              onChange={(e) => {
                setView(e.target.value);
                scene.current?.preset(e.target.value);
              }}
            >
              {Object.keys(views).map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <button onClick={resetView}>Reset View</button>
          <button aria-pressed={o.orthographic} onClick={() => patch({ orthographic: !o.orthographic })}>
            {o.orthographic ? 'Orthographic' : 'Perspective'}
          </button>
        </div>
        <div>
          {stress && (
            <label>
              Instances
              <select value={count} onChange={(e) => switchTo({ ...selection, count: +e.target.value })}>
                {counts.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
          {choice('engine', 'Engines', ['Off', 'Idle', 'Cruise', 'Maximum'])}
          {weapon && (
            <>
              <button onClick={() => patch({ shot: o.shot + 1 })}>Fire</button>
              {flag('repeat', 'Repeat')}
            </>
          )}
          {!stress && (
            <label>
              Preview
              <select value={o.state} onChange={(e) => patch({ state: e.target.value, revision: o.revision + 1 })}>
                {[
                  'Operational',
                  'Light',
                  'Moderate',
                  'Critical',
                  'Disablement',
                  'Wreckage',
                  'Retrieval',
                  ...(inspect && ship?.last_stand_damage ? ['Last Stand'] : []),
                ].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          )}
          <select aria-label="Playback speed" value={o.rate} onChange={(e) => patch({ rate: +e.target.value })}>
            {[1, 0.5, 0.25].map((n) => (
              <option key={n} value={n}>
                {n}×
              </option>
            ))}
          </select>
          <button onClick={() => patch({ paused: !o.paused })}>{o.paused ? 'Resume' : 'Pause'}</button>
          {!stress && <button onClick={resetModel}>Reset model</button>}
        </div>
      </footer>
    </main>
  );
}

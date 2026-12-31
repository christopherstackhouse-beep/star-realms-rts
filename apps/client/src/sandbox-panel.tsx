import { limits } from './effect-profiles';
import { RecoveryPanel } from './recovery-panel';
import { useEffect, useState } from 'react';
import { combatScenarios, sensorRange, weaponPeriod, weaponRange } from '@star-realms/simulation';
import type { Catalog, CombatAsset, CombatLogEntry, CombatScenarioId } from '@star-realms/simulation';
import type { ShipProjection } from '@star-realms/protocol';
import { SANDBOX_SPEEDS } from './sandbox-clock';
import type { SandboxSpeed } from './sandbox-clock';
import type { BattlefieldSession } from './session';

const format = (value: number) => Number(value.toFixed(4));

function CombatEvent({ entry, name }: { entry: CombatLogEntry; name(asset: CombatAsset): string }) {
  if (entry.kind === 'damage') {
    const durability = entry.target.unitId ? 'Hull' : 'Authority';
    return <>
      <strong>{entry.cause === 'weapon' ? 'Weapon damage' : 'Last Stand damage'}</strong>
      <div>{name(entry.target)} lost {format(entry.before - entry.after)}. {durability} {format(entry.before)} → {format(entry.after)}.</div>
      <div>{entry.sources.map(hit => `${hit.source ? name(hit.source) : 'Unseen attackers'} (${format(hit.amount)})`).join(' · ')} incoming</div>
    </>;
  }
  if (entry.kind === 'last-stand') return <>
    <strong>Last Stand · {name(entry.source)}</strong>
    {entry.total !== undefined && <div>{format(entry.total)} total damage assigned</div>}
    <div>{entry.targets.length > 0
      ? `${entry.targets.map(({ target, share }) => `${name(target)} (${format(share)})`).join(' · ')} assigned`
      : 'Targets outside sensor coverage'}</div>
  </>;
  if (entry.kind === 'outcome') return <strong>{entry.winner === null ? 'Draw' : entry.winner === 'a' ? 'Victory' : 'Defeat'}</strong>;
  if ('ship' in entry) {
    const labels = {
      disabled: 'Disabled', 'trade-evading': 'Trade retreat', 'trade-rerouted': 'Trade rerouted',
      'trade-suspended': 'Trade suspended', 'trade-resumed': 'Trade resumed',
      'trade-emergency': 'Emergency evasion', 'trade-trapped': 'Trapped · retrying',
      'trade-navigation-failed': 'Navigation attempt failed',
    };
    return <><strong>{labels[entry.kind]}</strong> · {name(entry.ship)}</>;
  }
  return <><strong>{entry.kind === 'raid-acquired' ? 'Raider acquired target' : 'Raider pursuit'}</strong>
    <div>{name(entry.source)} → {name(entry.target)}</div></>;
}

export function SandboxPanel({ tools, wrecks, selection, scenario, onScenario, restart, session, tick, reveal, setReveal, inspected, catalog, units, closeInspection }: {
  tools: React.ReactNode;
  selection: readonly string[];
  scenario: CombatScenarioId;
  onScenario(value: CombatScenarioId): void;
  restart(): void;
  session: BattlefieldSession;
  tick: number;
  wrecks: import('./wreckage').WreckOptions;
  reveal: boolean;
  setReveal(value: boolean): void;
  inspected: ShipProjection | undefined;
  catalog: Catalog;
  units: ReadonlyMap<string, Catalog['units'][number]>;
  closeInspection(): void;
}) {
  const clock = session.sandboxClock!;
  const [paused, setPaused] = useState(clock.paused);
  const [speed, setSpeed] = useState(clock.speed);
  const [blocked, setBlocked] = useState(false);
  const [raidActive, setRaidActive] = useState(false);
  const [diagnostics, setDiagnostics] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const rate = session.current.tickRate;
  const unit = inspected && units.get(inspected.unitId);
  const name = (asset: CombatAsset) => asset.unitId
    ? `${asset.owner === 'a' ? 'Friendly' : 'Hostile'} ${units.get(asset.unitId)?.name ?? asset.unitId} (${asset.id.split('-').at(-1)})`
    : `${asset.owner === 'a' ? 'Friendly' : 'Hostile'} homeworld`;
  const trial = 'recovery' in combatScenarios[scenario].setup;
  const showEffects = ['destructionScale','factionEffects','capitalDestruction','massDestruction','retrieval','lastStandEffects','effectsVisibility'].includes(scenario);
  const active = session.current.ships.filter(s=>s.owner==='a');
  const disable = (ids: string[]) => session.recoveryAction({kind:'disable',ids});
  const finished = session.current.outcome !== 'playing';
  const entries = showLog ? session.getSandboxLog() : [];

  const toggle = <button disabled={finished} onClick={() => {
    session.setSandboxPaused(!paused);
    setPaused(!paused);
  }}>{paused ? 'Resume' : 'Pause'}</button>;

  return <div className={trial ? 'sandbox-overlays recovery-trial' : 'sandbox-overlays'}>
    {trial && <div className="recovery-playback" data-paused={paused && !finished}>
      <div><strong>{finished ? 'Match ended' : paused ? 'Paused' : 'Running'}</strong> · {speed}×
        <div>{(tick / rate).toFixed(2)} s</div>
      </div>
      {!finished && toggle}
    </div>}
    <section className="sandbox-controls" aria-label="Local combat sandbox">
      <label htmlFor="scenario">Local combat sandbox</label>
      <select id="scenario" value={scenario} onChange={event => onScenario(event.target.value as CombatScenarioId)}>
        {(Object.keys(combatScenarios) as CombatScenarioId[]).map(id =>
          <option key={id} value={id}>{combatScenarios[id].label}</option>)}
      </select>
      <p className="muted">{combatScenarios[scenario].description}</p>
      <div className="sandbox-playback" aria-label="Simulation controls">
        {!trial && toggle}
        <label className="sandbox-speed">Speed
          <select value={speed} onChange={event => {
            const next = Number(event.target.value) as SandboxSpeed;
            clock.setSpeed(next, performance.now());
            setSpeed(next);
          }}>
            {SANDBOX_SPEEDS.map(value => <option key={value} value={value}>{value}×</option>)}
          </select>
        </label>
        <button disabled={!paused || finished} onClick={() => session.advanceSecond()}>Advance 1 second</button>
        {!trial && <span role="timer" aria-label="Simulation time">{(tick / rate).toFixed(2)} s</span>}
      </div>
      <label className="sandbox-reveal"><input type="checkbox" checked={reveal}
        onChange={event => setReveal(event.target.checked)} /> Reveal Battlefield</label>
      {tools}
      <label className="sandbox-reveal"><input type="checkbox" checked={diagnostics}
        onChange={event => { session.diagnostics = event.target.checked; setDiagnostics(session.diagnostics); }} />
        Range diagnostics</label>
      {diagnostics && <small>Select a ship · Solid maximum / dashed preferred · Size 0–5 · Target distance and damage %</small>}
      <div className="button-pair">
        <button onClick={restart}>Reset scenario</button>
        <button aria-expanded={showLog} onClick={() => setShowLog(!showLog)}>Combat event log</button>
      </div>
      {(scenario === 'reinforcementRoute' || scenario === 'forwardRally') && <button disabled={raidActive} onClick={() => {
        session.recoveryAction({ kind: 'blockade', enabled: !blocked });
        setBlocked(!blocked);
      }}>{blocked ? 'Open corridor' : 'Close corridor'}</button>}
      {(scenario === 'reinforcementRoute' || scenario === 'forwardRally') && <button disabled={blocked} onClick={() => {
        if (session.setSandboxRaid(!raidActive)) {
          setRaidActive(!raidActive);
          if (paused) session.advanceSecond();
        }
      }}>{raidActive ? 'Withdraw threats' : 'Deploy threats'}</button>}
      {(scenario === 'tradeRaid' || scenario === 'tradeBlockade') && <button disabled={finished || session.current.deposits.length === 0}
        onClick={() => { if (session.setSandboxRaid(!raidActive)) setRaidActive(!raidActive); }}>
        {raidActive ? 'Withdraw raiders' : 'Deploy raiders'}
      </button>}
      <a href="?">Leave sandbox</a>
    </section>
    {showEffects && <section className="sandbox-controls fx-lab" aria-label="Effects lab">
      <h3>Effects lab</h3>
      <div className="recovery-grid">
        <button disabled={!paused} onClick={()=>session.advanceTicks(1)}>Step 0.05 s</button>
        <button disabled={!paused} onClick={()=>session.advanceTicks(5)}>Step 0.25 s</button>
        {scenario === 'massDestruction' && [5,10,20].map(n=>
          <button key={n} disabled={active.length<n} onClick={()=>disable(active.slice(0,n).map(s=>s.id))}>Disable {n}</button>)}
        {scenario === 'effectsVisibility' && <button onClick={()=>session.recoveryAction({kind:'enemy-loss'})}>Disable enemy</button>}
        {!['effectsVisibility','massDestruction'].includes(scenario) && combatScenarios[scenario].setup.ships.slice(0,scenario==='retrieval'?3:6)
          .map((s,i)=> {
            const id = 'a-sandbox-'+(i+1);
            return s.owner==='a' && <button key={id} disabled={!active.some(a=>a.id===id)} onClick={()=>disable([id])}>
              Disable {units.get(s.unitId)?.name}</button>;
          })}
        {scenario === 'retrieval' && <button onClick={()=>disable(['a-sandbox-1','a-sandbox-2','a-sandbox-3'])}>Disable trio</button>}
      </div>
    </section>}
    {(scenario === 'wreckageVisibility' || scenario === 'effectsVisibility') && <div className="sandbox-controls button-pair">
      <button onClick={() => session.recoveryAction({ kind: 'picket', near: false })}>Withdraw sensor</button>
      <button onClick={() => session.recoveryAction({ kind: 'picket', near: true })}>Restore sensor</button>
    </div>}
    {showEffects && <EffectStats options={wrecks} />}
    {trial && <WreckStats session={session} options={wrecks} />}
    {trial && <RecoveryPanel capacityDrill={scenario === 'reinforcementOrders'} forward={scenario === 'forwardRally'} session={session} selection={selection} units={units} />}
    {inspected && unit && (
      <section className="sandbox-controls" aria-label="Enemy ship inspection">
        <div className="sandbox-heading"><h3>{unit.name}</h3><button onClick={closeInspection} aria-label="Close enemy inspection">×</button></div>
        <p>Hostile ship · Read-only</p>
        <p data-testid="enemy-hull">Hull {format(inspected.hull)} / {inspected.maxHull}</p>
        {weaponRange(unit) > 0
          ? <p>{unit.combat_value} damage per {catalog.balance.combat_interval_s}s · range {weaponRange(unit)} · fires every {weaponPeriod(unit, rate) / rate}s</p>
          : <p>Unarmed</p>}
        <p>Sensors {sensorRange(unit)}{unit.last_stand_damage > 0 &&
          ` · Last Stand ${unit.last_stand_damage} in a ${unit.last_stand_radius}-unit radius`}</p>
      </section>
    )}
    {showLog && (
      <section className="sandbox-controls" aria-label="Combat log entries">
        {entries.length === 0 ? <p className="muted">No combat events yet.</p> :
          <ol className="combat-log" tabIndex={0} aria-label="Combat history">
            {[...entries].reverse().map(entry => (
              <li key={entry.id}><time>{(entry.tick / rate).toFixed(2)} s</time><div><CombatEvent entry={entry} name={name} /></div></li>
            ))}
          </ol>}
      </section>
    )}
  </div>;
}

function WreckStats({ session, options }: { session: BattlefieldSession; options: import('./wreckage').WreckOptions }) {
  const [open,setOpen] = useState(false);
  const [stats,setStats] = useState('');
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      const data = document.querySelector<HTMLElement>('.frontier')?.dataset;
      setStats('Rendered ' + data?.wrecks + ' · ' + data?.renderer);
    },250);
    return () => clearInterval(timer);
  }, [open]);
  const v = session.current;
  const job = v.recovery.find(j => j.shipId+'@'+j.orderedTick === options.selected);
  return <details className="sandbox-controls" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Wreckage diagnostics</summary>
    {open && <p>Friendly {v.disabledShips.length} · Visible enemy {v.enemyWreckage.length}<br/>
      {stats} · {options.quality}<br/>Inspection {options.selected ?? 'none'} · {job?.blocked ?? job?.state}</p>}
  </details>;
}

function EffectStats({ options }: { options: import('./wreckage').WreckOptions }) {
  const [open,setOpen] = useState(false);
  const [text,setText] = useState('');
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      const data = document.querySelector<HTMLElement>('.frontier')?.dataset;
      if (!data?.fx) return;
      const [seq,detail,fragments,sparks,arcs,retrieval,lights,simple] = data.fx.split(',');
      const distance = Number(data.cameraDistance);
      const far = !options.cinematic && distance>3300;
      const quality = data.renderer==='fallback' && options.quality==='high' ? 'medium' : options.quality;
      const max = limits(quality,options.still,far);
      setText([
        data.paintFps + ' FPS · ' + quality + ' · ' + (far?'Strategic':options.cinematic || distance<1050?'Cinematic':'Command'),
        'Sequences '+seq+'/'+max.sequences+' · Detailed '+detail+'/'+max.detailed,
        'Fragments '+fragments+'/'+max.fragments+' · Particles '+sparks+'/'+max.sparks,
        'Retrievals '+retrieval+'/'+max.retrievals+' · Arcs '+arcs+'/'+max.arcs,
        'Local glows '+lights+'/'+max.lights+' · Dynamic lights 0',
        'Simplified '+simple,
      ].join('\n'));
    },200);
    return () => clearInterval(timer);
  },[open,options.quality,options.still,options.cinematic]);
  return <details className="sandbox-controls" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Effects diagnostics</summary>
    {open && <p style={{whiteSpace:'pre-line'}}>{text}</p>}
  </details>;
}

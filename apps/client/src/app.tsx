import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { FORMATIONS, FORMATION_NAMES } from '@star-realms/protocol';
import type { Formation, Point } from '@star-realms/protocol';
import { getBattlefield, loadCatalog } from '@star-realms/simulation';
import type { Catalog } from '@star-realms/simulation';
import { BattlefieldCamera, ZOOM_LEVELS } from './camera';
import type { ZoomLevel } from './camera';
import type { FieldActions, TouchMode } from './controls';
import { HudTools } from './hud';
import type { PanelId } from './hud';
import { TradeRow } from './market';
import { BattlefieldSession } from './session';

const FrontierScene = lazy(() => import('./scene'));
const catalogResult = loadCatalog();

function timeLabel(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
}

function LocalBattlefield({ catalog }: { catalog: Catalog }) {
  const field = useMemo(() => getBattlefield(catalog.map), [catalog]);
  const [stress] = useState(() => import.meta.env.DEV && new URLSearchParams(location.search).get('stress') === '1');
  const [session] = useState(() => new BattlefieldSession(catalog, stress));
  const [camera] = useState(() => new BattlefieldCamera(field.width, field.height, field.homeworlds.find(home => home.id === 'a')!));
  const view = useSyncExternalStore(session.subscribe, session.snapshot);
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const [fleetId, setFleetId] = useState('');
  const [activeFleetId, setActiveFleetId] = useState('');
  const [fleetName, setFleetName] = useState('');
  const [formation, setFormation] = useState<Formation>('balanced');
  const [touchMode, setTouchMode] = useState<TouchMode>('pan');
  const [panel, setPanel] = useState<PanelId | null>(null);
  const [cinematic, setCinematic] = useState(false);
  const [developmentVisibility, setDevelopmentVisibility] = useState(stress);
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce), (pointer: coarse)').matches);
  const activeFleet = view.fleets.find(fleet => fleet.id === activeFleetId);
  const referenceFleet = view.fleets.find(fleet => fleet.id === fleetId);
  const actualSelection = activeFleet?.shipIds ?? selectedIds;
  const selected = useMemo(() => new Set(actualSelection), [actualSelection]);
  const selectedShips = view.ships.filter(ship => selected.has(ship.id));
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => session.advance(performance.now()), session.period);
    return () => window.clearInterval(timer);
  }, [session]);

  function select(ids: readonly string[], additive: boolean) {
    setActiveFleetId('');
    if (!additive) { setSelectedIds(ids); return; }
    const next = new Set(actualSelection);
    for (const id of ids) {
      if (!next.delete(id)) next.add(id);
    }
    setSelectedIds([...next]);
  }

  function move(target: Point) {
    if (!actualSelection.length || cinematic) return;
    setNotice('');
    if (activeFleet) session.enqueue({ type: 'move-fleet', fleetId: activeFleet.id, target });
    else session.enqueue({ type: 'move', shipIds: [...actualSelection], formation, target });
    if (touchMode === 'move') setTouchMode('pan');
  }

  function cancel() {
    if (cinematic) setCinematic(false);
    else if (panel) setPanel(null);
    else {
      setTouchMode('pan');
      select([], false);
    }
  }

  const actions: FieldActions = {
    selected,
    touchMode,
    select: (ids, additive) => { if (!cinematic) select(ids, additive); },
    move,
    assignGroup: group => {
      if (!actualSelection.length) return;
      session.enqueue({ type: 'assign-group', group, shipIds: [...actualSelection] });
      setNotice(`Control group ${group} assigned`);
    },
    recallGroup: group => {
      const ids = session.current.controlGroups[group];
      if (ids) {
        select(ids, false);
        setNotice(`Control group ${group} selected`);
      }
    },
    cancel,
  };

  function setZoom(level: ZoomLevel) { camera.setPreset(level); }
  const activeFormation = activeFleet?.formation ?? formation;
  const units = useMemo(() => new Map(catalog.units.map(unit => [unit.id, unit])), [catalog]);
  const counts = new Map<string, number>();
  for (const ship of selectedShips) counts.set(ship.unitId, (counts.get(ship.unitId) ?? 0) + 1);
  const tradeSelection = selectedShips.filter(ship => (units.get(ship.unitId)?.trade_value ?? 0) > 0);
  const inspected = selectedShips.length === 1 ? selectedShips[0] : undefined;
  const lastDeposit = view.deposits.at(-1);
  const deposited = lastDeposit && view.tick - lastDeposit.tick < view.tickRate * 2
    ? view.deposits.filter(deposit => deposit.tick === lastDeposit.tick).reduce((sum, deposit) => sum + deposit.amount, 0) : 0;

  return (
    <main className="shell">
      <Suspense fallback={<div className="frontier" aria-busy="true" />}>
        <FrontierScene field={field} camera={camera} session={session} actions={actions}
          reduced={reduced} cinematic={cinematic} leaveCinematic={() => setCinematic(false)}>
          {!cinematic && (
            <>
              <header className="field-top">
                <div className="brand"><span className="brand-mark" aria-hidden="true">✦</span><h1>Star Realms <span>RTS</span></h1></div>
                <dl className="resources" aria-label="Match resources">
                  <div><dt>Trade</dt><dd data-testid="trade-balance">{view.own.trade}</dd></div>
                  <div><dt>Authority</dt><dd>{view.own.authority}</dd></div>
                  <div><dt>Active capacity</dt><dd>{view.activeCapacity} / {view.own.capacity}</dd></div>
                  <div><dt>Contracted capacity</dt><dd>{view.contractedCapacity} / {view.own.capacity}</dd></div>
                  <div><dt>Match time</dt><dd>{timeLabel(view.tick / view.tickRate)}</dd></div>
                </dl>
              </header>
              <HudTools active={panel} onChange={setPanel}>
                {panel === 'fleet' && (
                  <>
                    <section className="command-section" aria-label="Selection">
                      <h3>{activeFleet?.name ?? 'Selection'}</h3>
                      <p className="muted">
                        {selectedShips.length
                          ? [...counts].map(([id, count]) => `${count} ${units.get(id)?.name ?? id}${count === 1 ? '' : 's'}`).join(' · ')
                          : 'Select ships on the battlefield.'}
                      </p>
                      {selectedShips[0] && (
                        <p className="coordinates">
                          <span data-testid="ship-position">{Math.round(selectedShips[0].x)}, {Math.round(selectedShips[0].y)}</span>
                          <span>{selectedShips.some(ship => ship.moving) ? 'Underway' : 'Holding'}</span>
                        </p>
                      )}
                      {inspected && tradeSelection.length === 1 && (
                        <p className="muted" aria-label="Ship trade details">
                          {inspected.activity === 'outbound' ? 'Outbound to the safe moon' : inspected.activity === 'loading' ? 'Loading at the safe moon' :
                            inspected.activity === 'returning' ? 'Returning home' : 'Manual control'}
                          {' · '}{inspected.cargo} onboard · {(units.get(inspected.unitId)?.trade_value ?? 0) * catalog.balance.ship_trade_multiplier * catalog.balance.route_yield_multipliers.moon} Trade per return
                        </p>
                      )}
                      <div className="button-pair">
                        <button onClick={() => select(view.ships.map(ship => ship.id), false)}>Select all</button>
                        <button disabled={!selectedShips.length} onClick={() => select([], false)}>Clear</button>
                      </div>
                      {tradeSelection.length > 0 && (
                        <div className="button-pair">
                          {[true, false].map(enabled => (
                            <button key={String(enabled)} onClick={() => {
                              setNotice('');
                              session.enqueue({ type: 'trade', shipIds: tradeSelection.map(ship => ship.id), enabled });
                            }}>{enabled ? 'Resume auto trade' : 'Pause auto trade'}</button>
                          ))}
                        </div>
                      )}
                    </section>
                    <section className="command-section" aria-label="Touch commands">
                      <h3>Battlefield input</h3>
                      <div className="touch-modes">
                        <button aria-pressed={touchMode === 'pan'} onClick={() => setTouchMode('pan')}>Pan</button>
                        <button aria-pressed={touchMode === 'select'} onClick={() => {
                          setTouchMode('select');
                          setPanel(null);
                        }}>Multi-select</button>
                        <button aria-pressed={touchMode === 'move'} disabled={!selectedShips.length} onClick={() => {
                          setTouchMode('move');
                          setPanel(null);
                        }}>Tap move</button>
                      </div>
                    </section>
                    <section className="command-section" aria-label="Named fleet management">
                      <label htmlFor="fleet">Named fleets</label>
                      <select id="fleet" value={fleetId} onChange={event => {
                        const id = event.target.value;
                        setFleetId(id);
                        setActiveFleetId(id);
                        setSelectedIds([]);
                      }}>
                        <option value="">Choose a fleet</option>
                        {view.fleets.map(fleet => <option key={fleet.id} value={fleet.id}>{fleet.name} ({fleet.shipIds.length})</option>)}
                      </select>
                      <form className="fleet-form" onSubmit={event => {
                        event.preventDefault();
                        if (!fleetName.trim() || !actualSelection.length) return;
                        session.enqueue({ type: 'create-fleet', name: fleetName, shipIds: [...actualSelection], formation: activeFormation });
                        setFleetName('');
                        setNotice('');
                      }}>
                        <input aria-label="New fleet name" placeholder="New fleet name" maxLength={32} value={fleetName} onChange={event => setFleetName(event.target.value)} />
                        <button disabled={!selectedShips.length || !fleetName.trim()}>Create</button>
                      </form>
                      {referenceFleet && (
                        <div className="button-pair">
                          <button disabled={!referenceFleet.shipIds.length} onClick={() => setActiveFleetId(referenceFleet.id)}>Select fleet</button>
                          <button disabled={!selectedShips.length} onClick={() => {
                            session.enqueue({ type: 'fleet-members', action: 'add', fleetId, shipIds: [...actualSelection] });
                            setNotice('');
                          }}>Add selected</button>
                          <button disabled={!selectedShips.length} onClick={() => {
                            session.enqueue({ type: 'fleet-members', action: 'remove', fleetId, shipIds: [...actualSelection] });
                            setNotice('');
                          }}>Remove selected</button>
                        </div>
                      )}
                      {Object.keys(view.controlGroups).length > 0 && (
                        <div className="control-groups" aria-label="Control groups">
                          {Object.keys(view.controlGroups).map(group => <button key={group} onClick={() => actions.recallGroup(Number(group))}>{group}</button>)}
                        </div>
                      )}
                    </section>
                  </>
                )}
                {panel === 'formation' && (
                  <div className="command-section formation-options" aria-label="Formation choices">
                    {FORMATIONS.map(next => (
                      <button key={next} type="button" aria-pressed={activeFormation === next} onClick={() => {
                        if (activeFleet) session.enqueue({ type: 'fleet-formation', fleetId: activeFleet.id, formation: next });
                        else {
                          setFormation(next);
                          if (actualSelection.length > 1) {
                            session.enqueue({ type: 'formation', shipIds: [...actualSelection], formation: next });
                          }
                        }
                      }}>{FORMATION_NAMES[next]}</button>
                    ))}
                  </div>
                )}
                {panel === 'camera' && (
                  <div className="command-section">
                    <div className="button-pair">
                      {(Object.keys(ZOOM_LEVELS) as ZoomLevel[]).map(level => (
                        <button key={level} onClick={() => setZoom(level)}>{level[0]!.toUpperCase() + level.slice(1)}</button>
                      ))}
                    </div>
                    <div className="button-pair">
                      <button onClick={() => camera.returnHome()}>Homeworld</button>
                      <button onClick={() => { setPanel(null); setCinematic(true); }}>Hide HUD</button>
                    </div>
                  </div>
                )}
                {panel === 'settings' && (
                  <div className="command-section">
                    <label className="check"><input type="checkbox" checked={reduced} onChange={event => setReduced(event.target.checked)} /> Reduced graphics</label>
                    {import.meta.env.DEV && (
                      <label className="check"><input type="checkbox" checked={developmentVisibility} onChange={event => {
                        setDevelopmentVisibility(event.target.checked);
                        session.setDevelopmentVisibility(event.target.checked);
                      }} /> Show both sides (local dev)</label>
                    )}
                    <p className="muted">WASD or middle drag to pan. Scroll to zoom. Q/E rotates. Alt + middle drag tilts. Right-click to move.</p>
                    <p className="muted">Click or drag to select. Shift-click toggles. Ctrl + number assigns a group. Home resets the camera.</p>
                    <button onClick={() => { setNotice(''); session.enqueue({ type: 'probe' }); }}>Run simulation probe</button>
                    <p className="muted" data-testid="simulation-tick">{view.tick}</p>
                    <p className="muted">Catalog validated · {catalog.units.length} designs · {catalog.finiteQuantity} market cards</p>
                  </div>
                )}
              </HudTools>
              <div className="field-readout">
                {deposited > 0 && <p className="deposit-notice" aria-live="polite">+{deposited} Trade deposited</p>}
                {view.deployments.length > 0 && (
                  <section className="deployment-queue" aria-label="Deployment queue">
                    <h3>Deployment queue</h3>
                    {view.deployments.slice(0, 3).map(order => {
                      const name = units.get(order.unitId)?.name ?? order.unitId;
                      const duration = Math.max(1, order.readyTick - order.orderedTick);
                      const seconds = Math.ceil(Math.max(0, order.readyTick - view.tick) / view.tickRate);
                      return (
                        <div key={order.shipId}>
                          <span>{name}</span> <span>{seconds ? `${seconds}s` : 'Waiting for a berth'}</span>
                          <progress aria-label={`${name} deployment`} max={duration} value={Math.min(duration, view.tick - order.orderedTick)} />
                        </div>
                      );
                    })}
                    {view.deployments.length > 3 && <p>+{view.deployments.length - 3} more</p>}
                  </section>
                )}
                <p className="selection-readout"><strong data-testid="selected-count">{selectedShips.length}</strong> selected</p>
                {touchMode !== 'pan' && <p>{touchMode === 'move' ? 'Tap a destination' : 'Tap ships to toggle selection'}</p>}
                {(notice || session.status) && <p role="status">{notice || session.status}</p>}
              </div>
            </>
          )}
        </FrontierScene>
      </Suspense>
      {!cinematic && <TradeRow view={view} catalog={catalog} buy={offerId => {
        setNotice('');
        session.enqueue({ type: 'purchase', offerId });
      }} />}
    </main>
  );
}

export function App() {
  if (catalogResult.success) return <LocalBattlefield catalog={catalogResult.data} />;
  return <main className="shell" role="alert"><h1>Catalog validation failed</h1>
    <ul>{catalogResult.error.issues.map((issue, index) => <li key={index}>{issue.path.join('.')}: {issue.message}</li>)}</ul>
  </main>;
}

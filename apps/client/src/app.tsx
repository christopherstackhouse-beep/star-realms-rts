import { FleetTools,type Placement } from './fleet-tools';
import { labMode } from '@star-realms/simulation';
import {readScale} from './frame-samples';
import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { reinforcementMode, FORMATIONS, FORMATION_NAMES, STANCES, TARGET_PRIORITIES } from '@star-realms/protocol';
import type { Formation, Point, Stance, TargetPriority, CombatOrder } from '@star-realms/protocol';
import { combatScenarios, getBattlefield, loadCatalog } from '@star-realms/simulation';
import type { Catalog, CombatScenarioId } from '@star-realms/simulation';
import { BattlefieldCamera, ZOOM_LEVELS } from './camera';
import type { ZoomLevel } from './camera';
import type { FieldActions, TouchMode } from './controls';
import { RecoveryRoster } from './recovery-roster';
import { HudTools } from './hud';
import type { PanelId } from './hud';
import { TradeRow } from './market';
import { BattlefieldSession } from './session';
import { SandboxPanel } from './sandbox-panel';

import { hulls, pose } from './wreckage';
import type { Quality, WreckOptions } from './wreckage';
import { WreckInspection } from './wreck-inspection';

function preference(key: string, fallback: string) {
  try { return localStorage.getItem('frontier.' + key) ?? fallback; } catch { return fallback; }
}
const FrontierScene = lazy(() => import('./scene'));
const catalogResult = loadCatalog();

function timeLabel(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
}

const attackModes = [
  ['attack', 'Attack'], ['attack-move', 'Attack-move'], ['defend', 'Defend'], ['escort', 'Escort'], ['retreat', 'Retreat'],
] as const;
const stanceLabel: Record<Stance, string> = { aggressive: 'Aggressive', defensive: 'Defensive', hold: 'Hold Position' };
const priorityLabel: Record<TargetPriority, string> = { balanced: 'Balanced', ships: 'Ships', structures: 'Structures' };

function LocalBattlefield({ catalog, scenario, onScenario, restart }: {
  catalog: Catalog;
  scenario: CombatScenarioId | null;
  onScenario(value: CombatScenarioId): void;
  restart(): void;
}) {
  const field = useMemo(() => getBattlefield(catalog.map), [catalog]);
  const [stress] = useState(() => import.meta.env.DEV && new URLSearchParams(location.search).get('stress') === '1');
  const [session] = useState(() => new BattlefieldSession(catalog, stress && !scenario, scenario));
  const mode = labMode(scenario);
  const [camera] = useState(() => {
    const rig = new BattlefieldCamera(field.width, field.height, field.homeworlds.find(home => home.id === 'a')!);
    if (scenario) {
      rig.setPreset(['capitalDestruction','factionEffects','destructionScale','lastStandEffects'].includes(scenario) ? 'cinematic' :
        mode || scenario === 'ranges' || scenario === 'harassment' || 'recovery' in combatScenarios[scenario].setup ? 'command' : 'cinematic');
      rig.focus(combatScenarios[scenario].focus);
      rig.update(1);
    }
    return rig;
  });
  const view = useSyncExternalStore(session.subscribe, session.snapshot);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [reveal, setReveal] = useState(session.revealed);
  const [inspectedEnemyId, setInspectedEnemyId] = useState<string | null>(null);
  const inspectedEnemy = scenario && inspectedEnemyId
    ? session.ships.find(ship => ship.id === inspectedEnemyId && ship.owner !== view.playerId) : undefined;
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const [managedId, setManagedId] = useState('');
  const [initialFleet, setInitialFleet] = useState(view.fleets[0]?.id);
  const [stageOnPlacement, setStageOnPlacement] = useState(false);
  const [homeSelected, setHomeSelected] = useState(false);
  const [rallyFleet, setRallyFleet] = useState('');
  function place(id = '', stage = false) {
    setStageOnPlacement(stage);
    setRallyFleet(id);
    if (!id) select([], false);
    setHomeSelected(!id);
    setNotice('');
    setTouchMode('rally');
    setPanel(null);
  }
  const [activeFleetId, setActiveFleetId] = useState('');
  const [fleetName, setFleetName] = useState('');
  const [formation, setFormation] = useState<Formation>('balanced');
  const [touchMode, setTouchMode] = useState<TouchMode>('pan');
  const [panel, setPanel] = useState<PanelId | null>(null);
  const [cinematic, setCinematic] = useState(false);
  const [developmentVisibility, setDevelopmentVisibility] = useState(stress);
  const [reduced, setReduced] = useState(() => preference('reduced', String(window.matchMedia('(prefers-reduced-motion: reduce), (pointer: coarse)').matches)) === 'true');
  const [symbols, setSymbols] = useState(() => preference('symbols','true') === 'true');
  const [still, setStill] = useState(() => preference('still', String(window.matchMedia('(prefers-reduced-motion: reduce)').matches)) === 'true');
  const [monitor,setMonitor]=useState(()=>new URLSearchParams(location.search).get('performance')==='1');
  const [modelScale,setModelScale]=useState(()=>readScale(preference('modelScale','1')));
  const [fullModels,setFullModels]=useState(()=>preference('fullModels','false')==='true');
  useEffect(()=>{
    function toggle(event:KeyboardEvent){
      if(event.key!=='F3')return;
      event.preventDefault();
      if(!event.repeat)setMonitor(value=>!value);
    }
    window.addEventListener('keydown',toggle);
    return ()=>window.removeEventListener('keydown',toggle);
  },[]);
  const [quality, setQuality] = useState<Quality>(() => {
    const q = preference('quality','high');
    return q === 'low' || q === 'medium' ? q : 'high';
  });
  useEffect(() => {
    try {
      for (const [key,value] of Object.entries({ symbols, still, quality, reduced, modelScale, fullModels })) localStorage.setItem('frontier.'+key,String(value));
    } catch { /* Preferences remain available for this session. */ }
  }, [symbols,still,quality,reduced,modelScale,fullModels]);
  const [wreck, setWreck] = useState<string | null>(null);
  const units = useMemo(() => new Map(catalog.units.map(unit => [unit.id, unit])), [catalog]);
  const losses = useMemo(() => hulls(view,units), [view,units]);
  const detail = wreck && losses.find(h => h.key === wreck);
  useEffect(() => { if (wreck && !detail) setWreck(null); }, [wreck,detail]);
  const activeFleet = view.fleets.find(fleet => fleet.id === activeFleetId);
  const requestedSelection = useMemo(() => new Set(activeFleet?.shipIds ?? selectedIds), [activeFleet, selectedIds]);
  const friendly = view.ships.filter(ship => ship.owner === view.playerId);
  const selectedShips = friendly.filter(ship => requestedSelection.has(ship.id));
  const actualSelection = selectedShips.map(ship => ship.id);
  const selected = new Set(inspectedEnemy ? [inspectedEnemy.id] : actualSelection);
  // Inferred membership only scopes reinforcement settings. Movement uses activeFleet or actualSelection.
  const contextFleet = activeFleet ?? view.fleets.find(f => actualSelection.length
    ? actualSelection.every(id => f.shipIds.includes(id)) : f.id === initialFleet);
  // Keep the explicit membership edit target separate from the contextual controls.
  const managed = view.fleets.find(f => f.id === managedId);
  const fleetId = contextFleet?.id ?? '';
  useEffect(() => {
    if (panel === 'fleet' && fleetId) document.getElementById('hud-panel')?.scrollTo(0, 0);
  }, [fleetId, panel, activeFleetId]);
  const stagingTrial = scenario === 'forwardRally' || scenario === 'reinforcementOrders' || scenario === 'rallyPoints';
  const stance = activeFleet?.stance ?? selectedShips[0]?.stance ?? 'defensive';
  const priority = activeFleet?.priority ?? selectedShips[0]?.priority ?? 'balanced';
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (homeSelected && panel === 'fleet') document.getElementById('home-orders')?.scrollIntoView({ block: 'nearest' });
  }, [homeSelected, panel]);

  useEffect(() => {
    const timer = window.setInterval(() => session.update(performance.now()), session.sandboxClock ? session.period / 2 : session.period);
    return () => window.clearInterval(timer);
  }, [session]);

  function select(ids: readonly string[], additive: boolean) {
    setWreck(null);
    setInspectedEnemyId(null);
    setHomeSelected(false);
    setInitialFleet(undefined);
    if (!ids.length && !additive) setManagedId('');
    setActiveFleetId('');
    if (!additive) { setSelectedIds(ids); return; }
    const next = new Set(actualSelection);
    for (const id of ids) {
      if (!next.delete(id)) next.add(id);
    }
    setSelectedIds([...next]);
  }

  function combatOrder(order: CombatOrder) {
    if (!actualSelection.length || view.outcome !== 'playing') return;
    setNotice('');
    session.enqueue({ type: 'combat', shipIds: actualSelection, order });
  }

  function move(target: Point, targetId?: string) {
    if (touchMode === 'rally' && !cinematic) {
      session.enqueue(rallyFleet ? { type: 'fleet-rally', fleetId: rallyFleet, target, ...(stageOnPlacement ? { stage: true as const } : {}) } : { type: 'home-rally', target });
      setNotice('');
      setTouchMode('pan');
      return;
    }
    if ((!actualSelection.length && !activeFleet) || cinematic || view.outcome !== 'playing') return;
    if (touchMode === 'attack' || touchMode === 'escort') {
      if (!targetId) {
        setNotice(touchMode === 'attack' ? 'Choose a visible hostile ship or homeworld.' : 'Choose a friendly ship to escort.');
        return;
      }
      combatOrder({ kind: touchMode, targetId });
    } else if (touchMode === 'attack-move' || touchMode === 'defend') {
      combatOrder({ kind: touchMode, target, formation: activeFleet?.formation ?? formation });
    } else if (touchMode === 'retreat') {
      combatOrder({ kind: 'retreat', target });
    } else {
      setNotice('');
      if (activeFleet) session.enqueue({ type: 'move-fleet', fleetId: activeFleet.id, target });
      else session.enqueue({ type: 'move', shipIds: actualSelection, formation, target });
    }
    setTouchMode('pan');
  }

  function changeTactics(nextStance: Stance, nextPriority: TargetPriority) {
    const values = { stance: nextStance, priority: nextPriority };
    if (activeFleet) session.enqueue({ type: 'fleet-tactics', fleetId: activeFleet.id, ...values });
    else if (actualSelection.length) session.enqueue({ type: 'tactics', shipIds: actualSelection, ...values });
    setNotice('');
  }

  function cancel() {
    if (placement) {
      setPlacement(null);
      return;
    }
    if (cinematic) setCinematic(false);
    else if (detail) setWreck(null);
    else if (touchMode === 'rally') setTouchMode('pan');
    else if (panel) setPanel(null);
    else {
      setTouchMode('pan');
      select([], false);
    }
  }

  const wrecks: WreckOptions = {
    units, cinematic, symbols, still, quality: reduced ? 'low' : quality, selected: wreck, roster: panel === 'recovery',
    inspect(key) {
      select([],false);
      setPanel(null);
      setWreck(key);
    },
  };
  const actions: FieldActions = {
    placeShip: placement
      ? (point) => {
          const ok = session.editFleet({ ...placement, point });
          setPlacement(null);
          setNotice(ok ? 'Fleet updated' : 'No free berth or ship limit reached');
        }
      : null,
    wrecks,
    selected,
    touchMode,
    home: () => {
      if (cinematic) return;
      select([], false);
      setHomeSelected(true);
      setPanel('fleet');
    },
    marker: cinematic ? null : homeSelected ? view.homeRally : (contextFleet?.rally ?? null),
    trainingFlags:
      !cinematic && stagingTrial
        ? { home: view.homeRally, fleet: (contextFleet ?? view.fleets[0])?.rally ?? null }
        : null,
    canInspectEnemy: scenario !== null,
    inspect: (id) => {
      if (cinematic || !scenario) return;
      select([], false);
      setInspectedEnemyId(id);
    },
    select: (ids, additive) => {
      if (!cinematic) select(ids, additive);
    },
    move,
    assignGroup: (group) => {
      if (!actualSelection.length) return;
      session.enqueue({ type: 'assign-group', group, shipIds: [...actualSelection] });
      setNotice(`Control group ${group} assigned`);
    },
    recallGroup: (group) => {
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
          monitor={monitor} closeMonitor={()=>setMonitor(false)} modelScale={modelScale} fullModels={fullModels}
          reduced={reduced} cinematic={cinematic} leaveCinematic={() => setCinematic(false)}>
          {!cinematic && (
            <>
              <header className="field-top">
                <div className="brand"><span className="brand-mark" aria-hidden="true">✦</span><h1>Star Realms <span>RTS</span></h1></div>
                <dl className="resources" aria-label="Match resources">
                  <div><dt>Trade</dt><dd data-testid="trade-balance">{view.own.trade}</dd></div>
                  <div><dt>Authority</dt><dd>{view.own.authority}</dd></div>
                  <div className={view.contractedCapacity > view.own.capacity ? 'capacity-warning' : ''}>
                    <dt>Active capacity</dt><dd><button className="capacity-link" aria-label="Fleet capacity details"
                      onClick={() => setPanel(panel === 'recovery' ? null : 'recovery')}>{view.activeCapacity} / {view.own.capacity}</button></dd>
                  </div>
                  <div className={view.contractedCapacity > view.own.capacity ? 'capacity-warning' : ''}><dt>Contracted capacity</dt><dd>{view.contractedCapacity} / {view.own.capacity}</dd></div>
                  <div><dt>Match time</dt><dd>{timeLabel(view.tick / view.tickRate)}</dd></div>
                </dl>
              </header>
              {touchMode === 'rally' && <div className="cancel-rally">
                {stageOnPlacement && <span role="status">Fleet rally point required. Tap open ground to set it and enable staging.</span>}
                <button onClick={cancel}>Cancel rally placement</button>
              </div>}
              {detail && <WreckInspection hull={detail} view={view} close={() => setWreck(null)} locate={() => {
                setPanel('recovery');
                requestAnimationFrame(() => document.querySelector('.repair-entry[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' }));
              }} />}
              <HudTools active={panel} onChange={next => { setWreck(null); setPanel(next); }} badge={view.recovery.filter(j => j.state !== 'pending').length}>
                {panel === 'recovery' && <RecoveryRoster view={view} units={units} camera={camera}
                  focused={detail ? detail.job?.shipId : undefined} locate={id => {
                    const h = losses.find(item => item.job?.shipId === id);
                    select([],false);
                    setWreck(h?.key ?? null);
                    if (h) camera.focus(pose(h,view,wrecks,camera));
                  }} />}
                {panel === 'fleet' && (
                  <>
                    {contextFleet && <section className="command-section dispatch" aria-label="Fleet reinforcements">
                      <label htmlFor="standing-orders"><strong>{contextFleet.name} · Reinforcement Orders</strong></label>
                      {actualSelection.length > 0 && actualSelection.length < contextFleet.shipIds.length &&
                        <small>{actualSelection.length} selected · Settings apply to the entire fleet</small>}
                      <select id="standing-orders" aria-label="Reinforcement Orders" aria-describedby="standing-help" value={contextFleet.mode} onChange={event => {
                        const result = reinforcementMode.safeParse(event.target.value);
                        if (!result.success) return;
                        if (result.data === 'fleet' && !contextFleet.rally) place(contextFleet.id, true);
                        else session.enqueue({ type: 'reinforcement', fleetId: contextFleet.id, mode: result.data });
                      }}>
                        <option value="rejoin">Rejoin Fleet</option>
                        <option value="fleet">Rally at Fleet Point</option>
                        <option value="home">Rally at Homeworld</option>
                      </select>
                      <small id="standing-help">Determines where ships go after completing repairs. Ships already deployed retain their current orders.</small>
                      {!contextFleet.rally && (contextFleet.mode === 'fleet' || view.reinforcements.some(j =>
                        j.assignment === 'fleet' && contextFleet.shipIds.includes(j.shipId))) &&
                        <small>Fleet point unavailable. Assigned ships use home until a replacement is set.</small>}
                      <div className="dispatch-actions">
                        <button onClick={() => place(contextFleet.id)}>Set Fleet Rally Point</button>
                        {contextFleet.rally && <button onClick={() =>
                          session.enqueue({ type: 'clear-rally', fleetId: contextFleet.id })}>Clear Fleet Rally Point</button>}
                      </div>
                    </section>}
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
                      {inspected && (
                        <p className="muted" data-testid="ship-hull">
                          Hull {Number(inspected.hull.toFixed(2))} / {inspected.maxHull} · {inspected.engagement ? 'Engaging' : stanceLabel[inspected.stance]}
                        </p>
                      )}
                      {inspected && tradeSelection.length === 1 && (
                        <p className="muted" aria-label="Ship trade details">
                          {inspected.activity === 'outbound' ? 'Outbound to the safe moon' : inspected.activity === 'loading' ? 'Loading at the safe moon' :
                            inspected.activity === 'returning' ? 'Returning home' : inspected.activity === 'evading' ? 'Returning to safety' :
                              inspected.activity === 'blockaded' ? 'Trade suspended' : inspected.activity === 'rerouting' ? 'Rerouting trade' :
                              inspected.activity === 'emergency' ? 'Emergency evasion' : inspected.activity === 'trapped' ? 'Trapped · checking escape routes' : 'Manual control'}
                          {' · '}{inspected.cargo} onboard · {(units.get(inspected.unitId)?.trade_value ?? 0) * catalog.balance.ship_trade_multiplier * catalog.balance.route_yield_multipliers.moon} Trade per return
                        </p>
                      )}
                      <div className="button-pair">
                        <button onClick={() => select(friendly.map(ship => ship.id), false)}>Select all</button>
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
                        <button aria-pressed={touchMode === 'move'} disabled={!selectedShips.length && !activeFleet?.shipIds.length} onClick={() => {
                          setTouchMode('move');
                          setPanel(null);
                        }}>Tap move</button>
                      </div>
                    </section>
                    <section className="command-section" aria-label="Combat orders">
                      <h3>Combat orders</h3>
                      <div className="button-pair">
                        {attackModes.map(([mode, label]) => (
                          <button key={mode} disabled={!selectedShips.length || view.outcome !== 'playing'}
                            aria-pressed={touchMode === mode} onClick={() => { setTouchMode(mode); setPanel(null); }}>{label}</button>
                        ))}
                        <button disabled={!selectedShips.length} onClick={() => combatOrder({ kind: 'hold' })}>Hold position</button>
                      </div>
                      <label htmlFor="stance">Engagement stance</label>
                      <select id="stance" value={stance} disabled={!selectedShips.length}
                        onChange={event => changeTactics(event.target.value as Stance, priority)}>
                        {STANCES.map(value => <option key={value} value={value}>{stanceLabel[value]}</option>)}
                      </select>
                      <label htmlFor="priority">Targeting priority</label>
                      <select id="priority" value={priority} disabled={!selectedShips.length}
                        onChange={event => changeTactics(stance, event.target.value as TargetPriority)}>
                        {TARGET_PRIORITIES.map(value => <option key={value} value={value}>{priorityLabel[value]}</option>)}
                      </select>
                      <p className="muted">Disabled ships: {view.disabledShips.length}</p>
                    </section>
                    <section id="home-orders" className="command-section" aria-label="Homeworld orders">
                      <button aria-pressed={homeSelected} onClick={actions.home}>Select homeworld</button>
                      <div className="button-pair">
                        <button onClick={() => place()}>Set Rally Point</button>
                        <button disabled={!view.customRally} onClick={() => session.enqueue({ type: 'reset-rally' })}>Reset Rally Point</button>
                      </div>
                    </section>
                    <section className="command-section" aria-label="Named fleet management">
                      <label htmlFor="fleet">Named fleets</label>
                      <select id="fleet" value={fleetId} onChange={event => {
                        const id = event.target.value;
                        setInspectedEnemyId(null);
                        setHomeSelected(false);
                        setInitialFleet(undefined);
                        setManagedId(id);
                        setActiveFleetId(id);
                        setSelectedIds([]);
                      }}>
                        <option value="">Choose a fleet</option>
                        {view.fleets.map(fleet => <option key={fleet.id} value={fleet.id}>{fleet.name} ({fleet.shipIds.length})</option>)}
                      </select>
                      {managed && managed !== contextFleet && actualSelection.length > 0 &&
                        <button onClick={() => session.enqueue({ type: 'fleet-members', action: 'add',
                          fleetId: managed.id, shipIds: actualSelection })}>Add selected to {managed.name}</button>}
                      {contextFleet && <>
                        <button onClick={() => {
                          session.enqueue({ type: 'disband', fleetId });
                          setManagedId('');
                          select([], false);
                        }}>Disband {contextFleet.name}</button>
                      </>}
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
                      {contextFleet && (
                        <div className="button-pair">
                          <button disabled={!contextFleet.shipIds.length} onClick={() => {
                            setInspectedEnemyId(null);
                            setHomeSelected(false);
                            setManagedId(contextFleet.id);
                            setActiveFleetId(contextFleet.id);
                          }}>Select fleet</button>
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
                    <label className="check"><input type="checkbox" checked={monitor} onChange={e=>setMonitor(e.target.checked)} /> Performance overlay (F3)</label>
                    <label>Ship scale · {modelScale.toFixed(2)}×
                      <input aria-label="Ship scale" type="range" min="0.5" max="3" step="0.05" value={modelScale} onChange={e=>setModelScale(+e.target.value)} />
                    </label>
                    <button onClick={()=>setModelScale(1)}>Reset ship scale</button>
                    <label className="check"><input type="checkbox" checked={fullModels} onChange={e=>setFullModels(e.target.checked)} /> Full models at strategic zoom</label>
                    <label>Wreckage detail
                      <select value={wrecks.quality} disabled={reduced} onChange={e => setQuality(e.target.value as Quality)}>
                        <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
                      </select>
                    </label>
                    <label className="check"><input type="checkbox" checked={symbols} onChange={e => setSymbols(e.target.checked)} /> Strategic wreckage symbols</label>
                    <label className="check"><input type="checkbox" checked={still} onChange={e => setStill(e.target.checked)} /> Reduce wreckage motion</label>
                    {import.meta.env.DEV && (
                      <label className="check"><input type="checkbox" checked={developmentVisibility} onChange={event => {
                        setDevelopmentVisibility(event.target.checked);
                        session.setDevelopmentVisibility(event.target.checked);
                      }} /> Show both sides (local dev)</label>
                    )}
                    <p className="muted">WASD or middle drag to pan. Scroll to zoom. Q/E rotates. Alt + middle drag tilts. Right-click to move.</p>
                    <p className="muted">Click or drag to select. Shift-click toggles. Ctrl + number assigns a group. Home resets the camera.</p>
                    <button onClick={() => { setNotice(''); session.enqueue({ type: 'probe' }); }}>Run simulation probe</button>
                    {!scenario && <a href="?sandbox=duel">Open local combat sandbox</a>}
                    <p className="muted" data-testid="simulation-tick">{view.tick}</p>
                    <p className="muted">Catalog validated · {catalog.units.length} designs · {catalog.finiteQuantity} market cards</p>
                  </div>
                )}
              </HudTools>
              {scenario && <SandboxPanel
                tools={mode && <FleetTools session={session} catalog={catalog} selected={[...selected]} mode={mode}
                  placement={placement} place={setPlacement} scale={modelScale} setScale={setModelScale}
                  monitor={monitor} setMonitor={setMonitor} />}
                wrecks={wrecks} selection={actualSelection} scenario={scenario} onScenario={onScenario} restart={restart} session={session}
                tick={view.tick} reveal={reveal} setReveal={value => {
                  session.setReveal(value);
                  setReveal(value);
                  if (!value && !session.current.ships.some(ship => ship.id === inspectedEnemyId)) setInspectedEnemyId(null);
                }} inspected={inspectedEnemy} catalog={catalog} units={units} closeInspection={() => setInspectedEnemyId(null)} />}
              {view.outcome !== 'playing' && (
                <section className="match-outcome" aria-label="Match result">
                  <h2>{view.outcome === 'victory' ? 'Victory' : view.outcome === 'defeat' ? 'Defeat' : 'Draw'}</h2>
                  <button onClick={restart}>Restart match</button>
                </section>
              )}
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
                {touchMode !== 'pan' && <p>{touchMode === 'select' ? 'Tap ships to toggle selection' : touchMode === 'attack' ? 'Choose a hostile target' :
                  touchMode === 'escort' ? 'Choose a friendly ship' : 'Choose a destination'}</p>}
                {(notice || session.status) && <p role="status" className={session.status.startsWith('Rally rejected') && !notice ? 'flag-error' : ''}>{notice || session.status}</p>}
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
  const [scenario, setScenario] = useState<CombatScenarioId | null>(() => {
    const value = new URLSearchParams(location.search).get('sandbox');
    return value && Object.hasOwn(combatScenarios, value) ? value as CombatScenarioId : value ? 'duel' : null;
  });
  const [revision, setRevision] = useState(0);
  if (catalogResult.success) return <LocalBattlefield key={`${scenario ?? 'normal'}-${revision}`}
    catalog={catalogResult.data} scenario={scenario} restart={() => setRevision(value => value + 1)}
    onScenario={value => {
      const url = new URL(location.href);
      url.searchParams.set('sandbox', value);
      history.replaceState(null, '', url);
      setScenario(value);
    }} />;
  return <main className="shell" role="alert"><h1>Catalog validation failed</h1>
    <ul>{catalogResult.error.issues.map((issue, index) => <li key={index}>{issue.path.join('.')}: {issue.message}</li>)}</ul>
  </main>;
}

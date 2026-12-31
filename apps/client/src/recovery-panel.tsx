import type { Catalog } from '@star-realms/simulation';
import type { BattlefieldSession } from './session';

const names = { fleet: 'Rally at Fleet Point', home: 'Rally at Homeworld', rejoin: 'Rejoin Fleet' };

export function RecoveryPanel({ session, selection, units, capacityDrill, forward }: {
  capacityDrill: boolean;
  forward: boolean;
  session: BattlefieldSession;
  selection: readonly string[];
  units: ReadonlyMap<string, Catalog['units'][number]>;
}) {
  const view = session.current;
  const max = view.own.capacity;
  const active = view.ships.filter(ship => ship.owner === view.playerId);
  const trial = (ids: readonly string[]) => session.recoveryAction({ kind: 'disable', ids });
  const count = (state: string) => view.recovery.filter(job => job.state === state).length;
  const seconds = (ticks: number) => Number((ticks / view.tickRate).toFixed(2));
  return <section className="sandbox-controls recovery-panel" aria-label="Recovery lab">
    <h3>Recovery lab <small>Max {max}</small></h3>
    <span role="timer" aria-label="Simulation time">Tick {view.tick} · {seconds(view.tick)} s elapsed</span>
    <div className="recovery-grid">
      <div>Active <b>{view.activeCapacity}</b><br />Free to deploy <b>{Math.max(0, max - view.activeCapacity)}</b></div>
      <div>Contracted <b>{view.contractedCapacity}</b><br />Free to buy <b>{Math.max(0, max - view.contractedCapacity)}</b></div>
    </div>
    <div className="recovery-grid">
      <span>Active ships {active.length}</span><span>Pending {count('pending')}</span>
      <span>Repairing {count('repairing')}</span><span>Ready reserve {count('reserve')}</span>
    </div>
    <fieldset disabled={view.outcome !== 'playing'} className="recovery-grid">
      <button disabled={!selection.length} onClick={() => trial(selection)}>Disable selected ({selection.length})</button>
      <button disabled={!active.length} onClick={() => trial(active.map(ship => ship.id))}>Disable all</button>
      <button onClick={() => session.recoveryAction({ kind: 'instant', recurring: false })}>Instant once</button>
      <button onClick={() => session.recoveryAction({ kind: 'instant', recurring: true })}>Recurring repair</button>
      <button onClick={() => session.recoveryAction({ kind: 'relay', enabled: true })}>Add relay</button>
      <button onClick={() => session.recoveryAction({ kind: 'relay', enabled: false })}>Lose relay</button>
    </fieldset>
    {capacityDrill && <div className="recovery-grid">
      <button onClick={() => session.recoveryAction({ kind: 'capacity-drill', limited: true })}>Limit home to 4</button>
      <button onClick={() => session.recoveryAction({ kind: 'capacity-drill', limited: false })}>Restore capacity</button>
    </div>}
    {forward && <div className="recovery-grid">
      {[1, 3].map(n => {
        const id = 'a-sandbox-' + n;
        return <button key={id} disabled={!active.some(s => s.id === id)}
          onClick={() => trial([id])}>Disable member {n}</button>;
      })}
    </div>}
    {view.fleets.length > 0 && <>
      <button disabled={!active.length} onClick={() => trial([active[0]!.id])}>Disable lead ship</button>
      <button disabled={!active.some(s => view.fleets[0]!.shipIds.includes(s.id))}
        onClick={() => trial(active.filter(s => view.fleets[0]!.shipIds.includes(s.id)).slice(0,2).map(s => s.id))}>
        Disable up to two · {view.fleets[0]!.name}
      </button>
      <details><summary>Reinforcement diagnostics</summary>
        <p>Homeworld flag · {Math.round(view.homeRally.x)}, {Math.round(view.homeRally.y)}</p>
        {view.fleets.map(f => <div key={f.id}>
          <strong>{f.name} · Standing order · {names[f.mode]}</strong>
          <p>Fleet flag · {f.rally ? Math.round(f.rally.x) + ', ' + Math.round(f.rally.y) : 'unavailable'}</p>
          {active.filter(s => f.shipIds.includes(s.id) && !view.reinforcements.some(j => j.shipId === s.id))
            .map(s => <p key={s.id}>{s.id} · Manual / established · {s.activity}</p>)}
        </div>)}
        {view.reinforcements.map(j => {
          const moving = active.find(s => s.id === j.shipId)?.moving;
          return <p key={j.shipId} data-assignment={j.shipId}>
            <b>{j.shipId} · {names[j.assignment]}</b><br />
            Automatic · {j.state} · {moving ? 'Traveling' : j.destination ? 'Staged' : 'Waiting'}
            {j.destination && ' · ' + Math.round(j.destination.x) + ', ' + Math.round(j.destination.y)}
            {j.reason && ' · ' + j.reason}
          </p>;
        })}
      </details>
    </>}
    <small>Stored charges {view.storedRepairs.length} · Paused actions step one tick</small>
    <details>
      <summary>Recovery events ({view.recoveryEvents.length})</summary>
      <ol className="combat-log" aria-label="Recovery history">
        {[...view.recoveryEvents].reverse().map((event, i) => <li key={i}>
          <time>{seconds(event.tick)}s</time><span>{event.kind} · {event.detail}</span>
        </li>)}
      </ol>
    </details>
    {view.recovery.map(job => {
      const unit = units.get(job.unitId)!;
      const duration = job.origin === 'repair' ? unit.repair_seconds : unit.deploy_seconds;
      const remaining = Math.max(0, job.readyTick - view.tick);
      const percent = remaining ? Math.floor(100 * (1 - remaining / (duration * view.tickRate))) : 100;
      return <article key={job.shipId} data-state={job.state}>
        <strong>{unit.name} · {job.state === 'reserve' ? 'Ready reserve' : job.state}</strong>
        <div>{job.shipId} · {job.capacity} capacity</div>
        <progress aria-label={job.shipId} value={percent} max={100} />
        <div>{job.origin === 'repair' ? 'Repair' : 'Deployment'} · {seconds(remaining)}s left / {duration}s · {percent}%</div>
        {job.blocked && <b>Waiting for {job.blocked === 'capacity' ? 'active capacity' : 'a clear berth'}</b>}
      </article>;
    })}
  </section>;
}

import type { PlayerProjection } from '@star-realms/protocol';
import type { Catalog } from '@star-realms/simulation';
import type { BattlefieldCamera } from './camera';

export function RecoveryRoster({ view, units, camera, locate, focused }: {
  view: PlayerProjection;
  units: ReadonlyMap<string, Catalog['units'][number]>;
  camera: BattlefieldCamera;
  locate(id: string): void;
  focused?: string | undefined;
}) {
  const jobs = view.recovery.filter(job => job.state !== 'pending').sort((a, b) =>
    a.readyTick - b.readyTick || (a.shipId < b.shipId ? -1 : 1));
  const waiting = jobs.filter(job => job.blocked === 'capacity').length;
  const repairing = jobs.filter(job => job.state === 'repairing').length;
  const free = view.own.capacity - view.contractedCapacity;
  return <div className="roster">
    <section className="command-section">
      <strong>{repairing} repairing · {waiting} awaiting capacity</strong>
      <span>Active {view.activeCapacity} / {view.own.capacity} · Contracted {view.contractedCapacity} / {view.own.capacity}</span>
      <span>Available for purchase · {Math.max(0, free)}</span>
      {free <= 0 && <b className="capacity-warning">{free < 0 ?
        `Over capacity by ${-free}. Existing ships stay active. Further launches may be blocked.` :
        'Fully contracted. Increase capacity to buy ships.'}</b>}
      {!jobs.length && <p>{view.deployments.length ? 'No ships in recovery' : 'All ships operational'}</p>}
    </section>
    {(['repairing', 'reserve'] as const).map(state => {
      const rows = jobs.filter(job => job.state === state);
      if (!rows.length) return null;
      return <section className="command-section" key={state}>
        <h3>{state === 'repairing' ? 'Repairing' : 'Ready reserve'} · {rows.length}</h3>
        {rows.map(job => {
          const unit = units.get(job.unitId)!;
          const fleet = view.fleets.find(f => f.shipIds.includes(job.shipId));
          const left = Math.max(0, job.readyTick - view.tick);
          const seconds = Math.ceil(left / view.tickRate);
          const duration = unit.repair_seconds * view.tickRate;
          return <button className="repair-entry" data-job={job.shipId} aria-pressed={focused === job.shipId} key={job.shipId}
            title={job.loss ? 'Center on disablement' : 'Center on homeworld'}
            onClick={() => {
              locate(job.loss ? job.shipId : '');
              if (!job.loss) camera.returnHome();
            }}>
            <strong><svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
              <path fill="currentColor" d={unit.ship_class === 'Utility' ? 'M10 1 17 12 10 19 3 12Z' : 'M10 1 19 18 10 14 1 18Z'} />
            </svg>{unit.name} · #{job.shipId.split('-').at(-1)}
              {!job.blocked && <time>{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</time>}
            </strong>
            <span>{unit.faction} · {job.capacity} capacity</span>
            <span>{fleet?.name ?? job.role ?? unit.default_role} · {job.loss ? 'Locate loss' : 'New purchase · Home'}</span>
            {job.blocked ? <b>{job.blocked === 'capacity' ? 'Awaiting fleet capacity' : 'Awaiting an available deployment position'}</b> :
              <progress aria-label={job.shipId + ' repair'} max={duration} value={duration-left} />}
          </button>;
        })}
      </section>;
    })}
  </div>;
}

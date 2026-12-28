import type { PlayerProjection } from '@star-realms/protocol';
import type { Hull } from './wreckage';
import { progress } from './wreckage';

export function WreckInspection({ hull, view, close, locate }: {
  hull: Hull; view: PlayerProjection; close(): void; locate(): void;
}) {
  const { unit, job } = hull;
  const fleet = job && view.fleets.find(f => f.shipIds.includes(job.shipId));
  const info = job && progress(job,unit,view);
  const order = fleet && { fleet: 'Rally at Fleet Point', home: 'Rally at Homeworld', rejoin: 'Rejoin Fleet' }[fleet.mode];
  return <aside className="wreck-card" aria-label="Wreckage inspection">
    <button className="wreck-close" aria-label="Close wreckage inspection" onClick={close}>×</button>
    <small>{job ? 'FRIENDLY' : 'ENEMY'} WRECKAGE</small>
    <h3>{unit.name}</h3>
    <span>{unit.faction} · {unit.ship_class}</span>
    {job && info && <>
      <div className="wreck-status">
        <strong>{job.blocked ? 'Repair complete' : info.status + ' · ' + info.time}</strong>
        <b>{info.percent}%</b>
      </div>
      <progress aria-label="Recovery progress" max={100} value={info.percent}/>
      {job.blocked && <strong className="capacity-warning">{info.status}</strong>}
      <span>Capacity required · {job.capacity}</span>
      <span>Fleet · {fleet?.name ?? 'Unassigned'}</span>
      <span>Previous role · {job.role ?? unit.default_role}</span>
      {fleet ? <>
        <strong>Reinforcement Orders · {order}</strong>
        <span>Uses the latest order at launch.{fleet.mode === 'fleet' && !fleet.rally && ' Uses home until the flag returns.'}</span>
      </> : <span>Launches at home. {job.role === 'Auto trade' ? 'Resumes automatic trade when eligible.' :
        job.role === 'hold' ? 'Holds position.' : 'Resumes eligible assignments or uses home defense and rally orders.'}</span>}
      <button onClick={locate}>View in Recovery</button>
    </>}
  </aside>;
}

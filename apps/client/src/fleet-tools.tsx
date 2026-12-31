import { useState } from 'react';
import {
  labDefaults,
  isPlayableShip,
  type LabOptions,
  type LabAction,
  type Catalog,
} from '@star-realms/simulation';
import type { PlayerId } from '@star-realms/protocol';
import type { BattlefieldSession } from './session';
export type Placement = Omit<Extract<LabAction, { kind: 'spawn' }>, 'point'>;
const labels = {
  unlimitedTrade: 'Unlimited Trade',
  unlimitedCapacity: 'Unlimited testing capacity',
  instantDeployment: 'Instant deployment',
  instantRepair: 'Instant repair',
  noRecovery: 'Disable automatic recovery',
  noCombat: 'Disable automatic combat',
};
export function FleetTools({
  session,
  catalog,
  selected,
  mode,
  placement,
  place,
  scale,
  setScale,
  monitor,
  setMonitor,
}: {
  session: BattlefieldSession;
  catalog: Catalog;
  selected: string[];
  mode: Parameters<typeof labDefaults>[0];
  placement: Placement | null;
  place: (value: Placement | null) => void;
  scale: number;
  setScale: (v: number) => void;
  monitor: boolean;
  setMonitor: (v: boolean) => void;
}) {
  const units = catalog.units.filter(isPlayableShip);
  const [faction, setFaction] = useState('Neutral');
  const [unitId, setUnit] = useState('scout');
  const [owner, setOwner] = useState<PlayerId>('a');
  const [count, setCount] = useState(1);
  const [options, setOptions] = useState(() => labDefaults(mode));
  function change(values: Partial<LabOptions>) {
    const next = { ...options, ...values };
    if (session.editFleet({ kind: 'options', options: next })) setOptions(next);
  }
  return (
    <details className="fleet-tools">
      <summary>Fleet tools</summary>
      <div>
        <label>
          Faction
          <select
            value={faction}
            onChange={(e) => {
              setFaction(e.target.value);
              setUnit(units.find((u) => u.faction === e.target.value)!.id);
            }}
          >
            {Array.from(new Set(units.map((u) => u.faction))).map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label>
          Ship design
          <select value={unitId} onChange={(e) => setUnit(e.target.value)}>
            {units
              .filter((u) => u.faction === faction)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
          </select>
        </label>
        <div className="button-pair">
          <label>
            Quantity
            <select value={count} onChange={(e) => setCount(+e.target.value)}>
              {[1, 2, 3, 5, 10, 20, 25, 50, 100].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Owner
            <select value={owner} onChange={(e) => setOwner(e.target.value as PlayerId)}>
              <option value="a">Friendly</option>
              <option value="b">Enemy</option>
            </select>
          </label>
        </div>
        <button
          aria-pressed={!!placement}
          onClick={() => place(placement ? null : { kind: 'spawn', unitId, owner, count })}
        >
          {placement ? 'Cancel placement' : 'Spawn on map'}
        </button>
        {placement && (
          <small>
            Tap open space to place {placement.count} × {placement.unitId.replaceAll('_', ' ')}.
          </small>
        )}
        <button disabled={!selected.length} onClick={() => session.editFleet({ kind: 'remove', ids: selected })}>
          Remove selected
        </button>
        <button disabled={!selected.length} onClick={() => session.editFleet({ kind: 'disable', ids: selected })}>
          Disable selected
        </button>
        <button onClick={() => session.editFleet({ kind: 'clear', owner: 'a' })}>Clear friendly fleet</button>
        <button onClick={() => session.editFleet({ kind: 'clear', owner: 'b' })}>Clear enemy fleet</button>
        <label>
          Visual scale {scale.toFixed(2)}×
          <input
            type="range"
            min=".5"
            max="3"
            step=".05"
            value={scale}
            onChange={(e) => setScale(+e.target.value)}
          />
        </label>
        <label className="check">
          <input type="checkbox" checked={monitor} onChange={(e) => setMonitor(e.target.checked)} />
          Performance overlay
        </label>
        {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
          <label className="check" key={key}>
            <input type="checkbox" checked={options[key]} onChange={(e) => change({ [key]: e.target.checked })} />
            {labels[key]}
          </label>
        ))}
        {mode === 'open' && (
          <label>
            Enemy attack interval
            <select value={options.raidSeconds} onChange={(e) => change({ raidSeconds: +e.target.value })}>
              {[0, 15, 30, 45, 60, 120].map((n) => (
                <option key={n} value={n}>
                  {n ? n + ' seconds' : 'Off'}
                </option>
              ))}
            </select>
          </label>
        )}
        <small>Local only · 256 ship limit. Disable automatic recovery overrides instant repair.</small>
      </div>
    </details>
  );
}

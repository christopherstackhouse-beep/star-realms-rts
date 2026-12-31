import type { PlayerId, Point } from '@star-realms/protocol';
import type { SandboxSetup, SandboxShip } from './sandbox';

export const isPlayableShip = (unit: { id: string; type: string }) =>
  unit.type === 'ship' && unit.id !== 'stealth_needle';
export type LabMode = 'parade' | 'formation' | 'battle' | 'convoy' | 'open';
export type LabOptions = {
  unlimitedTrade: boolean;
  unlimitedCapacity: boolean;
  instantDeployment: boolean;
  instantRepair: boolean;
  noRecovery: boolean;
  noCombat: boolean;
  raidSeconds: number;
};
export function labDefaults(mode: LabMode): LabOptions {
  return {
    unlimitedTrade: false,
    unlimitedCapacity: mode !== 'open',
    instantDeployment: false,
    instantRepair: false,
    noRecovery: false,
    noCombat: mode === 'parade',
    raidSeconds: mode === 'open' ? 45 : 0,
  };
}
export type LabAction =
  | { kind: 'spawn'; owner: PlayerId; unitId: string; count: number; point: Point }
  | { kind: 'clear'; owner: PlayerId }
  | { kind: 'remove' | 'disable'; ids: string[] }
  | { kind: 'options'; options: LabOptions };

const neutral = ['scout', 'viper', 'explorer'];
const federation = [
  'federation_shuttle',
  'cutter',
  'embassy_yacht',
  'freighter',
  'trade_escort',
  'flagship',
  'command_ship',
];
const empire = ['imperial_fighter', 'corvette', 'survey_ship', 'imperial_frigate', 'battlecruiser', 'dreadnaught'];
const cult = ['trade_bot', 'missile_bot', 'supply_bot', 'patrol_mech', 'battle_mech', 'missile_mech'];
const blob = [
  'blob_fighter',
  'trade_pod',
  'battle_pod',
  'ram',
  'blob_destroyer',
  'battle_blob',
  'blob_carrier',
  'mothership',
];
const rows = [neutral, federation, empire, cult, blob];
const all = rows.flat();
const focus = { x: 1900, y: 2000 };
function grid(ids: string[], owner: PlayerId, columns: number, x: number, y: number, gap: number): SandboxShip[] {
  return ids.map((unitId, i) => ({
    unitId,
    owner,
    x: x + ((i % columns) - (Math.min(columns, ids.length - Math.floor(i / columns) * columns) - 1) / 2) * gap,
    y: y + (Math.floor(i / columns) - (Math.ceil(ids.length / columns) - 1) / 2) * gap,
  }));
}
function preset(label: string, description: string, mode: LabMode, ships: SandboxShip[]) {
  return {
    label,
    description,
    focus: mode === 'open' ? { x: 830, y: 2000 } : focus,
    setup: { fleetLab: mode, ships, autoTrade: mode === 'open' || mode === 'convoy' } satisfies SandboxSetup,
  };
}
function formation(label: string, ids: string[]) {
  return preset(
    label,
    'Select a group and resume to fly formations.',
    'formation',
    grid(ids, 'a', 5, 1900, 2000, 156),
  );
}
function battle(label: string, a: string[], b: string[], mode: LabMode = 'battle') {
  const side = (ids: string[], owner: PlayerId) => {
    const large = ids.length >= 50;
    return grid(
      ids,
      owner,
      large ? 10 : ids.length > 12 ? 5 : 3,
      1900 + (owner === 'a' ? -1 : 1) * (large ? 430 : 340),
      2000,
      large ? 70 : 112,
    );
  };
  return preset(label, 'Resume to engage. Use Fleet tools to change either side.', mode, [
    ...side(a, 'a'),
    ...side(b, 'b'),
  ]);
}
const repeat = (ids: string[], count: number) => Array.from({ length: count }, (_, i) => ids[i % ids.length]!);
const patrol = [...empire, ...repeat(['imperial_fighter', 'corvette'], 6)];
const swarm = [...blob, ...repeat(['blob_fighter', 'battle_pod'], 12)];
export const fleetPresets = {
  approvedFleet: preset(
    'Complete fleet parade',
    'One row per faction. Automatic combat starts off.',
    'parade',
    rows.flatMap((row, i) => grid(row, 'a', row.length, 1900, 2000 + (i - 2) * 175, 150)),
  ),
  starEmpire: formation('Star Empire fleet', patrol),
  machineCult: formation('Machine Cult fleet', [...cult, ...cult]),
  blobFleet: formation('Blob fleet', swarm),
  empireVsBlob: battle('Star Empire vs Blob', patrol, swarm),
  convoy: battle(
    'Trade Federation vs Machine Cult',
    [...federation, 'trade_escort', 'freighter'],
    [...cult, 'battle_mech', 'missile_bot'],
    'convoy',
  ),
  capitals: battle(
    'Capital ship showdown',
    ['command_ship', 'flagship', 'battlecruiser', 'battle_blob'],
    ['dreadnaught', 'mothership', 'missile_mech'],
  ),
  mixedBattle: battle('Mixed fleet battle', repeat(all, 25), repeat([...all].reverse(), 25)),
  largeBattle: battle('Large-scale battle', repeat(all, 100), repeat([...all].reverse(), 100)),
  openSkirmish: preset(
    'Open skirmish',
    'Standard economy. Set the interval between incoming raids in Fleet tools.',
    'open',
    [],
  ),
};
export type FleetPreset = keyof typeof fleetPresets;
export function labMode(id: string | null) {
  return id && Object.hasOwn(fleetPresets, id) ? fleetPresets[id as FleetPreset].setup.fleetLab : undefined;
}

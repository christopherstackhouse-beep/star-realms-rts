import type { PlayerId, Point, Stance } from '@star-realms/protocol';
import type { Battlefield } from './battlefield';
import type { Catalog } from './catalog';
import { spawnShip } from './ships';
import type { Ship } from './ships';

export interface SandboxShip extends Point {
  readonly owner: PlayerId;
  readonly unitId: string;
  readonly stance?: Stance;
  readonly hull?: number;
  readonly battery?: boolean;
  readonly raid?: boolean;
}
export type RecoveryAction =
  | { kind: 'enemy-loss' }
  | { kind: 'picket'; near: boolean }
  | { kind: 'disable'; ids: readonly string[] }
  | { kind: 'blockade'; enabled: boolean }
  | { kind: 'capacity-drill'; limited: boolean }
  | { kind: 'relay'; enabled: boolean }
  | { kind: 'instant'; recurring: boolean; source?: string };

export interface SandboxSetup {
  readonly recovery?: { enemyTrial?: boolean; wingStart?: number; picket?: boolean; extra?: number; purchase?: boolean; capacityDrill?: boolean; wing?: number; rally?: Point; home?: Point; forward?: boolean; corridor?: boolean; relay?: boolean; disabled?: number; reserveTrial?: boolean };
  readonly ships: readonly SandboxShip[];
  readonly authority?: Partial<Record<PlayerId, number>>;
  readonly autoTrade?: boolean;
  readonly blockade?: readonly SandboxShip[];
  readonly raiders?: readonly SandboxShip[];
}

function squad(owner: PlayerId, unitId: string, x: number, y: number, size: number): SandboxShip[] {
  return Array.from({ length: size }, (_, index) => ({
    owner, unitId, x, y: y + (index - (size - 1) / 2) * 38, stance: 'aggressive',
  }));
}

function capitalSetup(screen: boolean): SandboxSetup {
  return { ships: [
    ...squad('a', 'dreadnaught', 2200, 2000, 1),
    ...(screen ? squad('a', 'patrol_mech', 2310, 2000, 2) : []),
    ...squad('b', 'imperial_fighter', 2440, 2000, 8),
  ] };
}

function recoveryTrial(label: string, description: string, units: string[], recovery: SandboxSetup['recovery'] = {}) {
  const ships: SandboxShip[] = units.map((unitId, i) => ({
    owner: 'a', unitId, x: 840 + (i % 6) * 84, y: 1840 + Math.floor(i / 6) * 84,
  }));
  return { label, description, focus: { x: 1040, y: 2000 }, setup: { ships, recovery, autoTrade: true } };
}

const wing = ['scout', 'viper', 'explorer', 'corvette', 'battle_blob'];
const guards = Array<string>(28).fill('viper');

function fleetTrial(label: string, description: string, corridor = false) {
  const rally = { x: 1230, y: 1710 };
  const ships: SandboxShip[] = ['viper', 'corvette', 'viper', 'battle_blob'].map((unitId, i) =>
    ({ owner: 'a', unitId, x: 2090 - Math.floor((i + 1) / 2) * 45, y: 2000 + [0, 55, -55, 110][i]! }));
  if (corridor) for (const y of [1650, 2000, 2350]) {
    ships.push({ owner: 'a', unitId: 'viper', x: 1210, y, stance: 'hold' });
  }
  return { label, description, focus: { x: 1510, y: 2000 }, setup: {
    autoTrade: true, ships, recovery: { wing: 4, rally, corridor },
    ...(corridor ? {
      blockade: squad('b', 'viper', 1490, 2000, 23).map(s => ({ ...s, stance: 'hold' as const })),
      raiders: squad('b', 'viper', 1490, 2000, 3).map(s => ({ ...s, stance: 'hold' as const })) } : {}),
  } };
}

function stagingTrial(label: string, description: string, forward = false, capacityDrill = false) {
  const trial = fleetTrial(label, description, forward);
  return { ...trial, setup: { ...trial.setup, recovery: { ...trial.setup.recovery, forward, capacityDrill,
    home: { x: 980, y: 2340 }, rally: { x: 1630, y: 1740 } } } };
}

const wreckDesigns = ['scout', 'viper', 'explorer', 'corvette', 'trade_escort', 'dreadnaught'];
export function wreckField(count: number, width = 8): SandboxShip[] {
  return Array.from({ length: count }, (_, i) => ({
    owner: 'a', unitId: wreckDesigns[i % wreckDesigns.length]!,
    x: 1900 + (i % width - (width - 1) / 2) * 110,
    y: 2000 + (Math.floor(i / width) - (Math.ceil(count / width) - 1) / 2) * 110,
  }));
}

const wreckFocus = { x: 1900, y: 2000 };
const comparison = (label: string, unitIds: string[], columns: number) => ({
  label, description: 'Compare individual losses or disable all. Try 0.25× and cinematic zoom.',
  focus: wreckFocus, setup: { recovery: {}, ships: unitIds.map((unitId, i) => ({
    owner: 'a' as const, unitId,
    x: 1900 + (i % columns - (Math.min(columns, unitIds.length-i+i%columns)-1)/2)*205,
    y: 2000 + (Math.floor(i/columns) - (Math.ceil(unitIds.length/columns)-1)/2)*175,
  })) },
});
export const combatScenarios = {
  approvedFleet: {
    label: 'Approved fleet',
    description: 'All ten approved ships. Resume to issue movement orders. F3 toggles performance statistics.',
    focus: wreckFocus,
    setup: {
      ships: [
        ['scout', 'federation_shuttle', 'viper', 'cutter'],
        ['explorer', 'embassy_yacht', 'trade_escort'],
        ['freighter', 'flagship', 'command_ship'],
      ].flatMap((row, index) => row.map((unitId, column) => ({
        owner: 'a' as const, unitId,
        x: wreckFocus.x + (column - (row.length - 1) / 2) * (index === 0 ? 85 : 128),
        y: wreckFocus.y + (index - 1) * 115,
      }))),
    },
  },
  destructionScale: comparison('Ship Size Comparison',
    ['scout','viper','corvette','trade_escort','flagship','dreadnaught'],3),
  factionEffects: comparison('Faction Destruction Comparison',
    ['viper','blob_destroyer','trade_escort','battle_mech','corvette'],3),
  capitalDestruction: comparison('Capital Ship Destruction',['dreadnaught'],1),
  massDestruction: { label: 'Mass Destruction', description: 'Disable 5, 10, 20 or all 48. Compare effects diagnostics with different quality settings.',
    focus: wreckFocus, setup: { ships: wreckField(48), recovery: { extra: 100 } } },
  retrieval: { label: 'Reconstruction Retrieval', description: 'Disable the three forward ships. Lose relay, repair instantly, then add relay. Reset to try timed launches.',
    focus: wreckFocus, setup: { recovery: { relay: true, wing: 3 },
      ships: [...wreckField(3,3).map((ship,i) => ({ ...ship, unitId: ['scout','corvette','dreadnaught'][i]! })),
        ...Array.from({ length: 30 }, (_,i) => ({ owner: 'a' as const, unitId: 'viper',
          x: 860 + i%6*50, y: 1670 + Math.floor(i/6)*60 }))] } },
  lastStandEffects: { label: 'Last Stand Effects', description: 'Disable the Viper on the left, then the Explorer beside the enemy. The segmented offensive wave requires a live target.',
    focus: wreckFocus, setup: { recovery: {}, ships: [
      { owner: 'a', unitId: 'viper', x: 1700, y: 2000, stance: 'hold' },
      { owner: 'a', unitId: 'explorer', x: 1960, y: 2000 },
      { owner: 'b', unitId: 'scout', x: 2010, y: 2000, stance: 'hold' },
      { owner: 'a', unitId: 'scout', x: 1850, y: 1860, stance: 'hold' },
    ] } },
  effectsVisibility: { label: 'Visual Effect Privacy', description: 'Disable enemy, withdraw and restore sensor. Reset and withdraw before the loss to reveal a quiet wreck. Leave hidden for 21 seconds to test launch.',
    focus: wreckFocus, setup: { recovery: { picket: true, enemyTrial: true }, ships: [
      { owner: 'a', unitId: 'scout', x: 1050, y: 1950, stance: 'hold' },
      { owner: 'a', unitId: 'scout', x: 1900, y: 2000, stance: 'hold' },
      { owner: 'b', unitId: 'viper', x: 2150, y: 2000, stance: 'hold' },
    ] } },
  wreckage: { label: 'Basic Wreckage', description: 'Select a ship and disable it, or disable all six. Tap a broken hull or open Recovery.',
    focus: wreckFocus, setup: { ships: wreckField(6, 3), recovery: { wing: 6 } } },
  massWreckage: { label: 'Mass Wreckage', description: 'Disable all 40. Compare strategic symbols and the Recovery overlay, then resume at 5×.',
    focus: wreckFocus, setup: { ships: wreckField(40), recovery: { extra: 100 } } },
  wreckageCapacity: { label: 'Wreckage and Capacity', description: 'Lose relay. Two repairs and a new Explorer share the queue. Use Instant twice, then add relay.',
    focus: wreckFocus, setup: { ships: [...wreckField(2, 2), ...guards.concat(['viper','viper']).map((unitId,i) =>
      ({ owner: 'a' as const, unitId, x: 860 + i%6*53, y: 1700 + Math.floor(i/6)*60 }))],
      recovery: { disabled: 2, relay: true, purchase: true } } },
  wreckageVisibility: { label: 'Wreckage Visibility', description: 'Inspect the enemy hull on the right. Withdraw the sensor Scout, restore it, then withdraw for 21 seconds.',
    focus: wreckFocus, setup: { recovery: { picket: true, disabled: 1 }, ships: [
      { owner: 'a', unitId: 'explorer', x: 1670, y: 2000 },
      { owner: 'a', unitId: 'scout', x: 1900, y: 2000, stance: 'hold' },
      { owner: 'b', unitId: 'viper', x: 2150, y: 2000, stance: 'hold' },
    ] } },
  wreckageNavigation: { label: 'Wreckage and Navigation', description: 'Move or attack-move Kestrel through the hulls toward the right. Watch Scout trade and fire across the field.',
    focus: { x: 1300, y: 2000 }, setup: { autoTrade: true, recovery: { disabled: 12, wing: 4, wingStart: 12, extra: 40 },
      ships: [...wreckField(12,3).map(s => ({ ...s, x: s.x - 600 })),
        ...squad('a','viper',1060,2000,4), ...squad('b','viper',1540,2000,4),
        { owner: 'a', unitId: 'scout', x: 1450, y: 2190 }] } },

  forwardRally: stagingTrial('Forward Reinforcement Staging',
    'Stage two ships at gold. Change future orders to home, then disable and repair member 3.', true),
  fleetReintegration: fleetTrial('Fleet Reintegration', 'Disable the lead Viper. Resume at 5× and move Kestrel during its return.'),
  reinforcementOrders: stagingTrial('Reinforcement Orders', 'Change orders during repair or travel. Limit capacity before repair to test reserve, then restore it.', false, true),
  fleetLoss: fleetTrial('Complete Fleet Loss', 'Disable all. Watch Kestrel assemble at its flag, or issue a fresh fleet move.'),
  reinforcementRoute: fleetTrial('Blocked Reinforcement Route', 'Disable the lead Viper. Deploy threats for a detour. Close the corridor for fallback, then withdraw.', true),
  rallyPoints: stagingTrial('Rally Point Management', 'Stage ships at gold. Change future orders to home. Move, clear and replace gold to test existing assignments.'),
  recoveryUI: recoveryTrial('Recovery Interface', 'Open Recovery. Step four seconds to fill reserve. Add a relay for more capacity.',
    ['dreadnaught', 'viper', 'corvette', 'scout', 'explorer', 'battle_blob', ...guards, 'viper', 'viper'],
    { wing: 3, disabled: 6, reserveTrial: true, relay: true }),

  recovery: recoveryTrial('Basic Recovery', 'Disable a ship, then step or resume to watch its return.', wing),
  massRecovery: recoveryTrial('Mass Casualty', 'Disable all 25 ships. Compare five independent groups at 5×.',
    Array<string>(5).fill('').flatMap(() => wing)),
  instantRepair: recoveryTrial('Instant Repair', 'Try instant repairs. With no repairs left, store a recurring charge and disable a ship.',
    wing, { disabled: 4 }),
  capacityCrisis: recoveryTrial('Capacity Crisis', 'Lose the relay, disable one fighter and wait 20 seconds. Restore capacity to release it.',
    [...guards, 'dreadnaught', 'battle_blob', 'viper'], { relay: true }),
  readyReserve: recoveryTrial('Reserve Management', 'Relay lost. A capital finishes at 4s, a purchase at 6s and two fighters at 20s. Disable a guard to free a slot.',
    ['dreadnaught', 'viper', 'viper', ...guards], { relay: true, disabled: 3, reserveTrial: true }),
  ranges: {
    label: 'Engagement Range Comparison',
    description: 'Viper, Corvette and Battle Blob approach stationary targets in separate lanes. Compare their firing distances.',
    focus: { x: 2260, y: 2000 },
    setup: { ships: ['viper', 'corvette', 'battle_blob'].flatMap((unitId, index) => [
      ...squad('a', unitId, 2400 - [200, 300, 500][index]!, 1650 + index * 350, 1),
      { owner: 'b' as const, unitId: 'stealth_needle', x: 2400, y: 1650 + index * 350, stance: 'hold' as const },
    ]) },
  },
  swarm: {
    label: 'Fighter Swarm vs Capital Ship',
    description: 'Eight Imperial Fighters close on a lone Dreadnaught. Watch its damage fall at point-blank range.',
    focus: { x: 2360, y: 2000 }, setup: capitalSetup(false),
  },
  screened: {
    label: 'Screened Capital Ship',
    description: 'Two anti-fighter Patrol Mechs screen the same Dreadnaught. Compare hull loss against the same eight fighters.',
    focus: { x: 2360, y: 2000 }, setup: capitalSetup(true),
  },
  harassment: {
    label: 'Long-Range Harassment',
    description: 'A sandbox Corvette with an 800-unit artillery battery fires light shots beyond two Vipers’ sensors. Order it closer to test the penalty.',
    focus: { x: 2300, y: 2000 }, setup: { ships: [
      { owner: 'a', unitId: 'corvette', battery: true, x: 1820, y: 2000, stance: 'aggressive' },
      ...squad('b', 'viper', 2610, 2000, 2),
    ] },
  },
  duel: {
    label: 'Viper duel', description: 'One full-hull Viper per side. Compare equal weapon damage and firing cadence.',
    focus: { x: 2295, y: 2000 },
    setup: { ships: [...squad('a', 'viper', 2260, 2000, 1), ...squad('b', 'viper', 2330, 2000, 1)] },
  },
  fighters: {
    label: 'Fighter fleets', description: 'Five Imperial Fighters face five Blob Fighters. Watch target switching as ships fall. The Blob fighters deal more damage per shot.',
    focus: { x: 2300, y: 1990 },
    setup: { ships: [...squad('a', 'imperial_fighter', 2225, 1990, 5), ...squad('b', 'blob_fighter', 2375, 1990, 5)] },
  },
  mixed: {
    label: 'Mixed fleets', description: 'Four friendly Scouts trade behind four Vipers. Four hostile Vipers start at full hull with the same range and damage. Watch the Vipers engage as the Scouts divert or suspend trade.',
    focus: { x: 1030, y: 1810 },
    setup: { autoTrade: true, ships: [
      ...squad('a', 'scout', 1050, 1971, 4), ...squad('a', 'viper', 1060, 1690, 4),
      ...squad('b', 'viper', 1200, 1690, 4),
    ] },
  },
  blob: {
    label: 'Battle Blob', description: 'One Battle Blob faces seven Imperial Fighters. Compare the Battle Blob’s long range and heavy shots with the fighters’ numbers.',
    focus: { x: 2370, y: 1975 },
    setup: { ships: [...squad('a', 'battle_blob', 2230, 1975, 1), ...squad('b', 'imperial_fighter', 2380, 1975, 7)] },
  },
  lastStand: {
    label: 'Explorer Last Stand', description: 'A damaged, unarmed Explorer faces three full-hull Imperial Fighters. The fighters disable it in range of its Last Stand. Reveal the battlefield to inspect the survivors.',
    focus: { x: 2260, y: 1985 },
    setup: { ships: [
      { owner: 'a', unitId: 'explorer', x: 2240, y: 1985, hull: 1.1 },
      ...squad('b', 'imperial_fighter', 2290, 1985, 3).map(ship => ({ ...ship, stance: 'hold' as const })),
    ] },
  },
  tradeRaid: {
    label: 'Trade Route Raid',
    description: 'After the first Scout delivery, deploy aggressive Blob Fighters to pursue traders. Watch Scouts evade and fighters acquire new targets. Withdraw the raiders when ready.',
    focus: { x: 810, y: 1400 },
    setup: {
      autoTrade: true,
      ships: squad('a', 'scout', 835, 2000, 5),
      raiders: squad('b', 'blob_fighter', 875, 1510, 3).map(ship => ({ ...ship, raid: true })),
    },
  },
  tradeBlockade: {
    label: 'Trade Route Blockade',
    description: 'Five Scouts trade with the safe moon. After the first delivery, deploy stationary Blob Fighters to blockade the destination. Withdraw them to watch trade resume.',
    focus: { x: 810, y: 1400 },
    setup: {
      autoTrade: true,
      ships: squad('a', 'scout', 835, 2000, 5),
      raiders: squad('b', 'blob_fighter', 800, 1080, 3).map(ship => ({ ...ship, stance: 'hold' as const })),
    },
  },
  siege: {
    label: 'Homeworld siege', description: 'Two Vipers defend a homeworld starting at 5 Authority against three Battle Blobs. Watch Authority fall and the match end.',
    focus: { x: 770, y: 2000 },
    setup: { authority: { a: 5 }, ships: [...squad('a', 'viper', 820, 1970, 2), ...squad('b', 'battle_blob', 915, 2010, 3)] },
  },
} satisfies Record<string, { label: string; description: string; focus: Point; setup: SandboxSetup }>;

export type CombatScenarioId = keyof typeof combatScenarios;

export function spawnSandbox(setup: SandboxSetup, catalog: Catalog, field: Battlefield, occupied: readonly Ship[] = [], group = 'sandbox') {
  const ships: Ship[] = [];
  for (const [index, fixture] of setup.ships.entries()) {
    const unit = catalog.units.find(item => item.id === fixture.unitId && item.type === 'ship');
    if (!unit) throw new Error(`Unknown sandbox ship: ${fixture.unitId}`);
    const ship = spawnShip(`${fixture.owner}-${group}-${index + 1}`, fixture.owner, fixture.battery ? { ...unit, sandboxBattery: true } : unit, fixture, field, [...occupied, ...ships]);
    if (!ship) throw new Error('No safe sandbox berth');
    ship.combat.stance = fixture.stance ?? 'defensive';
    ship.combat.hull = Math.max(0.01, Math.min(fixture.hull ?? unit.hull, unit.hull));
    if (ship.combat.stance === 'hold') ship.combat.mission = 'hold';
    else if (fixture.raid) ship.combat.mission = 'raid';
    ships.push(ship);
  }
  return ships;
}

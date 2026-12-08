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
}
export interface SandboxSetup {
  readonly ships: readonly SandboxShip[];
  readonly authority?: Partial<Record<PlayerId, number>>;
  readonly autoTrade?: boolean;
}

function squad(owner: PlayerId, unitId: string, x: number, y: number, size: number): SandboxShip[] {
  return Array.from({ length: size }, (_, index) => ({
    owner, unitId, x, y: y + (index - (size - 1) / 2) * 38, stance: 'aggressive',
  }));
}

export const combatScenarios = {
  duel: {
    label: 'Viper duel', focus: { x: 2295, y: 2000 },
    setup: { ships: [...squad('a', 'viper', 2260, 2000, 1), ...squad('b', 'viper', 2330, 2000, 1)] },
  },
  fighters: {
    label: 'Fighter fleets', focus: { x: 2300, y: 1990 },
    setup: { ships: [...squad('a', 'imperial_fighter', 2225, 1990, 5), ...squad('b', 'blob_fighter', 2375, 1990, 5)] },
  },
  mixed: {
    label: 'Mixed fleets', focus: { x: 950, y: 1740 },
    setup: { autoTrade: true, ships: [
      ...squad('a', 'scout', 870, 1920, 4), ...squad('a', 'viper', 1040, 1800, 4),
      ...squad('b', 'imperial_fighter', 1140, 1750, 4),
    ] },
  },
  blob: {
    label: 'Battle Blob', focus: { x: 2370, y: 1975 },
    setup: { ships: [...squad('a', 'battle_blob', 2230, 1975, 1), ...squad('b', 'imperial_fighter', 2380, 1975, 7)] },
  },
  lastStand: {
    label: 'Explorer Last Stand', focus: { x: 2260, y: 1985 },
    setup: { ships: [
      { owner: 'a', unitId: 'explorer', x: 2240, y: 1985, hull: 1.1 },
      ...squad('b', 'imperial_fighter', 2290, 1985, 3),
    ] },
  },
  tradeRaid: {
    label: 'Trade route raid', focus: { x: 820, y: 1510 },
    setup: { autoTrade: true, ships: [
      ...squad('a', 'scout', 820, 1930, 5),
      ...squad('b', 'blob_fighter', 960, 1510, 3).map(ship => ({ ...ship, stance: 'hold' as const })),
    ] },
  },
  siege: {
    label: 'Homeworld siege', focus: { x: 770, y: 2000 },
    setup: { authority: { a: 5 }, ships: [...squad('a', 'viper', 820, 1970, 2), ...squad('b', 'battle_blob', 915, 2010, 3)] },
  },
} satisfies Record<string, { label: string; focus: Point; setup: SandboxSetup }>;

export type CombatScenarioId = keyof typeof combatScenarios;

export function spawnSandbox(setup: SandboxSetup, catalog: Catalog, field: Battlefield) {
  const ships: Ship[] = [];
  for (const [index, fixture] of setup.ships.entries()) {
    const unit = catalog.units.find(item => item.id === fixture.unitId && item.type === 'ship');
    if (!unit) throw new Error(`Unknown sandbox ship: ${fixture.unitId}`);
    const ship = spawnShip(`${fixture.owner}-sandbox-${index + 1}`, fixture.owner, unit, fixture, field, ships);
    if (!ship) throw new Error('No safe sandbox berth');
    ship.combat.stance = fixture.stance ?? 'defensive';
    ship.combat.hull = Math.max(0.01, Math.min(fixture.hull ?? unit.hull, unit.hull));
    if (ship.combat.stance === 'hold') ship.combat.mission = 'hold';
    ships.push(ship);
  }
  return ships;
}

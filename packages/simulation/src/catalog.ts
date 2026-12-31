import { z } from 'zod';
import { PLAYER_IDS } from '@star-realms/protocol';
import balanceSource from '../../../data/balance/BALANCE_CONFIG.json' with { type: 'json' };
import mapSource from '../../../data/maps/THE_FRONTIER.json' with { type: 'json' };
import unitSource from '../../../data/units/UNIT_DATABASE.json' with { type: 'json' };

import recoverySource from '../../../data/balance/RECOVERY.json' with { type: 'json' };
import { combatBalance } from './combat-balance';

const id = z.string().regex(/^[a-z][a-z0-9_]*$/);
const text = z.string().min(1);
const nonnegative = z.number().nonnegative();
const count = z.int().nonnegative();
const positive = z.number().positive();
const positiveCount = z.int().positive();

const recovery = z.strictObject({
  secondsByCost: z.record(z.string(), positiveCount),
  capacityBySize: z.array(positiveCount).length(6),
  overrides: z.record(id, z.strictObject({ seconds: positiveCount.optional(), capacity: positiveCount.optional() })),
}).parse(recoverySource);

const unitSchema = z.strictObject({
  id,
  name: text,
  faction: z.enum(['Neutral', 'Trade Federation', 'Blob', 'Machine Cult', 'Star Empire']),
  type: z.enum(['ship', 'base', 'outpost']),
  ship_class: z.enum(['Utility', 'Fighter', 'Frigate', 'Cruiser', 'Battlecruiser', 'Capital']).nullable(),
  original_quantity: count.nullable(),
  original_cost: count.nullable(),
  original_defense: count.nullable(),
  original_trade: count,
  original_combat: count,
  original_authority: count,
  original_ally: z.string(),
  original_special: z.string(),
  original_self_scrap: z.string(),
  market: z.enum(['starter', 'unlimited', 'finite']),
  trade_cost: count,
  capacity_used: count,
  capacity_provided: count,
  hull: positive,
  speed_relative: nonnegative,
  weapon_range: nonnegative,
  repair_seconds: nonnegative,
  deploy_seconds: nonnegative,
  sensor_radius: nonnegative,
  ally_radius: nonnegative,
  protection_radius: nonnegative,
  trade_value: nonnegative,
  combat_value: nonnegative,
  authority_value: nonnegative,
  ally_combat: nonnegative,
  ally_authority: nonnegative,
  last_stand_damage: nonnegative,
  last_stand_radius: nonnegative,
  default_role: z.enum(['Trade', 'Combat', 'Infrastructure', 'Support']),
  ability_cooldown_seconds: nonnegative.nullable(),
  jam_cooldown_seconds: nonnegative.nullable(),
  notes: z.string(),
  status: text,
  source: text,
});

const balanceSchema = z.strictObject({
  combat_interval_s: positive,
  authority_interval_s: positive,
  authority_multiplier: nonnegative,
  base_trade_interval_s: positive,
  ship_trade_multiplier: nonnegative,
  starting_trade: nonnegative,
  starting_authority: positive,
  starting_capacity: count,
  trade_row_slots: positiveCount,
  ship_ally_radius: nonnegative,
  base_ally_radius: nonnegative,
  outpost_radius: nonnegative,
  starting_route_round_trip_s: positive,
  jam_duration_s: nonnegative,
  jam_cooldown_s: nonnegative,
  repair_ability_cooldown_s: nonnegative,
  last_stand_radius: nonnegative,
  base_regen_delay_s: nonnegative,
  starting_scouts: count,
  starting_vipers: count,
  simulation_hz: positiveCount,
  visibility_hz: positiveCount,
  capture_seconds: positive,
  map_width: positive,
  map_height: positive,
  command_relay_cost: count,
  command_relay_capacity: count,
  route_yield_multipliers: z.strictObject({
    moon: nonnegative, mine: nonnegative, station: nonnegative, remote: nonnegative,
  }).readonly(),
  construction_radii: z.strictObject({
    homeworld: nonnegative, objective: nonnegative, base: nonnegative,
  }).readonly(),
  minimum_structure_spacing: nonnegative,
  enemy_homeworld_exclusion_radius: nonnegative,
  capture_radius: positive,
  station_passive_trade_per_minute: nonnegative,
  base_regen_per_second: nonnegative,
  ship_regen_per_second: nonnegative,
}).readonly();

const positionSchema = z.strictObject({ id, x: nonnegative, y: nonnegative });
const terrainSchema = positionSchema.extend({
  type: z.literal('asteroid_field'),
  radius: positive,
  blocksMovement: z.boolean(),
});
const objectiveSchema = positionSchema.extend({
  type: z.enum(['moon', 'mine', 'relay', 'station', 'stronghold', 'defense_station', 'salvage_field']),
  owner: id.nullable(),
  first_capture_trade: nonnegative,
  capacity_bonus: count,
  pirates: z.record(id, count).readonly(),
});

const mapSchema = z.strictObject({
  id,
  status: text,
  width: positive,
  height: positive,
  homeworlds: z.array(positionSchema.readonly()).length(2).readonly(),
  objectives: z.array(objectiveSchema.readonly()).readonly(),
  terrain: z.array(terrainSchema.readonly()).readonly(),
  pirate_types: z.record(id, z.strictObject({
    hull: positive, combat: nonnegative, speed: nonnegative, range: nonnegative,
  }).readonly()).readonly(),
}).readonly();

const sourceSchema = z.strictObject({
  catalog: z.object({ version: text, units: z.array(unitSchema.readonly()).readonly() }),
  balance: balanceSchema,
  map: mapSchema,
}).superRefine(({ catalog, balance, map }, ctx) => {
  const report = (path: (string | number)[], message: string) => {
    ctx.addIssue({ code: 'custom', path, message });
  };
  const unitIds = new Set<string>();
  let finiteQuantity = 0;
  for (const [index, unit] of catalog.units.entries()) {
    const path = ['catalog', 'units', index];
    if (unitIds.has(unit.id)) report([...path, 'id'], `Duplicate unit ID: ${unit.id}`);
    unitIds.add(unit.id);
    if (unit.type === 'ship') {
      if (!combatBalance.units[unit.id]) report(path, 'Missing physical size');
      if (!(recovery.overrides[unit.id]?.seconds ?? recovery.secondsByCost[unit.trade_cost])) {
        report(path, 'Missing repair duration');
      }
    }
    if (unit.market === 'finite') {
      if (!unit.original_quantity) report([...path, 'original_quantity'], 'Finite units require a positive quantity');
      finiteQuantity += unit.original_quantity ?? 0;
    }
  }
  if (finiteQuantity !== 80) report(['catalog', 'units'], `Expected 80 finite market cards, found ${finiteQuantity}`);
  for (const [unitId, market] of [['scout', 'starter'], ['viper', 'starter'], ['explorer', 'unlimited'], ['command_relay', 'unlimited']]) {
    if (!catalog.units.some(unit => unit.id === unitId && unit.market === market)) {
      report(['catalog', 'units'], `Missing required ${market} unit: ${unitId}`);
    }
  }

  if (balance.visibility_hz > balance.simulation_hz || balance.simulation_hz % balance.visibility_hz !== 0) {
    report(['balance', 'visibility_hz'], 'Visibility rate must divide the simulation rate');
  }
  if (map.width !== balance.map_width) report(['map', 'width'], 'Map width must match canonical balance');
  if (map.height !== balance.map_height) report(['map', 'height'], 'Map height must match canonical balance');

  const mapIds = new Set<string>();
  for (const group of ['homeworlds', 'objectives', 'terrain'] as const) {
    for (const [index, point] of map[group].entries()) {
      const path = ['map', group, index];
      if (mapIds.has(point.id)) report([...path, 'id'], `Duplicate map entity ID: ${point.id}`);
      mapIds.add(point.id);
      if (point.x > map.width) report([...path, 'x'], 'X coordinate is outside map bounds');
      if (point.y > map.height) report([...path, 'y'], 'Y coordinate is outside map bounds');
    }
  }
  const owners = new Set(map.homeworlds.map(homeworld => homeworld.id));
  for (const playerId of PLAYER_IDS) {
    if (!owners.has(playerId)) report(['map', 'homeworlds'], `Missing homeworld for player ${playerId}`);
  }
  for (const [index, field] of map.terrain.entries()) {
    if (field.x < field.radius || field.y < field.radius ||
        field.x + field.radius > map.width || field.y + field.radius > map.height) {
      report(['map', 'terrain', index, 'radius'], 'Terrain extent is outside map bounds');
    }
  }
  for (const [index, objective] of map.objectives.entries()) {
    const path = ['map', 'objectives', index];
    if (objective.owner !== null && !owners.has(objective.owner)) {
      report([...path, 'owner'], `Unknown homeworld: ${objective.owner}`);
    }
    for (const pirate of Object.keys(objective.pirates)) {
      if (!Object.hasOwn(map.pirate_types, pirate)) {
        report([...path, 'pirates', pirate], `Unknown pirate type: ${pirate}`);
      }
    }
  }
  for (const unit of catalog.units) {
    if ((unit.id === 'scout' || unit.id === 'viper') && (unit.type !== 'ship' || unit.speed_relative <= 0)) {
      report(['catalog', 'units'], `${unit.id} must be a ship with positive movement speed`);
    }
  }
  const relay = catalog.units.find(unit => unit.id === 'command_relay');
  if (relay && (relay.trade_cost !== balance.command_relay_cost || relay.capacity_provided !== balance.command_relay_capacity)) {
    report(['catalog', 'units'], 'Command Relay cost and capacity must match canonical balance');
  }
}).transform(({ catalog, balance, map }) => Object.freeze({
  version: catalog.version,
  units: Object.freeze(catalog.units.map(unit => {
    if (unit.type !== 'ship') return Object.freeze({ ...unit, capacity_used: 0 });
    const override = recovery.overrides[unit.id];
    const size = combatBalance.units[unit.id]!.size;
    return Object.freeze({ ...unit,
      repair_seconds: override?.seconds ?? recovery.secondsByCost[unit.trade_cost]!,
      capacity_used: override?.capacity ?? recovery.capacityBySize[size]!,
    });
  })),
  finiteQuantity: catalog.units.reduce((total, unit) => total + (unit.market === 'finite' ? unit.original_quantity ?? 0 : 0), 0),
  balance,
  map,
}));

export type Catalog = z.infer<typeof sourceSchema>;

export function validateCatalog(input: { catalog: unknown; balance: unknown; map: unknown }) {
  return sourceSchema.safeParse(input);
}

export function loadCatalog() {
  return validateCatalog({ catalog: unitSource, balance: balanceSource, map: mapSource });
}

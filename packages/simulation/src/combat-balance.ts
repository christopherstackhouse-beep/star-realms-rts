import { z } from 'zod';
import data from '../../../data/combat/PROTOTYPE_COMBAT.json' with { type: 'json' };
import type { UnitDesign } from './ships';

const positive = z.number().positive();
const role = z.enum(['support', 'fighter', 'interceptor', 'harassment', 'corvette', 'destroyer', 'cruiser', 'capital', 'artillery']);
const fraction = z.number().min(0).max(1);
export const combatBalance = z.strictObject({
  positioning: z.strictObject({ tolerance: positive, cooldownTicks: z.int().positive(), step: positive, spacing: positive }),
  sizePenalty: z.array(fraction).length(4),
  roles: z.record(role, z.strictObject({
    range: z.number().nonnegative(), preferred: fraction, curve: z.array(positive.max(1)).length(5),
    targets: z.array(z.union([role, z.literal('structure')])), adjust: z.boolean(),
  })),
  units: z.record(z.string(), z.strictObject({ sensor: positive.optional(), size: z.int().min(0).max(5), role, range: positive.optional() })),
  sensorScale: positive,
  weaponSensorMargin: positive,
  homeworldSensor: positive,
  aggressiveLeash: positive,
  defensiveLeash: positive,
  explicitLeash: positive,
  escortSpacing: positive,
  tradeSafety: z.strictObject({
    weaponBuffer: positive, reconAfterSeconds: positive, reviewSeconds: positive, safeSeconds: positive,
    stallSeconds: positive, minProgress: positive, failedWaypointSeconds: positive,
    maxDetourRatio: z.number().min(1), maxExtraDistance: positive,
  }),
  firingSeconds: z.strictObject({
    Utility: positive, Fighter: positive, Frigate: positive, Cruiser: positive,
    Battlecruiser: positive, Capital: positive,
  }),
}).parse(data);

const profiles = new Map(Object.entries(combatBalance.units).map(([id, assignment]) => {
  const defaults = combatBalance.roles[assignment.role];
  const range = assignment.range ?? defaults.range;
  return [id, { ...defaults, ...assignment, range, preferred: range * defaults.preferred }];
}));

export function profile(unit: UnitDesign) {
  const value = profiles.get(unit.sandboxBattery ? 'sandboxBattery' : unit.id);
  if (!value) throw new Error('Missing combat profile for ' + unit.id);
  return value;
}

export function weaponRange(unit: UnitDesign) {
  return unit.type === 'ship' && unit.combat_value > 0 ? profile(unit).range : 0;
}

// Null represents a homeworld. Structure hits and Last Stand never use size penalties.
export function effectiveness(source: UnitDesign, target: UnitDesign | null, gap: number) {
  if (target?.type !== 'ship' || !weaponRange(source)) return 1;
  const { size, range, curve } = profile(source);
  const difference = Math.min(3, Math.max(0, size - profile(target).size));
  const position = Math.max(0, Math.min(4, gap * 4 / range));
  const index = Math.min(3, Math.floor(position));
  const value = curve[index]! + (curve[index + 1]! - curve[index]!) * (position - index);
  return 1 - (1 - value) * combatBalance.sizePenalty[difference]!;
}

export function weaponPeriod(unit: UnitDesign, tickRate: number) {
  return Math.ceil(tickRate * combatBalance.firingSeconds[unit.ship_class ?? 'Utility']);
}

export function sensorRange(unit: UnitDesign) {
  const base = combatBalance.units[unit.id]?.sensor ?? unit.sensor_radius * combatBalance.sensorScale;
  return Math.max(base, weaponRange(unit) + combatBalance.weaponSensorMargin);
}

import { z } from 'zod';
import data from '../../../data/combat/PROTOTYPE_COMBAT.json' with { type: 'json' };
import type { UnitDesign } from './ships';

const positive = z.number().positive();
export const combatBalance = z.strictObject({
  rangeScale: positive,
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

export function weaponRange(unit: UnitDesign) {
  return unit.combat_value > 0 ? unit.weapon_range * combatBalance.rangeScale : 0;
}

export function weaponPeriod(unit: UnitDesign, tickRate: number) {
  return Math.ceil(tickRate * combatBalance.firingSeconds[unit.ship_class ?? 'Utility']);
}

export function sensorRange(unit: UnitDesign) {
  return Math.max(unit.sensor_radius * combatBalance.sensorScale, weaponRange(unit) + combatBalance.weaponSensorMargin);
}

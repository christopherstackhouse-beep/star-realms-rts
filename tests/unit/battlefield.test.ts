import { describe, expect, it } from 'vitest';
import { FORMATIONS } from '@star-realms/protocol';
import type { CommandPayload, PlayerId } from '@star-realms/protocol';
import { formationSlots, getBattlefield, loadCatalog, LocalMatchAdapter, Match } from '@star-realms/simulation';

const catalogResult = loadCatalog();
if (!catalogResult.success) throw catalogResult.error;
const catalog = catalogResult.data;
const field = getBattlefield(catalog.map);
const setup = (stress = false) => new LocalMatchAdapter(new Match({ matchId: 'battlefield', seed: 31, catalog, stress }));

function submit(match: LocalMatchAdapter, payload: CommandPayload, playerId: PlayerId = 'a') {
  const view = match.getProjection(playerId);
  return match.submit(playerId, { playerId, matchId: view.matchId, tick: view.tick, sequence: view.own.nextSequence, payload });
}

function move(match: LocalMatchAdapter, x: number, y: number, shipIds = ['a-scout-1']) {
  return submit(match, { type: 'move', target: { x, y }, shipIds, formation: 'balanced' });
}

function ship(match: LocalMatchAdapter, id = 'a-scout-1') {
  const result = match.getProjection('a').ships.find(candidate => candidate.id === id);
  if (!result) throw new Error(`Missing ship ${id}`);
  return result;
}

function coast(match: LocalMatchAdapter, steps: number) {
  for (let index = 0; index < steps; index += 1) match.step();
}

describe('Frontier battlefield', () => {
  it('starts two private fleets with eight Scouts and two Vipers near each homeworld', () => {
    const match = setup();
    for (const actor of ['a', 'b'] as const) {
      const home = field.homeworlds.find(point => point.id === actor)!;
      const view = match.getProjection(actor);
      expect(view.ships.filter(unit => unit.unitId === 'scout')).toHaveLength(8);
      expect(view.ships.filter(unit => unit.unitId === 'viper')).toHaveLength(2);
      expect(view.activeCapacity).toBe(10);
      expect(view.contractedCapacity).toBe(10);
      for (const unit of view.ships) {
        expect(unit.owner).toBe(actor);
        expect(Math.hypot(unit.x - home.x, unit.y - home.y)).toBeLessThan(360);
      }
    }
    expect(field.fields).toHaveLength(2);
    expect(field.fields.every(area => area.blocksMovement)).toBe(true);
    expect(field.obstacles.some(obstacle => obstacle.id === 'stronghold')).toBe(true);
    expect(match.getDevelopmentShips()).toHaveLength(20);
    expect(setup(true).getDevelopmentShips()).toHaveLength(200);
  });

  it('validates movement ownership, unique IDs, finite coordinates and bounds', () => {
    const match = setup();
    expect(move(match, 200, 200, ['b-scout-1'])).toEqual({ accepted: false, reason: 'invalid-ships' });
    expect(move(match, 200, 200, ['a-scout-1', 'a-scout-1'])).toEqual({ accepted: false, reason: 'invalid-ships' });
    expect(move(match, 200, 200, ['a-unknown'])).toEqual({ accepted: false, reason: 'invalid-ships' });
    expect(move(match, Infinity, 800)).toEqual({ accepted: false, reason: 'malformed' });
    expect(move(match, 200, -1)).toEqual({ accepted: false, reason: 'out-of-bounds' });
    expect(move(match, 6001, 4000)).toEqual({ accepted: false, reason: 'out-of-bounds' });
    expect(move(match, 1500, 1900)).toEqual({ accepted: true });
  });

  it('accelerates to catalog speed and decelerates to a stop at the destination', () => {
    const match = setup();
    const start = ship(match);
    const target = { x: start.x + 850, y: start.y };
    expect(move(match, target.x, target.y).accepted).toBe(true);
    const speeds: number[] = [];
    for (let step = 0; step < 290; step += 1) {
      match.step();
      speeds.push(ship(match).speed);
    }
    expect(speeds[0]).toBeGreaterThan(0);
    expect(speeds[0]).toBeLessThan(speeds[9]!);
    expect(Math.max(...speeds)).toBeCloseTo(catalog.units.find(unit => unit.id === 'scout')!.speed_relative);
    expect(speeds.some((speed, index) => speed > 0 && speed < speeds[index - 1]!)).toBe(true);
    expect(ship(match)).toMatchObject({ ...target, speed: 0, moving: false });
  });

  it('turns gradually, overrides previous orders and stays inside the full hull boundary', () => {
    const match = setup();
    expect(move(match, 2450, 1890).accepted).toBe(true);
    coast(match, 18);
    const first = ship(match);
    expect(move(match, 0, 0).accepted).toBe(true);
    match.step();
    const next = ship(match);
    expect(Math.abs(next.heading - first.heading)).toBeGreaterThan(0);
    expect(Math.abs(next.heading - first.heading)).toBeLessThan(0.15);
    for (let step = 0; step < 730; step += 1) {
      match.step();
      const position = ship(match);
      expect(position.x).toBeGreaterThanOrEqual(position.radius);
      expect(position.x).toBeLessThanOrEqual(field.width - position.radius);
      expect(position.y).toBeGreaterThanOrEqual(position.radius);
      expect(position.y).toBeLessThanOrEqual(field.height - position.radius);
    }
    expect(ship(match)).toMatchObject({ x: next.radius, y: next.radius, speed: 0, moving: false });
  });

  it('routes around the homeworld and reaches the other side without entering the obstacle', () => {
    const match = setup();
    const home = field.obstacles.find(zone => zone.id === 'a')!;
    expect(move(match, 215, home.y).accepted).toBe(true);
    let deviation = 0;
    for (let step = 0; step < 450; step += 1) {
      match.step();
      const unit = ship(match);
      deviation = Math.max(deviation, Math.abs(unit.y - home.y));
      expect(Math.hypot(unit.x - home.x, unit.y - home.y)).toBeGreaterThanOrEqual(home.radius + unit.radius - 1e-6);
    }
    expect(deviation).toBeGreaterThan(home.radius);
    expect(ship(match)).toMatchObject({ x: 215, y: home.y, moving: false });
  });

  it('produces identical routes from identical input and regroups a mixed fleet at Scout speed', () => {
    const a = setup();
    const b = setup();
    const ids = ['a-scout-1', 'a-viper-1', 'a-viper-2'];
    for (const match of [a, b]) {
      expect(submit(match, { type: 'create-fleet', name: 'Pathfinders', shipIds: ids, formation: 'wedge' }).accepted).toBe(true);
      match.step();
      expect(submit(match, { type: 'move-fleet', fleetId: 'a-fleet-1', target: { x: 2100, y: 2000 } }).accepted).toBe(true);
    }
    for (let step = 0; step < 420; step += 1) {
      a.step();
      b.step();
      expect(ship(a, 'a-viper-1').speed).toBeLessThanOrEqual(95);
    }
    expect(a.getProjection('a')).toEqual(b.getProjection('a'));
    const fleet = a.getProjection('a').fleets[0]!;
    const ships = fleet.shipIds.map(id => ship(a, id));
    expect(fleet.destination).toEqual({ x: 2100, y: 2000 });
    expect(ships.every(unit => !unit.moving)).toBe(true);
    expect(ships.reduce((total, unit) => total + unit.x, 0) / ships.length).toBeCloseTo(2100);
    expect(ships.reduce((total, unit) => total + unit.y, 0) / ships.length).toBeCloseTo(2000);
  });

  it('creates fleets, changes formations, transfers and removes membership without rewriting control groups', () => {
    const match = setup();
    const scout = 'a-scout-1';
    const viper = 'a-viper-1';
    expect(submit(match, { type: 'create-fleet', name: 'Alpha', shipIds: [scout, viper], formation: 'balanced' }).accepted).toBe(true);
    match.step();
    expect(submit(match, { type: 'assign-group', group: 3, shipIds: [scout, viper] }).accepted).toBe(true);
    match.step();
    expect(submit(match, { type: 'create-fleet', name: 'Bravo', shipIds: [viper], formation: 'spread' }).accepted).toBe(true);
    match.step();
    expect(submit(match, { type: 'fleet-formation', fleetId: 'a-fleet-1', formation: 'wedge' }, 'b'))
      .toEqual({ accepted: false, reason: 'invalid-fleet' });
    expect(submit(match, { type: 'fleet-formation', fleetId: 'a-fleet-1', formation: 'screen' }).accepted).toBe(true);
    match.step();
    expect(submit(match, { type: 'fleet-members', fleetId: 'a-fleet-2', action: 'remove', shipIds: [viper] }).accepted).toBe(true);
    match.step();
    expect(match.getProjection('a').fleets).toMatchObject([
      { id: 'a-fleet-1', name: 'Alpha', shipIds: [scout], formation: 'screen' },
      { id: 'a-fleet-2', name: 'Bravo', shipIds: [], formation: 'spread' },
    ]);
    expect(match.getProjection('a').controlGroups[3]).toEqual([scout, viper]);
    expect(match.getProjection('b').controlGroups).toEqual({});
    expect(match.getProjection('b').fleets).toEqual([]);
  });

  it('generates unique, centered and appropriately spaced slots for every formation', () => {
    const designs = [{ radius: 10 }, { radius: 18 }, { radius: 10 }, { radius: 10 }, { radius: 12 }, { radius: 13 }];
    const shapes = FORMATIONS.map(formation => formationSlots(designs, formation));
    expect(new Set(shapes.map(slots => JSON.stringify(slots))).size).toBe(4);
    for (const slots of shapes) {
      expect(slots).toHaveLength(designs.length);
      expect(slots.reduce((total, slot) => total + slot.x, 0)).toBeCloseTo(0);
      expect(slots.reduce((total, slot) => total + slot.y, 0)).toBeCloseTo(0);
      for (const [index, slot] of slots.entries()) {
        for (const other of slots.slice(index + 1)) {
          expect(Math.hypot(slot.x - other.x, slot.y - other.y)).toBeGreaterThan(36);
        }
      }
    }
  });
});

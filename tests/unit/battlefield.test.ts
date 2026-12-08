import { describe, expect, it } from 'vitest';
import { FORMATIONS } from '@star-realms/protocol';
import type { CommandPayload, PlayerId, Point, ShipProjection } from '@star-realms/protocol';
import { formationSlots, getBattlefield, loadCatalog, LocalMatchAdapter, Match } from '@star-realms/simulation';

const catalogResult = loadCatalog();
if (!catalogResult.success) throw catalogResult.error;
const catalog = catalogResult.data;
const field = getBattlefield(catalog.map);
const setup = (stress = false) => new LocalMatchAdapter(new Match({ matchId: 'battlefield', seed: 31, catalog, stress, autoTrade: false }));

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

function centroid(points: readonly Point[]) {
  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
  };
}

const formationIds = ['a-scout-2', 'a-scout-3', 'a-scout-6', 'a-viper-1', 'a-viper-2'];
const formationShips = (match: LocalMatchAdapter) => formationIds.map(id => ship(match, id));

function arrivalOffsets(units: readonly ShipProjection[], formation: (typeof FORMATIONS)[number], target: Point) {
  const center = centroid(units);
  const angle = Math.atan2(target.y - center.y, target.x - center.x);
  return formationSlots(units, formation).map(({ x, y }) => ({
    x: x * Math.cos(angle) - y * Math.sin(angle),
    y: x * Math.sin(angle) + y * Math.cos(angle),
  }));
}

function shapeError(units: readonly ShipProjection[], offsets: readonly Point[]) {
  const center = centroid(units);
  return Math.max(...units.map((unit, index) =>
    Math.hypot(unit.x - center.x - offsets[index]!.x, unit.y - center.y - offsets[index]!.y)));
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

  it('produces identical mixed-fleet routes from identical input', () => {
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
    }
    expect(a.getProjection('a')).toEqual(b.getProjection('a'));
    const fleet = a.getProjection('a').fleets[0]!;
    const ships = fleet.shipIds.map(id => ship(a, id));
    expect(fleet.destination).toEqual({ x: 2100, y: 2000 });
    expect(ships.every(unit => !unit.moving)).toBe(true);
    expect(ships.reduce((total, unit) => total + unit.x, 0) / ships.length).toBeCloseTo(2100);
    expect(ships.reduce((total, unit) => total + unit.y, 0) / ships.length).toBeCloseTo(2000);
  });

  it.each(FORMATIONS)('applies the %s formation to a stationary selection on the next tick', formation => {
    const match = setup();
    const start = formationShips(match);
    const center = centroid(start);
    const offsets = formationSlots(start, formation);
    expect(shapeError(start, offsets)).toBeGreaterThan(8);
    expect(submit(match, { type: 'formation', shipIds: ['b-scout-1'], formation }))
      .toEqual({ accepted: false, reason: 'invalid-ships' });
    expect(submit(match, { type: 'formation', shipIds: formationIds, formation })).toEqual({ accepted: true });

    match.step();
    expect(formationShips(match).some(unit => unit.moving)).toBe(true);
    coast(match, 180);
    const formed = formationShips(match);
    expect(formed.every(unit => !unit.moving)).toBe(true);
    expect(shapeError(formed, offsets)).toBeLessThan(0.1);
    expect(centroid(formed).x).toBeCloseTo(center.x);
    expect(centroid(formed).y).toBeCloseTo(center.y);
  });

  it('routes around the stronghold without pausing for cohesion and forms the wedge upon arrival', () => {
    const match = setup();
    const initial = formationShips(match);
    expect(submit(match, { type: 'move', shipIds: formationIds, formation: 'wedge',
      target: { x: 2080, y: centroid(initial).y } }).accepted).toBe(true);
    coast(match, 440);
    expect(formationShips(match).every(unit => !unit.moving)).toBe(true);

    // Travel on a horizontal line through the stronghold's footprint.
    const goal = { x: 3850, y: 2000 };
    const stronghold = field.obstacles.find(obstacle => obstacle.id === 'stronghold')!;
    expect(submit(match, { type: 'move', shipIds: formationIds, formation: 'wedge',
      target: { x: 2080, y: goal.y } }).accepted).toBe(true);
    coast(match, 260);
    expect(centroid(formationShips(match)).y).toBeCloseTo(goal.y);
    const offsets = formationSlots(formationShips(match), 'wedge');
    expect(submit(match, { type: 'move', shipIds: formationIds, formation: 'wedge', target: goal }).accepted).toBe(true);
    let openTicks = 0;
    let detourTicks = 0;
    const detours = new Set<string>();

    for (let step = 0; step < 780; step += 1) {
      match.step();
      const group = formationShips(match);
      const center = centroid(group);
      if (center.x > 2330 && center.x < 2650) {
        openTicks += 1;
      }
      if (Math.abs(center.x - stronghold.x) < 70) {
        detourTicks += 1;
      }
      for (const unit of group) {
        if (Math.abs(unit.x - stronghold.x) < 7 && Math.abs(unit.y - stronghold.y) > stronghold.radius) detours.add(unit.id);
        expect(Math.hypot(unit.x - stronghold.x, unit.y - stronghold.y))
          .toBeGreaterThanOrEqual(stronghold.radius + unit.radius - 1e-6);
      }
    }
    expect(openTicks).toBeGreaterThan(20);
    expect(detourTicks).toBeGreaterThan(10);
    expect(detours.size).toBe(formationIds.length);
    const formed = formationShips(match);
    expect(formed.every(unit => !unit.moving)).toBe(true);
    expect(shapeError(formed, offsets)).toBeLessThan(0.1);
    expect(centroid(formed).x).toBeCloseTo(goal.x);
    expect(centroid(formed).y).toBeCloseTo(goal.y);
  });

  it.each(FORMATIONS)('departs immediately and matches individual travel times in %s', formation => {
    const fleet = setup();
    const target = { x: 2780, y: 1840 };
    const start = formationShips(fleet);
    const offsets = arrivalOffsets(start, formation, target);
    const reference = formationIds.map((id, index) => {
      const solo = setup();
      const slot = { x: target.x + offsets[index]!.x, y: target.y + offsets[index]!.y };
      expect(move(solo, slot.x, slot.y, [id]).accepted).toBe(true);
      return { solo, slot, id, fleetTicks: 0, soloTicks: 0, maxSpeed: 0 };
    });

    expect(submit(fleet, { type: 'move', shipIds: formationIds, formation, target }).accepted).toBe(true);
    let previous = start;
    for (let tick = 1; tick <= 580; tick += 1) {
      fleet.step();
      const group = formationShips(fleet);
      for (const [index, baseline] of reference.entries()) {
        baseline.solo.step();
        const individual = ship(baseline.solo, baseline.id);
        const member = group[index]!;
        baseline.maxSpeed = Math.max(baseline.maxSpeed, member.speed);
        if (!member.moving && !baseline.fleetTicks) baseline.fleetTicks = tick;
        if (!individual.moving && !baseline.soloTicks) baseline.soloTicks = tick;
        if (tick === 1 || (tick > 25 && member.x < baseline.slot.x - 110)) {
          expect(member.x).toBeGreaterThan(previous[index]!.x);
          expect(member.speed).toBeGreaterThan(tick === 1 ? 0 : 85);
        }
      }
      previous = group;
      if (reference.every(unit => unit.fleetTicks && unit.soloTicks)) break;
    }

    for (const [index, baseline] of reference.entries()) {
      expect(baseline.fleetTicks).toBeGreaterThan(0);
      expect(baseline.soloTicks).toBeGreaterThan(0);
      expect(Math.abs(baseline.fleetTicks - baseline.soloTicks)).toBeLessThanOrEqual(4);
      expect(baseline.maxSpeed).toBeCloseTo(start[index]!.unitId === 'scout' ? 95 : 100);
      expect(ship(fleet, baseline.id)).toMatchObject({ ...baseline.slot, moving: false, speed: 0 });
    }
  });

  it('replaces a stationary reformation and successive fleet destinations near the map edge', () => {
    const match = setup();
    expect(submit(match, { type: 'formation', shipIds: formationIds, formation: 'spread' }).accepted).toBe(true);
    match.step();
    expect(formationShips(match).some(unit => unit.moving)).toBe(true);

    expect(move(match, 2200, 1950, formationIds).accepted).toBe(true);
    coast(match, 24);
    const underway = formationShips(match);
    const goal = { x: 0, y: field.height };
    const offsets = arrivalOffsets(underway, 'spread', goal);
    expect(submit(match, { type: 'move', shipIds: formationIds, formation: 'spread', target: goal }).accepted).toBe(true);
    coast(match, 42);
    expect(centroid(formationShips(match)).y).toBeGreaterThan(centroid(underway).y + 35);

    for (let tick = 0; tick < 630; tick += 1) {
      match.step();
      for (const unit of formationShips(match)) {
        expect(unit.x).toBeGreaterThanOrEqual(unit.radius - 1e-6);
        expect(unit.x).toBeLessThanOrEqual(field.width - unit.radius + 1e-6);
        expect(unit.y).toBeGreaterThanOrEqual(unit.radius - 1e-6);
        expect(unit.y).toBeLessThanOrEqual(field.height - unit.radius + 1e-6);
      }
    }
    const group = formationShips(match);
    expect(group.every(unit => !unit.moving && unit.speed === 0)).toBe(true);
    expect(centroid(group).x).toBeLessThan(200);
    expect(centroid(group).y).toBeGreaterThan(field.height - 200);
    expect(shapeError(group, offsets)).toBeLessThan(0.1);
    coast(match, 120);
    expect(formationShips(match)).toEqual(group);
  });

  it('settles into formation near an obstructed destination', () => {
    const match = setup();
    const stronghold = field.obstacles.find(obstacle => obstacle.id === 'stronghold')!;
    const target = { x: stronghold.x, y: stronghold.y };
    const offsets = arrivalOffsets(formationShips(match), 'screen', target);
    expect(submit(match, { type: 'move', shipIds: formationIds, formation: 'screen', target }).accepted).toBe(true);
    coast(match, 820);
    const group = formationShips(match);
    expect(group.every(unit => !unit.moving)).toBe(true);
    expect(shapeError(group, offsets)).toBeLessThan(0.1);
    const center = centroid(group);
    expect(Math.hypot(center.x - target.x, center.y - target.y)).toBeLessThan(220);
    for (const unit of group) {
      expect(Math.hypot(unit.x - stronghold.x, unit.y - stronghold.y)).toBeGreaterThan(stronghold.radius + unit.radius);
    }
    coast(match, 80);
    expect(formationShips(match)).toEqual(group);
  });

  it('reforms a named fleet in motion without dropping its destination', () => {
    const match = setup();
    const target = { x: 2100, y: 1900 };
    expect(submit(match, { type: 'create-fleet', name: 'Alpha', shipIds: formationIds, formation: 'wedge' }).accepted).toBe(true);
    match.step();
    expect(submit(match, { type: 'move-fleet', fleetId: 'a-fleet-1', target }).accepted).toBe(true);
    coast(match, 110);
    let before = formationShips(match);
    expect(before.every(unit => unit.speed > 85)).toBe(true);
    expect(submit(match, { type: 'fleet-formation', fleetId: 'a-fleet-1', formation: 'spread' }).accepted).toBe(true);
    for (let step = 0; step < 50; step += 1) {
      match.step();
      const current = formationShips(match);
      for (const [index, unit] of current.entries()) {
        expect(unit.x).toBeGreaterThan(before[index]!.x);
        expect(unit.speed).toBeGreaterThan(85);
      }
      before = current;
    }
    coast(match, 420);
    const formed = formationShips(match);
    expect(formed.every(unit => !unit.moving)).toBe(true);
    expect(centroid(formed).x).toBeCloseTo(target.x);
    expect(centroid(formed).y).toBeCloseTo(target.y);
    expect(match.getProjection('a').fleets[0]).toMatchObject({ formation: 'spread', destination: target });
    const pairDistance = Math.hypot(formed[0]!.x - formed[1]!.x, formed[0]!.y - formed[1]!.y);
    expect(pairDistance).toBeCloseTo(44 * 2.2);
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

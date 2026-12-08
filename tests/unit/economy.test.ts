import { describe, expect, it } from 'vitest';
import type { CommandPayload, PlayerId, PlayerProjection } from '@star-realms/protocol';
import { getBattlefield, loadCatalog, Match } from '@star-realms/simulation';
import prototypeDeck from '../../data/market/PROTOTYPE_DECK.json';

const loaded = loadCatalog();
if (!loaded.success) throw loaded.error;
const catalog = loaded.data;
const field = getBattlefield(catalog.map);
const unit = (id: string) => catalog.units.find(item => item.id === id)!;

function setup(trade = 0, capacity = 30, seed = 42, autoTrade = true) {
  return new Match({
    matchId: 'economy', seed, autoTrade,
    catalog: { ...catalog, balance: { ...catalog.balance, starting_trade: trade, starting_capacity: capacity } },
  });
}

function submit(match: Match, payload: CommandPayload, playerId: PlayerId = 'a') {
  const view = match.getProjection(playerId);
  return match.submit(playerId, {
    playerId, matchId: view.matchId, sequence: view.own.nextSequence, tick: view.tick, payload,
  });
}

const buy = (match: Match, offerId: string, player: PlayerId = 'a') => submit(match, { type: 'purchase', offerId }, player);
const scout = (view: PlayerProjection) => view.ships.find(ship => ship.unitId === 'scout')!;
function stepTo(match: Match, target: number) {
  for (let tick = match.getProjection('a').tick; tick < target; tick += 1) match.step();
}

describe('automated Trade', () => {
  it('loads cargo independently and credits each Scout only at its home berth on the return tick', () => {
    const match = setup();
    const initial = match.getProjection('a');
    const docks = new Map(initial.ships.map(ship => [ship.id, ship]));
    expect(initial.ships.filter(ship => ship.activity === 'outbound')).toHaveLength(8);
    expect(initial.ships.filter(ship => ship.activity === 'idle')).toHaveLength(2);
    expect(initial.own.trade).toBe(0);
    let balance = 0;
    let observedCargo = false;
    for (let tick = 1; tick <= 600; tick += 1) {
      match.step();
      const view = match.getProjection('a');
      const newDeposits = view.deposits.filter(deposit => deposit.tick === tick);
      if (view.ships.some(ship => ship.activity === 'returning' && ship.cargo === 0.25)) observedCargo = true;
      for (const deposit of newDeposits) {
        const ship = view.ships.find(candidate => candidate.id === deposit.shipId)!;
        const dock = docks.get(deposit.shipId)!;
        expect(Math.hypot(ship.x - dock.x, ship.y - dock.y)).toBeLessThan(0.1);
        expect(ship.cargo).toBe(0);
        expect(deposit.amount).toBe(0.25);
        expect(deposit.tick / view.tickRate).toBeGreaterThan(22);
        expect(deposit.tick / view.tickRate).toBeLessThan(28);
      }
      balance += newDeposits.length * 0.25;
      expect(view.own.trade).toBe(balance);
    }
    expect(observedCargo).toBe(true);
    const home = match.getProjection('a');
    const rival = match.getProjection('b');
    expect(home.own.trade).toBe(2);
    expect(home.deposits).toHaveLength(8);
    expect(new Set(home.deposits.map(deposit => deposit.tick)).size).toBeGreaterThan(1);
    expect(rival.own.trade).toBe(2);
    expect(rival.deposits.every(deposit => deposit.shipId.startsWith('b-'))).toBe(true);
    stepTo(match, 1160);
    expect(match.getProjection('a').own.trade).toBeGreaterThanOrEqual(4);
  });

  it('manual movement interrupts cargo runs until the player resumes automatic trading', () => {
    const match = setup();
    const ship = scout(match.getProjection('a'));
    for (let tick = 0; tick < 380 && scout(match.getProjection('a')).cargo === 0; tick += 1) match.step();
    expect(scout(match.getProjection('a')).cargo).toBe(0.25);
    const target = { x: 1050, y: 1780 };
    expect(submit(match, { type: 'move', shipIds: [ship.id], target, formation: 'balanced' })).toEqual({ accepted: true });
    match.step();
    expect(scout(match.getProjection('a'))).toMatchObject({ activity: 'moving', cargo: 0 });
    stepTo(match, 650);
    expect(scout(match.getProjection('a'))).toMatchObject({ ...target, activity: 'idle', cargo: 0 });
    expect(match.getProjection('a').deposits.some(deposit => deposit.shipId === ship.id)).toBe(false);
    expect(submit(match, { type: 'trade', shipIds: ['a-viper-1'], enabled: true })).toEqual({ accepted: false, reason: 'not-trade-capable' });
    expect(submit(match, { type: 'trade', shipIds: [ship.id], enabled: true })).toEqual({ accepted: true });
    match.step();
    expect(scout(match.getProjection('a')).activity).toBe('outbound');
    stepTo(match, 1250);
    expect(match.getProjection('a').deposits.some(deposit => deposit.shipId === ship.id)).toBe(true);
  });
});

describe('shared marketplace and deployment', () => {
  it('seeds five public slots and preserves the exact quantities through replenishment and exhaustion', () => {
    const match = setup(100, 100, 42, false);
    const initial = match.getProjection('a').market;
    expect(initial.slots).toHaveLength(5);
    expect(initial.slots.every(Boolean)).toBe(true);
    expect(setup(0, 30, 42).getProjection('a').market).toEqual(initial);
    expect(setup(0, 30, 43).getProjection('a').market).not.toEqual(initial);
    expect(match.getProjection('b').market).toEqual(initial);

    const quantities = new Map<string, number>();
    const instances = new Set<string>();
    const expected = prototypeDeck.reduce((total, id) => total + unit(id).original_quantity!, 0);
    const remaining = () => match.getProjection('a').market;
    for (let i = 0; i < expected; i += 1) {
      const before = remaining();
      const index = before.slots.findIndex(Boolean);
      const offer = before.slots[index]!;
      expect(instances.has(offer.id)).toBe(false);
      instances.add(offer.id);
      quantities.set(offer.unitId, (quantities.get(offer.unitId) ?? 0) + 1);
      expect(buy(match, offer.id)).toEqual({ accepted: true });
      match.step();
      const after = remaining();
      if (before.remaining) {
        expect(after.slots[index]?.id).toBeDefined();
        expect(after.remaining).toBe(before.remaining - 1);
      }
      expect(after.slots[index]?.id).not.toBe(offer.id);
      expect(match.getProjection('b').market).toEqual(after);
    }
    expect(remaining()).toEqual({ slots: Array.from({ length: 5 }, () => null), remaining: 0 });
    expect(Object.fromEntries(quantities)).toEqual(Object.fromEntries(prototypeDeck.map(id => [id, unit(id).original_quantity])));
    for (let i = 0; i < 11; i += 1) {
      expect(buy(match, 'explorer')).toEqual({ accepted: true });
      match.step();
    }
    expect(match.getProjection('a').deployments.filter(item => item.unitId === 'explorer')).toHaveLength(11);
    expect(remaining().slots.every(slot => slot === null)).toBe(true);
  });

  it('validates configurable prototype designs and derives their quantities from the catalog', () => {
    const options = { matchId: 'subset', seed: 5, catalog };
    const small = new Match({ ...options, marketUnitIds: ['cutter', 'imperial_fighter'] });
    expect(small.getProjection('a').market.remaining).toBe(1);
    expect(() => new Match({ ...options, marketUnitIds: ['cutter', 'cutter'] })).toThrow(/Duplicate/);
    expect(() => new Match({ ...options, marketUnitIds: ['trading_post', 'cutter'] })).toThrow(/Invalid/);
  });

  it('spends whole costs from a fractional balance and uses a different ship-specific delay', () => {
    const funded = setup(6.25, 30, 43, false);
    const battleBlob = funded.getProjection('a').market.slots.find(card => card?.unitId === 'battle_blob');
    expect(battleBlob).toBeDefined();
    expect(buy(funded, battleBlob!.id)).toEqual({ accepted: true });
    funded.step();
    const queued = funded.getProjection('a');
    expect(queued.own.trade).toBe(0.25);
    expect(queued.contractedCapacity).toBe(14);
    const deployment = queued.deployments[0]!;
    expect(deployment.readyTick - deployment.orderedTick).toBe(25 * queued.tickRate);
    stepTo(funded, deployment.readyTick);
    expect(funded.getProjection('a').ships.find(ship => ship.id === deployment.shipId)?.unitId).toBe('battle_blob');
  });

  it('rejects unfunded, unavailable and disabled offers without changing balances or the market', () => {
    const match = setup();
    const before = match.getProjection('a');
    expect(buy(match, 'explorer')).toEqual({ accepted: false, reason: 'insufficient-trade' });
    expect(buy(match, 'unknown')).toEqual({ accepted: false, reason: 'offer-unavailable' });
    expect(buy(match, 'command_relay')).toEqual({ accepted: false, reason: 'construction-unavailable' });
    expect(match.getProjection('a')).toEqual(before);
  });

  it('resolves simultaneous stock claims once and rejects repeats and queued overspending', () => {
    const match = setup(12);
    const card = match.getProjection('a').market.slots[0]!;
    const cost = unit(card.unitId).trade_cost;
    expect(buy(match, card.id, 'b')).toEqual({ accepted: true });
    expect(buy(match, card.id, 'a')).toEqual({ accepted: true });
    match.step();
    const a = match.getProjection('a');
    const b = match.getProjection('b');
    expect(a.lastPurchase).toMatchObject({ offerId: card.id, result: 'purchased' });
    expect(b.lastPurchase).toMatchObject({ offerId: card.id, result: 'offer-unavailable' });
    expect(a.own.trade).toBe(12 - cost);
    expect(b.own.trade).toBe(12);
    expect(a.deployments).toHaveLength(1);
    expect(b.deployments).toHaveLength(0);
    expect(buy(match, card.id)).toEqual({ accepted: false, reason: 'offer-unavailable' });

    const funded = setup(2);
    const explorer = { type: 'purchase', offerId: 'explorer' };
    const envelope = { playerId: 'a', matchId: 'economy', sequence: 1, tick: 0, payload: explorer };
    expect(funded.submit('a', envelope)).toEqual({ accepted: true });
    expect(funded.submit('a', envelope)).toEqual({ accepted: false, reason: 'out-of-sequence' });
    expect(funded.submit('a', { ...envelope, sequence: 2, tick: 1 })).toEqual({ accepted: true });
    stepTo(funded, 2);
    expect(funded.getProjection('a')).toMatchObject({ own: { trade: 0 }, lastPurchase: { result: 'insufficient-trade' } });
    expect(funded.getProjection('a').deployments).toHaveLength(1);
  });

  it('reserves contracted capacity until catalog-timed safe deployment with stable identity', () => {
    const match = setup(100, 11, 42, false);
    expect(buy(match, 'explorer')).toEqual({ accepted: true });
    match.step();
    const pending = match.getProjection('a');
    const order = pending.deployments[0]!;
    expect(pending.own.trade).toBe(98);
    expect(pending.activeCapacity).toBe(10);
    expect(pending.contractedCapacity).toBe(11);
    expect(order.readyTick - order.orderedTick).toBe(unit('explorer').deploy_seconds * pending.tickRate);
    expect(buy(match, 'explorer')).toEqual({ accepted: false, reason: 'insufficient-capacity' });
    stepTo(match, order.readyTick - 1);
    expect(match.getProjection('a').ships.some(ship => ship.id === order.shipId)).toBe(false);
    match.step();
    const ready = match.getProjection('a');
    const deployed = ready.ships.find(ship => ship.id === order.shipId)!;
    expect(ready.activeCapacity).toBe(11);
    expect(ready.contractedCapacity).toBe(11);
    expect(ready.deployments).toEqual([]);
    expect(deployed).toMatchObject({ owner: 'a', unitId: 'explorer' });
    expect(deployed.x).toBeGreaterThan(600);
    expect(Math.hypot(deployed.x - 600, deployed.y - 2000)).toBeLessThan(550);
    for (const obstruction of field.obstacles) {
      expect(Math.hypot(deployed.x - obstruction.x, deployed.y - obstruction.y)).toBeGreaterThan(obstruction.radius + deployed.radius);
    }
    for (const other of ready.ships.filter(ship => ship.id !== deployed.id)) {
      expect(Math.hypot(deployed.x - other.x, deployed.y - other.y)).toBeGreaterThan(other.radius + deployed.radius);
    }
  });
});

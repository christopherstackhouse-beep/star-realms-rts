import { EffectHistory } from '../../apps/client/src/effect-profiles';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { expect, it } from 'vitest';
import {
  COMMAND_MESSAGE, COMMAND_RESULT_MESSAGE, FOUNDATION_ROOM, PROJECTION_MESSAGE,
} from '@star-realms/protocol';
import type { Command, CommandResult, PlayerProjection } from '@star-realms/protocol';
import { combatScenarios, LocalMatchAdapter, Match } from '@star-realms/simulation';
import { foundationCatalog, FoundationRoom } from '../../apps/server/src/foundation-room';
import { createFoundationServer } from '../../apps/server/src/server';

class ManualFoundationRoom extends FoundationRoom {
  protected override createSeed() { return 42; }
  protected override scheduleTicks() {}

  step() {
    this.advance();
  }
}

function nextMessage<T>(room: Room, type: string): Promise<T> {
  return new Promise(resolve => {
    const unsubscribe = room.onMessage<T>(type, payload => {
      unsubscribe();
      resolve(payload);
    });
  });
}

it('runs the same movement and economy over Colyseus while isolating each player view', async () => {
  const server = createFoundationServer(ManualFoundationRoom);
  const connections: Room[] = [];
  try {
    await server.listen(0, '127.0.0.1');
    const address = server.transport.server?.address();
    if (!address || typeof address === 'string') throw new Error('Expected a bound TCP port');
    const url = `http://127.0.0.1:${address.port}`;

    expect(await (await fetch(`${url}/health`)).json()).toEqual({ status: 'ok', catalogUnits: 50, tickRate: 20 });

    const joinedA = await new Client(url).joinOrCreate(FOUNDATION_ROOM, {
      playerId: 'b',
      sandbox: { ships: [], authority: { a: 1 }, raiders: [{ owner: 'b', unitId: 'viper', x: 800, y: 1080 }] },
      revealBattlefield: true, paused: true, speed: 2,
    });
    connections.push(joinedA);
    const initialA = await nextMessage<PlayerProjection>(joinedA, PROJECTION_MESSAGE);
    const joinedB = await new Client(url).joinById(joinedA.roomId);
    connections.push(joinedB);
    const initialB = await nextMessage<PlayerProjection>(joinedB, PROJECTION_MESSAGE);

    const room = matchMaker.getLocalRoomById(joinedA.roomId);
    if (!(room instanceof ManualFoundationRoom)) throw new Error('Expected the test foundation room');

    const local = new LocalMatchAdapter(new Match({
      matchId: joinedA.roomId, seed: 42, catalog: foundationCatalog(),
    }));
    expect(initialA).toEqual(local.getProjection('a'));
    expect(initialB).toEqual(local.getProjection('b'));

    const firstA = nextMessage<PlayerProjection>(joinedA, PROJECTION_MESSAGE);
    const firstB = nextMessage<PlayerProjection>(joinedB, PROJECTION_MESSAGE);
    room.step();
    local.step();
    expect(await firstA).toEqual(local.getProjection('a'));
    expect(await firstB).toEqual(local.getProjection('b'));

    const probe: Command = {
      playerId: 'a', matchId: joinedA.roomId, sequence: 1, tick: 2, payload: { type: 'probe' },
    };

    const spoofed = nextMessage<CommandResult>(joinedB, COMMAND_RESULT_MESSAGE);
    joinedB.send(COMMAND_MESSAGE, probe);
    expect(await spoofed).toEqual({ accepted: false, reason: 'wrong-player' });

    const accepted = nextMessage<CommandResult>(joinedA, COMMAND_RESULT_MESSAGE);
    joinedA.send(COMMAND_MESSAGE, probe);
    expect(await accepted).toEqual(local.submit('a', probe));
    expect(local.getProjection('a').own.nextSequence).toBe(2);

    for (let i = 0; i < 5; i += 1) {
      const afterA = nextMessage<PlayerProjection>(joinedA, PROJECTION_MESSAGE);
      const afterB = nextMessage<PlayerProjection>(joinedB, PROJECTION_MESSAGE);
      room.step();
      local.step();
      const viewA = await afterA;
      const viewB = await afterB;
      expect(viewA).toEqual(local.getProjection('a'));
      expect(viewB).toEqual(local.getProjection('b'));
      expect(JSON.stringify(viewB)).not.toContain(String(viewA.own.privateFixture));
    }
    expect(local.getProjection('a').own.lastProbe).not.toBeNull();
    expect(local.getProjection('b').own.lastProbe).toBeNull();

    const beforeMove = local.getProjection('a');
    const move: Command = {
      playerId: 'a', matchId: joinedA.roomId, sequence: beforeMove.own.nextSequence, tick: beforeMove.tick,
      payload: { type: 'move', target: { x: 1510, y: 1886 }, shipIds: ['a-scout-1', 'a-scout-5', 'a-viper-1'], formation: 'balanced' },
    };
    const rejected = nextMessage<CommandResult>(joinedB, COMMAND_RESULT_MESSAGE);
    joinedB.send(COMMAND_MESSAGE, { ...move, playerId: 'b', sequence: 1 });
    expect(await rejected).toEqual({ accepted: false, reason: 'invalid-ships' });
    const movementResult = nextMessage<CommandResult>(joinedA, COMMAND_RESULT_MESSAGE);
    joinedA.send(COMMAND_MESSAGE, move);
    expect(local.submit('a', move)).toEqual({ accepted: true });
    expect(await movementResult).toEqual({ accepted: true });
    for (let step = 0; step < 12; step += 1) {
      const nextA = nextMessage<PlayerProjection>(joinedA, PROJECTION_MESSAGE);
      const nextB = nextMessage<PlayerProjection>(joinedB, PROJECTION_MESSAGE);
      room.step();
      local.step();
      expect(await nextA).toEqual(local.getProjection('a'));
      expect((await nextB).ships.every(ship => ship.owner === 'b')).toBe(true);
    }
    expect(local.getProjection('a').ships[0]!.x).toBeGreaterThan(beforeMove.ships[0]!.x);

    const beforeFormation = local.getProjection('a');
    const scouts = ['a-scout-2', 'a-scout-3', 'a-scout-4'];
    const formation: Command = {
      ...move, sequence: beforeFormation.own.nextSequence, tick: beforeFormation.tick,
      payload: { type: 'formation', shipIds: scouts, formation: 'wedge' },
    };
    const formationResult = nextMessage<CommandResult>(joinedA, COMMAND_RESULT_MESSAGE);
    joinedA.send(COMMAND_MESSAGE, formation);
    expect(local.submit('a', formation)).toEqual({ accepted: true });
    expect(await formationResult).toEqual({ accepted: true });
    const formedA = nextMessage<PlayerProjection>(joinedA, PROJECTION_MESSAGE);
    const formedB = nextMessage<PlayerProjection>(joinedB, PROJECTION_MESSAGE);
    room.step();
    local.step();
    expect(await formedA).toEqual(local.getProjection('a'));
    expect(await formedB).toEqual(local.getProjection('b'));
    expect(local.getProjection('a').ships.filter(ship => scouts.includes(ship.id) && ship.moving)).toHaveLength(scouts.length);

    const beforeTrade = local.getProjection('a');
    const resume: Command = {
      ...move, tick: beforeTrade.tick, sequence: beforeTrade.own.nextSequence,
      payload: { type: 'trade', enabled: true, shipIds: beforeTrade.ships.filter(ship => ship.unitId === 'scout').map(ship => ship.id) },
    };
    const resumed = nextMessage<CommandResult>(joinedA, COMMAND_RESULT_MESSAGE);
    joinedA.send(COMMAND_MESSAGE, resume);
    expect(local.submit('a', resume)).toEqual({ accepted: true });
    expect(await resumed).toEqual({ accepted: true });

    // Advance the actual room and local adapter through an earned Trade cycle,
    // then send simultaneous purchases through both WebSocket connections.
    const waitForTick = (connection: Room, tick: number) => new Promise<PlayerProjection>(resolve => {
      const unsubscribe = connection.onMessage<PlayerProjection>(PROJECTION_MESSAGE, view => {
        if (view.tick === tick) { unsubscribe(); resolve(view); }
      });
    });
    const earnedA = waitForTick(joinedA, 650);
    const earnedB = waitForTick(joinedB, 650);
    for (let tick = local.getProjection('a').tick; tick < 650; tick += 1) { room.step(); local.step(); }
    const fundedA = await earnedA;
    const fundedB = await earnedB;
    expect(fundedA).toEqual(local.getProjection('a'));
    expect(fundedB).toEqual(local.getProjection('b'));
    const offer = fundedA.market.slots.find(card => card?.unitId === 'imperial_fighter' ||
      card?.unitId === 'trade_bot' || card?.unitId === 'blob_fighter')!;
    expect(offer).toBeTruthy();
    for (const [connection, view] of [[joinedB, fundedB], [joinedA, fundedA]] as const) {
      const order: Command = {
        playerId: view.playerId, matchId: view.matchId, tick: view.tick, sequence: view.own.nextSequence,
        payload: { type: 'purchase', offerId: offer.id },
      };
      const accepted = nextMessage<CommandResult>(connection, COMMAND_RESULT_MESSAGE);
      connection.send(COMMAND_MESSAGE, order);
      expect(local.submit(view.playerId, order)).toEqual({ accepted: true });
      expect(await accepted).toEqual({ accepted: true });
    }
    const settledA = nextMessage<PlayerProjection>(joinedA, PROJECTION_MESSAGE);
    const settledB = nextMessage<PlayerProjection>(joinedB, PROJECTION_MESSAGE);
    room.step();
    local.step();
    const winner = await settledA;
    const runnerUp = await settledB;
    expect(winner).toEqual(local.getProjection('a'));
    expect(runnerUp).toEqual(local.getProjection('b'));
    expect(winner.market).toEqual(runnerUp.market);
    expect(winner.lastPurchase?.result).toBe('purchased');
    expect(runnerUp.lastPurchase?.result).toBe('offer-unavailable');
    expect(runnerUp.own.trade).toBe(fundedB.own.trade);
    expect(runnerUp.deployments).toEqual([]);
    expect(runnerUp.deposits.every(deposit => deposit.shipId.startsWith('b-'))).toBe(true);

    const deployment = winner.deployments[0]!;
    const deployedA = waitForTick(joinedA, deployment.readyTick);
    const afterDeploymentB = waitForTick(joinedB, deployment.readyTick);
    for (let tick = winner.tick; tick < deployment.readyTick; tick += 1) { room.step(); local.step(); }
    const finalA = await deployedA;
    expect(finalA).toEqual(local.getProjection('a'));
    expect(finalA.ships.some(ship => ship.id === deployment.shipId)).toBe(true);
    expect((await afterDeploymentB).ships.some(ship => ship.id === deployment.shipId)).toBe(false);

    // A join option must not change the authoritative setup. Send both
    // starting Vipers toward an engagement and compare addressed combat views.
    expect(initialA.own.authority).toBe(50);
    expect(initialA.ships).toHaveLength(10);
    const startCombat = finalA.tick;
    for (const [playerId, connection] of [['a', joinedA], ['b', joinedB]] as const) {
      const current = local.getProjection(playerId);
      const order: Command = {
        playerId, matchId: current.matchId, tick: startCombat, sequence: current.own.nextSequence,
        payload: { type: 'move', shipIds: [`${playerId}-viper-1`], formation: 'balanced',
          target: { x: playerId === 'a' ? 2340 : 2390, y: 2000 } },
      };
      const receipt = nextMessage<CommandResult>(connection, COMMAND_RESULT_MESSAGE);
      connection.send(COMMAND_MESSAGE, order);
      expect(local.submit(playerId, order)).toEqual({ accepted: true });
      expect(await receipt).toEqual({ accepted: true });
    }
    const checkTick = startCombat + 720;
    const contactA = waitForTick(joinedA, checkTick);
    const contactB = waitForTick(joinedB, checkTick);
    for (let tick = startCombat; tick < checkTick; tick += 1) { room.step(); local.step(); }
    const [combatA, combatB] = await Promise.all([contactA, contactB]);
    expect(combatA).toEqual(local.getProjection('a'));
    expect(combatB).toEqual(local.getProjection('b'));
    expect(combatA.ships.some(ship => ship.id === 'b-viper-1')).toBe(true);
    expect(combatA.ships.some(ship => ship.id === 'b-viper-2')).toBe(false);
    expect(combatA.ships.some(ship => ship.id === 'a-viper-1' && ship.hull < ship.maxHull)).toBe(true);

    const sandboxAttempt = nextMessage<CommandResult>(joinedA, COMMAND_RESULT_MESSAGE);
    joinedA.send(COMMAND_MESSAGE, {
      playerId: 'a', matchId: combatA.matchId, tick: combatA.tick, sequence: combatA.own.nextSequence,
      payload: { type: 'sandbox-raid', active: true },
    });
    expect(await sandboxAttempt).toEqual({ accepted: false, reason: 'malformed' });
    expect(local.setSandboxRaid(true)).toBe(false);

    const raidOrder: Command = {
      playerId: 'b', matchId: combatB.matchId, tick: combatB.tick, sequence: combatB.own.nextSequence,
      payload: { type: 'move', shipIds: ['b-viper-2'], target: { x: 800, y: 1080 }, formation: 'balanced' },
    };
    const raidReceipt = nextMessage<CommandResult>(joinedB, COMMAND_RESULT_MESSAGE);
    joinedB.send(COMMAND_MESSAGE, raidOrder);
    expect(local.submit('b', raidOrder)).toEqual({ accepted: true });
    expect(await raidReceipt).toEqual({ accepted: true });
    const recoveryViews: PlayerProjection[] = [];
    const observe = joinedA.onMessage<PlayerProjection>(PROJECTION_MESSAGE, snapshot => {
      if (snapshot.recovery.some(job => job.shipId === 'a-viper-1')) recoveryViews.push(snapshot);
    });
    const observedTick = checkTick + 1_700;
    const localRaidA = waitForTick(joinedA, observedTick);
    const localRaidB = waitForTick(joinedB, observedTick);
    for (let tick = checkTick; tick < observedTick; tick++) { room.step(); local.step(); }
    const [raidA, raidB] = await Promise.all([localRaidA, localRaidB]);
    observe();
    expect(recoveryViews).toHaveLength(400);
    expect(recoveryViews[0]!.recovery).toContainEqual(expect.objectContaining({ shipId: 'a-viper-1', state: 'repairing' }));
    expect(raidA.recoveryEvents).toContainEqual(expect.objectContaining({ kind: 'redeployed', detail: 'a-viper-1' }));
    expect(raidB.recoveryEvents.every(e => !e.detail.includes('a-viper-1'))).toBe(true);
    expect(raidB.recovery.every(job => job.shipId !== 'a-viper-1')).toBe(true);
    expect(raidA).toEqual(local.getProjection('a'));
    expect(raidB).toEqual(local.getProjection('b'));
    expect(raidA.ships.some(ship => ship.owner === 'a' && ship.activity === 'blockaded')).toBe(true);
    expect(raidB.ships.some(ship => ship.owner === 'a' && ship.activity === 'blockaded')).toBe(false);

    await joinedA.leave();
    connections.shift();
    await expect(new Client(url).joinById(joinedB.roomId)).rejects.toThrow();
  } finally {
    await Promise.all(connections.map(room => room.leave()));
    await server.gracefullyShutdown(false);
  }
}, 15_000);

it('continues on both clients when the last Vipers disable one another simultaneously', async () => {
  const duel = (matchId: string) => new Match({
    matchId, seed: 42, catalog: foundationCatalog(), sandbox: { ships: [
      { owner: 'a', unitId: 'viper', x: 2200, y: 2000, hull: 0.1 },
      { owner: 'b', unitId: 'viper', x: 2300, y: 2000, hull: 0.1 },
    ] },
  });
  // Only the test server chooses the starting fleet. Join messages cannot set it.
  class DuelRoom extends ManualFoundationRoom {
    protected override createMatch() { return duel(this.roomId); }
  }
  const server = createFoundationServer(DuelRoom);
  const clients: Room[] = [];
  try {
    await server.listen(0, '127.0.0.1');
    const address = server.transport.server?.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');
    const url = 'http://127.0.0.1:' + address.port;
    const a = await new Client(url).joinOrCreate(FOUNDATION_ROOM);
    clients.push(a);
    await nextMessage(a, PROJECTION_MESSAGE);
    const b = await new Client(url).joinById(a.roomId);
    clients.push(b);
    await nextMessage(b, PROJECTION_MESSAGE);
    const room = matchMaker.getLocalRoomById(a.roomId);
    if (!(room instanceof DuelRoom)) throw new Error('Expected duel room');
    const local = new LocalMatchAdapter(duel(a.roomId));
    for (let tick = 1; tick <= 401; tick++) {
      const snapshots = clients.map(client => nextMessage<PlayerProjection>(client, PROJECTION_MESSAGE));
      room.step();
      local.step();
      for (const state of await Promise.all(snapshots)) {
        expect(state).toEqual(local.getProjection(state.playerId));
        expect(state.tick).toBe(tick);
        expect(state.outcome).toBe('playing');
        expect(state.own.authority).toBe(50);
        expect(state.activeCapacity).toBe(tick === 401 ? 1 : 0);
        expect(state.contractedCapacity).toBe(1);
        expect(state.recovery).toHaveLength(tick === 401 ? 0 : 1);
      }
    }
  } finally {
    await Promise.all(clients.map(client => client.leave()));
    await server.gracefullyShutdown(false);
  }
}, 15_000);

it('keeps fleet instructions, rally flags and return paths private over two live connections', async () => {
  const trial = (matchId: string) => new Match({
    matchId, seed: 42, catalog: foundationCatalog(), sandbox: { recovery: { wing: 2, disabled: 1 }, ships: [
      { owner: 'a', unitId: 'viper', x: 2100, y: 2000 },
      { owner: 'a', unitId: 'viper', x: 2140, y: 2000 },
      { owner: 'b', unitId: 'scout', x: 1100, y: 2050 },
    ] },
  });
  class TrialRoom extends ManualFoundationRoom {
    protected override createMatch() { return trial(this.roomId); }
  }
  const server = createFoundationServer(TrialRoom);
  const clients: Room[] = [];
  try {
    await server.listen(0, '127.0.0.1');
    const address = server.transport.server?.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP address');
    const url = 'http://127.0.0.1:' + address.port;
    const a = await new Client(url).joinOrCreate(FOUNDATION_ROOM);
    clients.push(a);
    await nextMessage(a, PROJECTION_MESSAGE);
    const b = await new Client(url).joinById(a.roomId);
    clients.push(b);
    await nextMessage(b, PROJECTION_MESSAGE);
    const room = matchMaker.getLocalRoomById(a.roomId);
    if (!(room instanceof TrialRoom)) throw new Error('Expected trial room');
    const local = new LocalMatchAdapter(trial(a.roomId));
    const submit = async (playerId: 'a' | 'b', payload: Command['payload'], accepted: boolean) => {
      const v = local.getProjection(playerId);
      const cmd = { matchId: a.roomId, playerId, sequence: v.own.nextSequence, tick: v.tick, payload };
      const client = playerId === 'a' ? a : b;
      const ack = nextMessage<CommandResult>(client, COMMAND_RESULT_MESSAGE);
      client.send(COMMAND_MESSAGE, cmd);
      const result = local.submit(playerId, cmd);
      expect(result.accepted).toBe(accepted);
      expect(await ack).toEqual(result);
    };
    const fleetId = 'a-fleet-1';
    const target = { x: 1265, y: 1630 };
    await submit('b', { type: 'fleet-rally', fleetId, target }, false);
    await submit('b', { type: 'reinforcement', fleetId, mode: 'fleet' }, false);
    await submit('a', { type: 'reinforcement', fleetId, mode: 'fleet' }, false);
    await submit('a', { type: 'home-rally', target: { x: 600, y: 2000 } }, false);
    for (let tick = 1; tick <= 405; tick++) {
      if (tick === 1) await submit('a', { type: 'fleet-rally', fleetId, target }, true);
      if (tick === 2) await submit('a', { type: 'home-rally', target }, true);
      if (tick === 3) await submit('a', { type: 'reinforcement', fleetId, mode: 'home' }, true);
      if (tick === 404) await submit('a', { type: 'reinforcement', fleetId, mode: 'fleet' }, true);
      if (tick === 402) await submit('a', { type: 'reinforcement', fleetId, mode: 'rejoin' }, true);
      const snapshots = clients.map(client => nextMessage<PlayerProjection>(client, PROJECTION_MESSAGE));
      room.step();
      local.step();
      for (const state of await Promise.all(snapshots)) {
        expect(state).toEqual(local.getProjection(state.playerId));
        if (state.playerId === 'b') {
          expect(state.fleets).toEqual([]);
          expect(state.homeRally).not.toEqual(target);
          expect(state.reinforcements).toEqual([]);
          expect(state.recovery).toEqual([]);
        } else if (tick >= 400) {
          expect(state.reinforcements[0]).toMatchObject({ assignment: 'home', state: 'Home rally' });
          expect(state.fleets[0]?.mode).toBe(tick < 402 ? 'home' : tick < 404 ? 'rejoin' : 'fleet');
        }
      }
    }
  } finally {
    await Promise.all(clients.map(client => client.leave()));
    await server.gracefullyShutdown(false);
  }
}, 15_000);

it('sends only currently covered public hulls across two live connections', async () => {
  const fixture = (matchId: string) => new Match({ matchId, seed: 42, catalog: foundationCatalog(),
    sandbox: combatScenarios.wreckageVisibility.setup });
  class VisibilityRoom extends ManualFoundationRoom {
    simulation!: Match;
    protected override createMatch() { return this.simulation = fixture(this.roomId); }
  }
  const server = createFoundationServer(VisibilityRoom);
  const clients: Room[] = [];
  try {
    await server.listen(0,'127.0.0.1');
    const addr = server.transport.server?.address();
    if (!addr || typeof addr === 'string') throw new Error('No TCP address');
    const url = 'http://127.0.0.1:' + addr.port;
    const a = await new Client(url).joinOrCreate(FOUNDATION_ROOM);
    clients.push(a);
    const publicHull = { x: 2150, y: 2000, unitId: 'viper', heading: Math.PI };
    expect((await nextMessage<PlayerProjection>(a, PROJECTION_MESSAGE)).enemyWreckage).toEqual([publicHull]);
    const b = await new Client(url).joinById(a.roomId);
    clients.push(b);
    const initial = await nextMessage<PlayerProjection>(b, PROJECTION_MESSAGE);
    expect(initial.recovery[0]).toMatchObject({ loss: { x: 2150 }, readyTick: 400 });
    expect(initial.enemyWreckage).toEqual([]);
    const room = matchMaker.getLocalRoomById(a.roomId);
    if (!(room instanceof VisibilityRoom)) throw new Error('Expected visibility room');
    const local = fixture(a.roomId);
    for (let tick = 1; tick <= 401; tick++) {
      if (tick <= 3 || tick === 401) {
        for (const match of [local,room.simulation]) match.sandboxRecovery({ kind: 'picket', near: tick === 2 || tick === 401 });
      }
      const snapshots = clients.map(client => nextMessage<PlayerProjection>(client,PROJECTION_MESSAGE));
      room.step();
      local.step();
      const [friendly,enemy] = await Promise.all(snapshots);
      expect(friendly).toEqual(local.getProjection('a'));
      expect(enemy).toEqual(local.getProjection('b'));
      expect(friendly!.enemyWreckage).toEqual(tick === 2 ? [publicHull] : []);
      expect(JSON.stringify(friendly)).not.toContain('b-sandbox-3');
      expect(enemy!.recovery).toHaveLength(tick < 400 ? 1 : 0);
    }
  } finally {
    await Promise.all(clients.map(client => client.leave()));
    await server.gracefullyShutdown(false);
  }
}, 20000);

it.each([true,false])('authorizes only witnessed loss animations (covered=%s)', async visible => {
  const fixture = (matchId: string) => new Match({ matchId, seed: 42, catalog: foundationCatalog(),
    sandbox: combatScenarios.effectsVisibility.setup });
  class VisibilityRoom extends ManualFoundationRoom {
    simulation!: Match;
    protected override createMatch() { return this.simulation = fixture(this.roomId); }
  }
  const server = createFoundationServer(VisibilityRoom);
  const clients: Room[] = [];
  try {
    await server.listen(0,'127.0.0.1');
    const addr = server.transport.server?.address();
    if (!addr || typeof addr === 'string') throw new Error('No TCP address');
    const url = 'http://127.0.0.1:' + addr.port;
    const a = await new Client(url).joinOrCreate(FOUNDATION_ROOM);
    clients.push(a);
    const units = new Map(foundationCatalog().units.map(u=>[u.id,u]));
    const observer = new EffectHistory(await nextMessage<PlayerProjection>(a,PROJECTION_MESSAGE),units);
    const b = await new Client(url).joinById(a.roomId);
    clients.push(b);
    const owner = new EffectHistory(await nextMessage<PlayerProjection>(b,PROJECTION_MESSAGE),units);
    const room = matchMaker.getLocalRoomById(a.roomId);
    if (!(room instanceof VisibilityRoom)) throw new Error('Expected visibility room');
    for (let tick = 1; tick <= 404; tick++) {
      if (tick <= 6 || tick === 404) {
        room.simulation.sandboxRecovery({kind:'picket',near:(tick<=3 && visible) || tick===5 || tick===404});
      }
      if (tick===3) room.simulation.sandboxRecovery({kind:'enemy-loss'});
      const snapshots = clients.map(client=>nextMessage<PlayerProjection>(client,PROJECTION_MESSAGE));
      room.step();
      const [left,right] = await Promise.all(snapshots);
      observer.update(left!);
      owner.update(right!);
      expect(observer.bursts.size).toBe(tick===3 && visible ? 1 : 0);
      expect(observer.echoes.size).toBe(0);
      if (tick===3) {
        expect(owner.bursts.size).toBe(1);
        expect(JSON.stringify(left)).not.toContain('b-sandbox-3');
        expect(left!.recovery).toEqual([]);
      }
      if (tick===403) expect(owner.echoes.size).toBe(1);
      if (tick===5) expect(left!.enemyWreckage).toHaveLength(1);
    }
  } finally {
    await Promise.all(clients.map(client => client.leave()));
    await server.gracefullyShutdown(false);
  }
}, 20000);

import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { expect, it } from 'vitest';
import {
  COMMAND_MESSAGE, COMMAND_RESULT_MESSAGE, FOUNDATION_ROOM, PROJECTION_MESSAGE,
} from '@star-realms/protocol';
import type { Command, CommandResult, PlayerProjection } from '@star-realms/protocol';
import { LocalMatchAdapter, Match } from '@star-realms/simulation';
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

it('runs the same probe and movement headlessly and over Colyseus while isolating each player view', async () => {
  const server = createFoundationServer(ManualFoundationRoom);
  const connections: Room[] = [];
  try {
    await server.listen(0, '127.0.0.1');
    const address = server.transport.server?.address();
    if (!address || typeof address === 'string') throw new Error('Expected a bound TCP port');
    const url = `http://127.0.0.1:${address.port}`;

    expect(await (await fetch(`${url}/health`)).json()).toEqual({ status: 'ok', catalogUnits: 50, tickRate: 20 });

    const joinedA = await new Client(url).joinOrCreate(FOUNDATION_ROOM, { playerId: 'b' });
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

    await joinedA.leave();
    connections.shift();
    await expect(new Client(url).joinById(joinedB.roomId)).rejects.toThrow();
  } finally {
    await Promise.all(connections.map(room => room.leave()));
    await server.gracefullyShutdown(false);
  }
}, 15_000);

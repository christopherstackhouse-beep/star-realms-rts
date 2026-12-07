import { createEndpoint, createRouter, defineRoom, defineServer } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { FOUNDATION_ROOM } from '@star-realms/protocol';
import { foundationCatalog, FoundationRoom } from './foundation-room';

export function createFoundationServer(roomClass: typeof FoundationRoom = FoundationRoom) {
  const catalog = foundationCatalog();
  return defineServer({
    greet: false,
    transport: new WebSocketTransport({ maxPayload: 8 * 1024 }),
    rooms: { [FOUNDATION_ROOM]: defineRoom(roomClass) },
    routes: createRouter({
      health: createEndpoint('/health', { method: 'GET' }, async () => new Response(
        JSON.stringify({ status: 'ok', catalogUnits: catalog.units.length, tickRate: catalog.balance.simulation_hz }),
        { headers: { 'Content-Type': 'application/json' } },
      )),
    }),
  });
}

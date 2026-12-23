import { randomBytes } from 'node:crypto';
import { Room, ServerError } from '@colyseus/core';
import type { Client } from '@colyseus/core';
import { COMMAND_MESSAGE, COMMAND_RESULT_MESSAGE, PLAYER_IDS, PROJECTION_MESSAGE } from '@star-realms/protocol';
import type { PlayerId } from '@star-realms/protocol';
import { loadCatalog, Match } from '@star-realms/simulation';

const catalogResult = loadCatalog();

export function foundationCatalog() {
  if (!catalogResult.success) {
    throw new Error(`Invalid foundation data: ${catalogResult.error.message}`);
  }
  return catalogResult.data;
}

export class FoundationRoom extends Room {
  maxClients = PLAYER_IDS.length;

  private readonly seats = new Map<string, PlayerId>();
  private readonly claimedPlayers = new Set<PlayerId>();
  private match!: Match;

  protected createMatch() {
    return new Match({
      matchId: this.roomId,
      seed: this.createSeed(),
      catalog: foundationCatalog(),
    });
  }

  onCreate() {
    this.match = this.createMatch();
    this.onMessage(COMMAND_MESSAGE, (client, message: unknown) => {
      const player = this.seats.get(client.sessionId);
      if (player !== undefined) {
        client.send(COMMAND_RESULT_MESSAGE, this.match.submit(player, message));
      }
    });
    this.scheduleTicks(this.match.tickRate);
  }

  onJoin(client: Client) {
    const player = PLAYER_IDS.find(id => !this.claimedPlayers.has(id));
    if (player === undefined) throw new ServerError(503, 'No foundation seat available.');
    this.claimedPlayers.add(player);
    this.seats.set(client.sessionId, player);
    client.send(PROJECTION_MESSAGE, this.match.getProjection(player));
  }

  async onLeave(client: Client) {
    if (this.seats.delete(client.sessionId)) {
      await this.lock();
    }
  }

  protected createSeed(): number {
    return randomBytes(4).readUInt32LE();
  }

  protected scheduleTicks(tickRate: number) {
    this.setFixedTimestep(() => this.advance(), tickRate);
  }

  protected advance() {
    this.match.step();

    // The framework has no shared gameplay state. Send only the addressed player's view.
    for (const client of this.clients) {
      const player = this.seats.get(client.sessionId);
      if (player !== undefined) {
        client.send(PROJECTION_MESSAGE, this.match.getProjection(player));
      }
    }
  }
}

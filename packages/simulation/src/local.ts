import type { MatchEndpoint, PlayerId } from '@star-realms/protocol';
import type { Match } from './match';

export class LocalMatchAdapter implements MatchEndpoint {
  constructor(private readonly match: Match) {}

  submit(playerId: PlayerId, input: unknown) {
    return this.match.submit(playerId, input);
  }

  getProjection(playerId: PlayerId) {
    return this.match.getProjection(playerId);
  }

  sandboxDiagnostic(id: string, reveal: boolean) {
    return this.match.sandboxDiagnostic(id, reveal);
  }

  getDevelopmentShips() {
    return this.match.getDevelopmentShips();
  }

  editFleet(action: Parameters<Match['editFleet']>[0]) {
    return this.match.editFleet(action);
  }

  sandboxRecovery(action: Parameters<Match['sandboxRecovery']>[0]) {
    return this.match.sandboxRecovery(action);
  }

  setSandboxRaid(active: boolean) {
    return this.match.setSandboxRaid(active);
  }

  getSandboxLog(reveal: boolean) {
    return this.match.getSandboxLog(reveal);
  }

  step() {
    this.match.step();
  }

  get tickRate() {
    return this.match.tickRate;
  }
}

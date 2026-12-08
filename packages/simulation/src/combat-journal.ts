import type { PlayerId } from '@star-realms/protocol';
import type { TradeEvent } from './trade';

export interface CombatAsset {
  readonly id: string;
  readonly owner: PlayerId;
  readonly unitId: string | null;
}

export interface CombatContribution {
  readonly source: CombatAsset | null;
  readonly amount: number;
}

interface DamageDetails {
  readonly target: CombatAsset;
  readonly before: number;
  readonly after: number;
  readonly sources: readonly CombatContribution[];
  readonly cause: 'weapon' | 'last-stand';
}

interface RaidDetails {
  readonly source: CombatAsset;
  readonly target: CombatAsset;
}

type EventDetails =
  | ({ readonly kind: 'damage' } & DamageDetails)
  | { readonly kind: 'last-stand'; readonly source: CombatAsset; readonly total?: number; readonly targets: readonly { target: CombatAsset; share: number }[] }
  | { readonly kind: 'disabled' | TradeEvent; readonly ship: CombatAsset }
  | ({ readonly kind: 'raid-acquired' } & RaidDetails)
  | ({ readonly kind: 'raid-pursuit' } & RaidDetails)
  | { readonly kind: 'outcome'; readonly winner: PlayerId | null };

export type CombatLogEntry = EventDetails & { readonly id: number; readonly tick: number };

export class CombatJournal {
  private readonly entries: { full: CombatLogEntry; visible?: CombatLogEntry }[] = [];
  private nextId = 1;

  record(tick: number, details: EventDetails, seen: boolean | EventDetails) {
    const id = this.nextId++;
    const full = { ...details, id, tick };
    const visible = seen === true ? full : seen === false ? undefined : { ...seen, id, tick };
    this.entries.push(visible ? { full, visible } : { full });
    if (this.entries.length > 200) this.entries.shift();
  }

  snapshot(reveal: boolean): readonly CombatLogEntry[] {
    return this.entries.flatMap(({ full, visible }) => reveal ? [full] : visible ? [visible] : []);
  }
}

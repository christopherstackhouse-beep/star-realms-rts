import { isPlayableShip } from './fleet-lab';
import type { MarketOffer } from '@star-realms/protocol';
import prototypeDeck from '../../../data/market/PROTOTYPE_DECK.json' with { type: 'json' };
import type { Catalog } from './catalog';
import { createSeededRng } from './rng';
import type { UnitDesign } from './ships';

export class Market {
  readonly units: ReadonlyMap<string, UnitDesign>;
  private readonly deck: MarketOffer[];
  private readonly slots: (MarketOffer | null)[];

  constructor(catalog: Catalog, seed: number, unitIds: readonly string[] = prototypeDeck) {
    this.units = new Map(
      catalog.units.filter((unit) => unit.type !== 'ship' || isPlayableShip(unit)).map((unit) => [unit.id, unit]),
    );
    if (new Set(unitIds).size !== unitIds.length) throw new Error('Duplicate unit in prototype deck');
    const cards: MarketOffer[] = [];
    for (const id of unitIds) {
      const unit = this.units.get(id);
      if (!unit || unit.type !== 'ship' || unit.market !== 'finite' || !unit.original_quantity || unit.speed_relative <= 0) {
        throw new Error(`Invalid prototype market unit: ${id}`);
      }
      for (let copy = 0; copy < unit.original_quantity; copy += 1) {
        cards.push({ id: `market-${cards.length + 1}`, unitId: id });
      }
    }
    if (cards.length < catalog.balance.trade_row_slots) throw new Error('Prototype deck cannot fill the initial Trade Row');
    // Independent stream keeps market shuffling and the existing probe replay isolated.
    const random = createSeededRng((seed ^ 0x72f99b19) >>> 0);
    for (let index = cards.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(random() / 0x1_0000_0000 * (index + 1));
      [cards[index], cards[swap]] = [cards[swap]!, cards[index]!];
    }
    this.deck = cards;
    this.slots = Array.from({ length: catalog.balance.trade_row_slots }, () => this.deck.pop() ?? null);
  }

  offeredUnit(id: string) {
    return this.units.get(id === 'explorer' ? id : this.slots.find(offer => offer?.id === id)?.unitId ?? '');
  }

  take(id: string) {
    if (id === 'explorer') return;
    const slot = this.slots.findIndex(offer => offer?.id === id);
    if (slot < 0) throw new Error('Attempted to take an unavailable market offer');
    this.slots[slot] = this.deck.pop() ?? null;
  }

  projection() {
    return { slots: this.slots.map(offer => offer && { ...offer }), remaining: this.deck.length };
  }
}

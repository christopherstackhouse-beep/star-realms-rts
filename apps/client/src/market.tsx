import { useState } from 'react';
import type { MarketOffer, PlayerProjection } from '@star-realms/protocol';
import { sensorRange, weaponPeriod, weaponRange } from '@star-realms/simulation';
import type { Catalog } from '@star-realms/simulation';

const neutrals: readonly MarketOffer[] = [
  { id: 'explorer', unitId: 'explorer' },
  { id: 'command_relay', unitId: 'command_relay' },
];

const factionShort: Record<Catalog['units'][number]['faction'], string> = {
  'Trade Federation': 'Trade Fed.',
  'Machine Cult': 'Machine Cult',
  'Star Empire': 'Star Empire',
  Blob: 'Blob',
  Neutral: 'Neutral',
};

export function TradeRow({ view, catalog, buy }: {
  view: PlayerProjection;
  catalog: Catalog;
  buy(offerId: string): void;
}) {
  const [hover, setHover] = useState<MarketOffer | null>(null);
  const [pinned, setPinned] = useState<MarketOffer | null>(null);
  const requested = pinned ?? hover;
  const detail = catalog.units.find(unit => unit.id === requested?.unitId);
  const unavailable = requested?.id === 'command_relay' ? 'Construction unlocks in Milestone 05.' :
    requested && requested.id !== 'explorer' && !view.market.slots.some(offer => offer?.id === requested.id) ? 'This offer has been replaced.' :
    detail && view.own.trade < detail.trade_cost ? 'Insufficient Trade.' :
    detail && view.contractedCapacity + detail.capacity_used > view.own.capacity ? 'Insufficient contracted capacity.' : null;

  function card(offer: MarketOffer) {
    const unit = catalog.units.find(item => item.id === offer.unitId)!;
    return (
      <button type="button" className="market-card" data-faction={unit.faction}
        aria-label={`Inspect ${unit.name}`} aria-expanded={requested?.id === offer.id}
        title={`${unit.name} · ${unit.faction} · ${unit.trade_cost} Trade · ${unit.ship_class ?? 'Structure'}`}
        onPointerEnter={event => { if (event.pointerType === 'mouse') setHover(offer); }}
        onClick={() => { setPinned(pinned?.id === offer.id ? null : offer); setHover(null); }}>
        <span className="market-name">{unit.name}</span><strong className="market-cost">{unit.trade_cost}</strong>
        <span className="market-meta">{factionShort[unit.faction]}</span>
        <span className="market-meta">{unit.ship_class ?? 'Structure'}</span>
      </button>
    );
  }

  return (
    <section className="trade-row" aria-label="Trade Row" onPointerLeave={() => setHover(null)}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !requested) return;
        event.stopPropagation();
        setPinned(null);
        setHover(null);
      }}>
      <div className="market-title">
        <h2>Trade Row</h2><p className="muted market-state">{view.market.remaining} in deck</p>
      </div>
      <ol>{view.market.slots.map((offer, index) => (
        <li key={index}>{offer ? card(offer) : <span aria-label={`Empty market slot ${index + 1}`}>Empty</span>}</li>
      ))}</ol>
      <div className="neutral-offers">{neutrals.map(offer => <div key={offer.id}>{card(offer)}</div>)}</div>
      {requested && detail && (
        <section className="market-inspector" aria-label="Market card details">
          <header>
            <div><h3>{detail.name}</h3><p className="muted">{detail.faction} · {detail.ship_class ?? 'Structure'}</p></div>
            <button type="button" className="market-close" aria-label="Close market details"
              onClick={() => { setPinned(null); setHover(null); }}>×</button>
          </header>
          {detail.type === 'ship' ? (
            <dl className="market-stats">
              <div><dt>Hull</dt><dd>{detail.hull}</dd></div>
              <div><dt>Speed</dt><dd>{detail.speed_relative}</dd></div>
              <div><dt>Capacity</dt><dd>{detail.capacity_used}</dd></div>
              <div><dt>Deploys in</dt><dd>{detail.deploy_seconds}s</dd></div>
            </dl>
          ) : <p>+{detail.capacity_provided} capacity when built</p>}
          {detail.type === 'ship' && (
            <p className="muted">
              Sensors {sensorRange(detail)} · {weaponRange(detail) > 0
                ? `${detail.combat_value} damage per ${catalog.balance.combat_interval_s}s · range ${weaponRange(detail)} · fires every ${weaponPeriod(detail, view.tickRate) / view.tickRate}s`
                : 'Unarmed'}
            </p>
          )}
          {detail.last_stand_damage > 0 && (
            <p>Active Last Stand: {detail.last_stand_damage} damage shared in a {detail.last_stand_radius}-unit radius when disabled.</p>
          )}
          {detail.trade_value > 0 && <p>Safe route yields {detail.trade_value * catalog.balance.ship_trade_multiplier * catalog.balance.route_yield_multipliers.moon} Trade per return.</p>}
          {(detail.original_special || detail.original_ally || detail.original_self_scrap) && (
            <p className="muted">Catalog reference text (M3 active abilities listed above): {[detail.original_special, detail.original_ally, detail.original_self_scrap].filter(Boolean).join(' · ')}</p>
          )}
          <div className="market-buy">
            <button type="button" disabled={unavailable !== null} onClick={() => buy(requested.id)}>
              Buy for {detail.trade_cost} Trade
            </button>
            {unavailable && <p className="muted">{unavailable}</p>}
          </div>
        </section>
      )}
    </section>
  );
}

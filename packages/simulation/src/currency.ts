const TRADE_SCALE = 10_000;

export function tradeUnits(amount: number): number {
  return Math.round(amount * TRADE_SCALE);
}

export function tradeAmount(units: number): number {
  return units / TRADE_SCALE;
}

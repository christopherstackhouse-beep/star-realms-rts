import type { Formation, Point } from '@star-realms/protocol';

// Coordinates are forward (x) and lateral (y), relative to the formation center.
export function formationSlots(ships: readonly { readonly radius: number }[], formation: Formation): Point[] {
  if (ships.length < 2) return ships.map(() => ({ x: 0, y: 0 }));
  const gap = Math.max(...ships.map(ship => ship.radius)) * 2 + 18;
  const columns = Math.ceil(Math.sqrt(ships.length));
  const slots = ships.map((_, index) => {
    if (formation === 'wedge') {
      const arm = Math.ceil(index / 2);
      return { x: -arm * gap * 0.8, y: arm * gap * (index % 2 ? 1 : -1) };
    }
    if (formation === 'screen') {
      const lateral = (index - (ships.length - 1) / 2) * gap;
      return { x: -Math.abs(lateral) * 0.22, y: lateral };
    }
    const row = Math.floor(index / columns);
    const rowSize = Math.min(columns, ships.length - row * columns);
    const spacing = formation === 'spread' ? gap * 2.2 : gap;
    return { x: -row * spacing, y: ((index % columns) - (rowSize - 1) / 2) * spacing };
  });
  const sum = slots.reduce((total, slot) => ({ x: total.x + slot.x, y: total.y + slot.y }), { x: 0, y: 0 });
  return slots.map(slot => ({ x: slot.x - sum.x / slots.length, y: slot.y - sum.y / slots.length }));
}

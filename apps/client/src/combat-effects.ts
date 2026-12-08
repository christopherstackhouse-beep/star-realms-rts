import type { CombatEffect, ShipProjection } from '@star-realms/protocol';
import type { BattlefieldCamera } from './camera';

const colors: Record<string, string> = {
  'Trade Federation': '#65ccff',
  Blob: '#89f585',
  'Machine Cult': '#ff7884',
  'Star Empire': '#ffd370',
  Neutral: '#eff5ff',
};

export function drawCombatEffects(
  context: CanvasRenderingContext2D, camera: BattlefieldCamera, width: number, height: number,
  ships: readonly ShipProjection[], selected: ReadonlySet<string>, effects: readonly CombatEffect[],
  tickRate: number, simSeconds: number,
) {
  context.clearRect(0, 0, width, height);
  let bars = 0;
  let displayed = 0;
  const screen = (position: { x: number; y: number }, elevation = 18) => camera.screen(position, width, height, elevation);
  for (const ship of ships) {
    if (!selected.has(ship.id) && ship.hull >= ship.maxHull) continue;
    const pos = screen(ship, ship.radius + 14);
    if (!pos.visible || pos.x < 0 || pos.y < 0 || pos.x > width || pos.y > height) continue;
    const barWidth = camera.distance > 3400 ? 16 : 25;
    const x = Math.round(pos.x - barWidth / 2);
    const y = Math.round(pos.y - 9);
    context.fillStyle = '#070e1b';
    context.fillRect(x - 1, y - 1, barWidth + 2, 5);
    context.fillStyle = ship.hull / ship.maxHull < 0.35 ? '#ff968c' : '#75e6bd';
    context.fillRect(x, y, barWidth * ship.hull / ship.maxHull, 3);
    bars += 1;
  }

  for (const effect of effects) {
    const age = simSeconds - effect.tick / tickRate;
    const life = effect.kind === 'beam' ? 0.36 : 0.62;
    if (age >= life || age < 0) continue;
    const at = screen(effect.at);
    if (!at.visible) continue;
    const color = colors[effect.faction] ?? colors.Neutral!;
    const fade = Math.max(0, 1 - age / life);
    if (effect.from) {
      const from = screen(effect.from);
      if (from.visible) {
        context.beginPath();
        context.moveTo(from.x, from.y);
        context.lineTo(at.x, at.y);
        context.lineWidth = 2 + fade;
        context.strokeStyle = color;
        context.globalAlpha = fade * 0.85;
        context.stroke();
      }
    }
    const blast = effect.kind === 'last-stand' ?
      Math.max(11, (effect.radius ?? 70) * height / camera.distance) :
      effect.kind === 'disabled' ? 24 : 8;
    context.beginPath();
    context.arc(at.x, at.y, 2 + blast * (1 - fade * 0.8), 0, Math.PI * 2);
    context.fillStyle = color;
    context.globalAlpha = fade * (effect.kind === 'last-stand' ? 0.15 : 0.31);
    context.fill();
    context.globalAlpha = fade * 0.9;
    context.strokeStyle = color;
    context.lineWidth = 1.5;
    context.stroke();
    displayed += 1;
  }
  context.globalAlpha = 1;
  return { bars, displayed };
}

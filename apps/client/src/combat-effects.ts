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
  tickRate: number, simSeconds: number, cinematic = false, stands?: ReadonlySet<number>, still = false,
) {
  let bars = 0;
  let displayed = 0;
  const screen = (position: { x: number; y: number }, elevation = 18) => camera.screen(position, width, height, elevation);
  if (!cinematic) for (const ship of ships) {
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
    if (effect.kind === 'disabled' || (effect.kind === 'last-stand' && !stands?.has(effect.id))) continue;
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
    if (effect.kind === 'last-stand') {
      // Only an authoritative offensive discharge gets the segmented wave.
      const r = Math.max(12,(effect.radius ?? 70)*height*1.207/camera.distance)*(still ? 1 : 1-fade*.8);
      context.save();
      context.translate(at.x,at.y);
      context.scale(1,Math.sin(camera.pitch));
      context.globalAlpha = fade*(still ? .48 : .95);
      context.strokeStyle = '#fff1b2';
      context.lineWidth = 2.5;
      context.setLineDash([r*.35,r*.09]);
      context.beginPath();
      context.arc(0,0,r,0,Math.PI*2);
      context.stroke();
      context.setLineDash([]);
      context.strokeStyle = '#ff8648';
      for (let i=0;i<8;i++) {
        context.rotate(Math.PI/4);
        context.beginPath();
        context.moveTo(r*.67,-3);
        context.lineTo(r,0);
        context.lineTo(r*.67,3);
        context.stroke();
      }
      context.restore();
      displayed++;
      continue;
    }
    const blast = 8;
    context.beginPath();
    context.arc(at.x, at.y, 2 + blast * (1 - fade * 0.8), 0, Math.PI * 2);
    context.fillStyle = color;
    context.globalAlpha = fade * 0.31;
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

export function drawDiagnostic(
  ctx: CanvasRenderingContext2D, camera: BattlefieldCamera, width: number, height: number,
  ship: ShipProjection, info: NonNullable<ReturnType<import('./session').BattlefieldSession['diagnostic']>>,
) {
  ctx.save();
  const origin = camera.screen(ship, width, height);
  for (const radius of [info.range, info.preferred]) {
    if (!radius) continue;
    ctx.strokeStyle = radius === info.range ? '#64eaffaa' : '#ffc877dd';
    ctx.setLineDash(radius === info.range ? [] : [6, 5]);
    ctx.beginPath();
    for (let i = 0; i <= 96; i++) {
      const angle = i * Math.PI / 48;
      const p = camera.screen({ x: ship.x + radius * Math.cos(angle), y: ship.y + radius * Math.sin(angle) }, width, height);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  const target = info.target;
  if (target) {
    const end = camera.screen(target, width, height);
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = '#ff947c';
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(end.x, end.y);
    ctx.stroke();
  }
  const x = Math.max(4, Math.min(width - 236, origin.x - 115));
  const y = origin.y < 110 ? origin.y + 35 : origin.y - 104;
  ctx.fillStyle = '#081628ed';
  ctx.fillRect(x, y, 232, 62);
  ctx.font = 'bold 12px system-ui';
  ctx.fillStyle = '#f2f8ff';
  ctx.fillText(info.role.toUpperCase() + '   ·   SIZE ' + info.size, x + 10, y + 16);
  ctx.fillStyle = '#86eeff';
  ctx.fillText('Max ' + info.range + '   /   Preferred ' + info.preferred.toFixed(0), x + 10, y + 35);
  ctx.fillStyle = '#ffcd99';
  ctx.fillText(target ? target.id + '   ·   ' + target.gap.toFixed(0) + ' u   ·   ' + (target.factor * 100).toFixed(1) + '%' :
    'No visible target', x + 10, y + 53, 212);
  ctx.restore();
}

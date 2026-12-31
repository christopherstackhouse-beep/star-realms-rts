import type { Point, ShipProjection } from '@star-realms/protocol';
import type { Battlefield } from '@star-realms/simulation';
import type { BattlefieldCamera } from './camera';
import { MAP_COLORS } from './render-3d';

export const PLAYER_COLORS = { a: '#7cf1d4', b: '#bba0ff' };

function disk(ctx: CanvasRenderingContext2D, point: Point, radius: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(point.x, point.y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

export function drawMinimap(
  canvas: HTMLCanvasElement, field: Battlefield, rig: BattlefieldCamera, ships: readonly ShipProjection[],
  viewport: { width: number; height: number },
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const scale = (point: Point) => ({ x: point.x / field.width * w, y: point.y / field.height * h });
  ctx.fillStyle = '#080f1e';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#1d3148';
  ctx.lineWidth = 1;
  for (let index = 1; index < 6; index += 1) {
    const x = Math.floor(index * w / 6) + 0.5;
    const y = Math.floor(index * h / 6) + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x, h);
    ctx.moveTo(0, y); ctx.lineTo(w, y);
    ctx.stroke();
  }
  for (const area of field.fields) disk(ctx, scale(area), area.radius / field.width * w, '#4e3b3a');
  for (const site of field.objectives) disk(ctx, scale(site), 3.1, MAP_COLORS[site.type]);
  for (const home of field.homeworlds) disk(ctx, scale(home), 5.4, home.id === 'a' ? PLAYER_COLORS.a : PLAYER_COLORS.b);
  for (const ship of ships) disk(ctx, scale(ship), ship.model === 'viper' ? 2.1 : 1.5, PLAYER_COLORS[ship.owner]);

  const { width, height } = viewport;
  const corners = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
  const horizon = Math.max(field.width, field.height) * 3;
  const projected = corners.map(corner => scale(rig.ground(corner, width, height, horizon)!));
  ctx.beginPath();
  for (const [index, point] of projected.entries()) {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  }
  ctx.closePath();
  ctx.fillStyle = '#8de6ff20';
  ctx.strokeStyle = '#a7ddeb';
  ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#44657d';
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
}

export function createFallbackRenderer(canvas: HTMLCanvasElement, field: Battlefield) {
  const ctx = canvas.getContext('2d');
  let visible=0;
  return {
    revision:0,
    metrics:()=>({visible,glbs:0,breakdown:'Tactical canvas',gpu:'Unavailable',calls:'—',triangles:'—'}),
    resize(width: number, height: number) { canvas.width = width; canvas.height = height; },
    draw(rig: BattlefieldCamera, ships: readonly ShipProjection[], selected: ReadonlySet<string>, destination: Point | null, multiplier=1) {
      visible=0;
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      const screen = (point: Point, elevation = 0) => rig.screen(point, w, h, elevation);
      ctx.fillStyle = '#080f1e';
      ctx.fillRect(0, 0, w, h);
      for (let index = 0; index < 160; index += 1) {
        disk(ctx, { x: (index * 317 % 1009) / 1009 * w, y: (index * 127 % 719) / 719 * h }, index % 8 ? 0.65 : 1.2, '#6b7896');
      }
      const outline = [{ x: 0, y: 0 }, { x: field.width, y: 0 }, { x: field.width, y: field.height }, { x: 0, y: field.height }];
      ctx.beginPath();
      for (const [index, point] of outline.entries()) {
        const pos = screen(point);
        if (index === 0) ctx.moveTo(pos.x, pos.y);
        else ctx.lineTo(pos.x, pos.y);
      }
      ctx.closePath();
      ctx.strokeStyle = '#44627c';
      ctx.stroke();
      for (const zone of field.fields) {
        for (let index = 0; index < 20; index += 1) {
          const r = zone.radius * Math.sqrt(index / 20);
          const pos = screen({ x: zone.x + Math.cos(index * 2.4) * r, y: zone.y + Math.sin(index * 2.4) * r });
          if (pos.visible) disk(ctx, pos, 1.8, '#ab826e');
        }
      }
      for (const site of field.objectives) {
        const pos = screen(site, 35);
        if (pos.visible) disk(ctx, pos, Math.max(3, 10_000 / rig.distance), MAP_COLORS[site.type]);
      }
      for (const home of field.homeworlds) {
        const pos = screen(home, 60);
        if (pos.visible) disk(ctx, pos, Math.max(10, 46_000 / rig.distance), home.id === 'a' ? '#287e83' : '#7458a5');
      }
      if (destination) {
        const pos = screen(destination);
        if (pos.visible) disk(ctx, pos, 5, '#88ffc1');
      }
      for (const ship of ships) {
        const pos = screen(ship, 7);
        if (!pos.visible || pos.x<0 || pos.y<0 || pos.x>w || pos.y>h) continue;
        visible++;
        const ahead = screen({ x: ship.x + 30 * Math.cos(ship.heading), y: ship.y + 30 * Math.sin(ship.heading) }, 7);
        ctx.save();
        ctx.translate(pos.x, pos.y);
        ctx.rotate(Math.atan2(ahead.y - pos.y, ahead.x - pos.x));
        const size = Math.max(4.5, 10_000 / rig.distance)*multiplier;
        ctx.beginPath();
        ctx.moveTo(size, 0);
        ctx.lineTo(-size, -size * (ship.model === 'viper' ? 0.95 : 0.44));
        ctx.lineTo(-size * 0.55, 0);
        ctx.lineTo(-size, size * (ship.model === 'viper' ? 0.95 : 0.44));
        ctx.closePath();
        ctx.fillStyle = PLAYER_COLORS[ship.owner];
        ctx.fill();
        if (selected.has(ship.id)) {
          ctx.beginPath(); ctx.arc(0, 0, size * 1.75, 0, Math.PI * 2);
          ctx.strokeStyle = '#ecfff2'; ctx.stroke();
        }
        ctx.restore();
      }
    },
    dispose() {},
  };
}

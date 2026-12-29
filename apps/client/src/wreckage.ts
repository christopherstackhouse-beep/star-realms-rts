import type { PlayerProjection, Point, RecoveryEntry } from '@star-realms/protocol';
import { combatProfile } from '@star-realms/simulation';
import type { Catalog } from '@star-realms/simulation';
import type { BattlefieldCamera } from './camera';
import { SHAPES } from './silhouettes';

type Unit = Catalog['units'][number];
export type Quality = 'low' | 'medium' | 'high';
export interface WreckOptions {
  quality: Quality;
  still: boolean;
  symbols: boolean;
  cinematic: boolean;
  roster: boolean;
  selected: string | null;
  inspect(key: string): void;
  units: ReadonlyMap<string, Unit>;
}
export interface Hull {
  key: string;
  unit: Unit;
  anchor: Point;
  heading: number;
  job?: RecoveryEntry;
}
export const publicKey = (h: Point & { unitId: string }) => h.unitId+'/'+h.x+'/'+h.y;
export const lossKey = (j: RecoveryEntry) => j.shipId + '@' + j.orderedTick;
export function hulls(view: PlayerProjection, units: WreckOptions['units']) {
  const result: Hull[] = [];
  for (const job of view.recovery) if (job.loss) {
    result.push({ key: lossKey(job), unit: units.get(job.unitId)!, job, anchor: job.loss, heading: job.lossHeading ?? 0 });
  }
  for (const h of view.enemyWreckage) {
    result.push({ key: publicKey(h), unit: units.get(h.unitId)!, anchor: h, heading: h.heading });
  }
  return result;
}

const motion = [
  { duration: 3, drift: 13, spin: .094 },
  { duration: 4, drift: 19, spin: .061 },
  { duration: 5, drift: 26, spin: .035 },
];
const size = (u: Unit) => Math.floor(combatProfile(u).size / 2);
export function pose(h: Hull, view: PlayerProjection, options: WreckOptions, camera: BattlefieldCamera) {
  const profile = motion[size(h.unit)]!;
  const age = (view.tick - (h.job?.orderedTick ?? 0)) / view.tickRate;
  const variant = Math.floor(h.anchor.x * 13 + h.anchor.y * 17) % 37;
  const sign = variant % 2 ? -1 : 1;
  const still = options.still || options.quality === 'low';
  // Public contacts never carry a loss time. Rotate on the public clock at their sensor anchor.
  const shift = still || !h.job ? 0 : sign * profile.drift * (1 - Math.max(0, 1-age/profile.duration)**3);
  return {
    x: Math.min(camera.width, Math.max(0, h.anchor.x - Math.sin(h.heading) * shift)),
    y: Math.min(camera.height, Math.max(0, h.anchor.y + Math.cos(h.heading) * shift)),
    angle: h.heading + sign * (.10 + variant / 80 + (still ? 0 : age * profile.spin)),
  };
}
export function progress(job: RecoveryEntry, unit: Unit, view: PlayerProjection) {
  const remaining = Math.max(0, job.readyTick - view.tick);
  const seconds = Math.ceil(remaining / view.tickRate);
  const time = String(Math.floor(seconds/60)).padStart(2,'0') + ':' + String(seconds%60).padStart(2,'0');
  const percent = job.blocked ? 100 : Math.max(0, Math.floor(100*(1-remaining/(unit.repair_seconds*view.tickRate))));
  const status = job.blocked === 'capacity' ? 'Awaiting fleet capacity' :
    job.blocked === 'berth' ? 'Awaiting available launch position' : 'Repairing';
  return { time, status, percent };
}

const stripes: Record<string,string> = {
  'Star Empire': '#bd805c', Blob: '#829f71', 'Machine Cult': '#b96961', 'Trade Federation': '#6498b9',
};
function outline(points: number[][]) {
  const path = new Path2D();
  for (const [x,y] of points) path.lineTo(x!, y!);
  path.closePath();
  return path;
}
export interface Hit { scale: number; angle: number; x: number; y: number; hull: Hull; radius: number }
export function createWreckLayer() {
  const shapes = [outline(SHAPES.scout), outline(SHAPES.viper)];
  const fracture = new Path2D('M-.52 -1.3 L.03 -.36 L-.32 -.1 L.26 .18 L-.1 .36 L.28 1.3');
  const plate = new Path2D('M-.76 -.42 L1.34 0 L-.76 .42 L-.29 0Z');
  const keel = new Path2D('M-1 -.19 L.84 -.09 L1.12 0 L.84 .09 L-1 .19Z');
  const symbol = new Path2D('M-5 -1 L0 -5 L5 -1 M-5 1 L0 5 L5 1 M-3 4 L3 -4');
  // Bake the shared outlines once per design and side. No texture holds a contract or a position.
  const sprites = new Map<string, HTMLCanvasElement>();
  let detail: Quality | undefined;
  function sprite(hull: Hull, quality: Quality) {
    if (detail !== quality) {
      sprites.clear();
      detail = quality;
    }
    const unit = hull.unit;
    const key = hull.job ? unit.id : 'enemy/' + unit.id;
    const cached = sprites.get(key);
    if (cached) return cached;
    const tile = document.createElement('canvas');
    const scale = quality === 'high' ? 64 : 32;
    tile.width = scale*3.5;
    tile.height = scale*3;
    const ctx = tile.getContext('2d')!;
    ctx.scale(scale,scale);
    ctx.translate(1.5,1.5);
    const shape = shapes[unit.ship_class === 'Utility' ? 0 : 1]!;
    ctx.fillStyle = hull.job ? '#485968' : '#594d65';
    ctx.fill(shape);
    ctx.strokeStyle = hull.job ? '#87a2ac' : '#ac91bb';
    ctx.lineWidth = .064;
    ctx.stroke(shape);
    ctx.clip(shape);
    if (quality !== 'low') {
      ctx.fillStyle = '#283849';
      ctx.fill(plate);
      if (quality === 'high') {
        ctx.fillStyle = '#647481';
        ctx.fill(keel);
        ctx.fillStyle = '#161e2b';
        ctx.beginPath();
        ctx.arc(.23, -.06, .16, 0, Math.PI*2);
        ctx.fill();
        ctx.fillStyle = '#8392a0';
        ctx.fillRect(-.93,.39,.47,.06);
        ctx.fillStyle = '#161e2b';
        for (let i=0; i<=size(unit); i++) ctx.fillRect(-.84+i*.22,-.85,.11,.45);
      }
    }
    ctx.fillStyle = stripes[unit.faction] ?? '#a4a599';
    ctx.fillRect(.4,-1,.22,2);
    ctx.lineWidth = .17;
    ctx.strokeStyle = '#0a101c';
    ctx.stroke(fracture);
    sprites.set(key,tile);
    return tile;
  }
  let snapshot: PlayerProjection | undefined;
  let objects: Hull[] = [];
  const hits: Hit[] = [];
  const labels = new Set<number>();
  const symbols = new Set<number>();
  let pointer: Point | null = null;
  function pick(point: Point) {
    let nearest: Hit | undefined;
    let best = Infinity;
    for (const hit of hits) {
      const d = Math.hypot(hit.x-point.x,hit.y-point.y);
      if (d <= hit.radius && d < best) { nearest = hit; best = d; }
    }
    return nearest;
  }
  function draw(ctx: CanvasRenderingContext2D, rig: BattlefieldCamera, width: number, height: number,
    view: PlayerProjection, opts: WreckOptions, effects: (hits: Hit[],tile: typeof sprite)=>void) {
    if (snapshot !== view) {
      objects = hulls(view, opts.units);
      if (!objects.length) sprites.clear();
      snapshot = view;
    }
    const far = !opts.cinematic && rig.distance > 3300;
    let count = 0;
    let rendered = 0;
    labels.clear();
    symbols.clear();
    for (const hull of objects) {
      const focused = hull.key === opts.selected;
      if (far && !opts.symbols && !focused && !(opts.roster && hull.job)) continue;
      const p = pose(hull, view, opts, rig);
      const { x,y,visible } = rig.screen(p,width,height,7);
      if (!visible || x < 0 || y < 0 || x > width || y > height) continue;
      const unit = hull.unit;
      const r = far ? 5 : Math.max(6, (7+unit.hull*2) * height * 1.207 / rig.distance);
      const radius = Math.max(15, r*1.4);
      const angle = p.angle + rig.yaw;
      const old = hits[count];
      if (old) {
        old.angle = angle;
        old.scale = r;
        old.x = x;
        old.y = y;
        old.hull = hull;
        old.radius = radius;
      }
      else hits.push({ x,y,hull,radius,scale:r,angle });
      count++;
      // Keep all contacts inspectable, but share a glyph in dense strategic cells.
      if (far) {
        const cell = Math.floor(x/12) + 10000*Math.floor(y/12);
        if (!focused && symbols.has(cell)) continue;
        symbols.add(cell);
      }
      rendered++;
      ctx.save();
      ctx.translate(x,y);
      if (far) {
        ctx.strokeStyle = hull.job ? '#819da6' : '#ad92ba';
        ctx.lineWidth = 1.4;
        ctx.stroke(symbol);
      } else {
        ctx.scale(r, r * Math.max(.62, Math.sin(rig.pitch)));
        ctx.rotate(p.angle + rig.yaw);
        ctx.drawImage(sprite(hull,opts.quality), -1.5,-1.5,3.5,3);
      }
      ctx.restore();
    }
    hits.length = count;
    effects(hits,sprite);
    if (opts.cinematic) return rendered;
    const hover = pointer && pick(pointer);
    ctx.save();
    for (const hit of hits) {
      const { x,y,hull,radius } = hit;
      const focus = hull.key === opts.selected || hit === hover;
      if (focus) {
        ctx.strokeStyle = '#ffcf87';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(x,y,radius+4,0,Math.PI*2);
        ctx.stroke();
      }
      if (!hull.job || (!focus && !opts.roster)) continue;
      const cell = Math.floor(x/42) + 10000*Math.floor(y/18);
      if (!focus && labels.has(cell)) continue;
      labels.add(cell);
      const fraction = hull.job.blocked ? 1 : Math.max(0,1-(hull.job.readyTick-view.tick)/(hull.unit.repair_seconds*view.tickRate));
      const top = y-radius-10;
      ctx.fillStyle = '#060d18';
      ctx.fillRect(x-17,top,34,6);
      ctx.fillStyle = hull.job.blocked ? '#f4bf73' : '#77cabf';
      ctx.fillRect(x-16,top+1,32*fraction,4);
      if (hull.job.blocked) {
        ctx.font = 'bold 10px system-ui';
        ctx.fillText(hull.job.blocked === 'capacity' ? 'CAP' : 'PAD',x-11,top-2);
      }
    }
    if (hover) {
      const { job,unit } = hover.hull;
      const info = job && progress(job,unit,view);
      const label = unit.name + ' · ' + (info ? job.blocked ? info.status : info.time+' · '+info.percent+'%' : 'Enemy wreckage');
      ctx.font = 'bold 12px system-ui';
      const w = ctx.measureText(label).width + 20;
      const left = Math.max(0, Math.min(width-w, hover.x-w/2));
      const top = Math.max(0, hover.y-hover.radius-53);
      ctx.fillStyle = '#132135';
      ctx.fillRect(left,top,w,26);
      ctx.fillStyle = '#e1eaf6';
      ctx.fillText(label,left+10,top+17);
    }
    ctx.restore();
    return rendered;
  }
  return { draw, pick, tiles: () => sprites.size, hover: (point: Point | null) => { pointer = point; } };
}

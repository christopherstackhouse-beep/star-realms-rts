import { combatProfile } from '@star-realms/simulation';
import type { Catalog } from '@star-realms/simulation';
import type { PlayerProjection, Point } from '@star-realms/protocol';
import { lossKey, publicKey } from './wreckage';
import type { Hull, Quality } from './wreckage';

type Unit = Catalog['units'][number];
export const profiles = [
  { name: 'Scout', seconds: .5, pieces: 3, bursts: 1 },
  { name: 'Fighter', seconds: .8, pieces: 4, bursts: 1 },
  { name: 'Corvette', seconds: 1.2, pieces: 7, bursts: 2 },
  { name: 'Destroyer', seconds: 1.8, pieces: 10, bursts: 3 },
  { name: 'Cruiser', seconds: 2.5, pieces: 15, bursts: 4 },
  { name: 'Capital', seconds: 3.5, pieces: 22, bursts: 5 },
] as const;
export const styles = {
  Blob: { hot: '#eeff89', edge: '#61fa44', metal: '#619a42', kind: 'organic' },
  'Trade Federation': { hot: '#ceffff', edge: '#28afff', metal: '#86c1da', kind: 'shield' },
  'Machine Cult': { hot: '#ffd273', edge: '#ff5419', metal: '#ae8273', kind: 'machine' },
  'Star Empire': { hot: '#fff5b9', edge: '#ff741f', metal: '#c59568', kind: 'armor' },
  Neutral: { hot: '#fff9e9', edge: '#efad75', metal: '#97a2ae', kind: 'metal' },
} as const;

// Local XY offsets in model radii. A model can replace any named socket group.
type Socket = readonly [number,number];
interface Sockets {
  bounds: number;
  engines: Socket[];
  weapons: Socket[];
  impacts: Socket[];
  fractures: Socket[];
  discharge: Socket[];
  debris: Socket[];
}
const base: Sockets = {
  bounds: 1, engines: [[-.92,0]], weapons: [[1,0]], impacts: [[.25,-.06],[-.53,.56],[.71,.13],[-.62,-.49],[0,0]],
  fractures: [[-.45,.61],[-.53,-.64],[.65,.15]], discharge: [[-.62,.41],[.88,0]],
  debris: [[-.59,.65],[.44,-.21],[-.57,-.48],[.87,.09]],
};
const overrides: Record<string,Partial<Sockets>> = {
  dreadnaught: { engines: [[-.82,-.65],[-1,0],[-.82,.65]], bounds: 1.1 },
  explorer: { engines: [[-.8,.35],[-.8,-.35]], impacts: [[.09,0]] },
  battle_mech: { discharge: [[-.54,-.65],[.35,.25]] },
};
const cache = new WeakMap<Unit,ReturnType<typeof resolve>>();
function resolve(unit: Unit) {
  const size = combatProfile(unit).size;
  return { size, ...profiles[size]!, ...styles[unit.faction], sockets: { ...base,...overrides[unit.id] } };
}
export function profile(unit: Unit) {
  let result = cache.get(unit);
  if (!result) { result = resolve(unit); cache.set(unit,result); }
  return result;
}

export const budgets = { sequences: 32, detailed: 10, fragments: 180, sparks: 280, arcs: 12, retrievals: 16, lights: 6 };
export const density = { low: .25, medium: .6, high: 1 };
export function limits(quality: Quality, still: boolean, strategic: boolean) {
  const factor = still || strategic ? 0 : density[quality];
  const scaled = (n: number) => Math.floor(n*factor);
  return { sequences: budgets.sequences, detailed: scaled(budgets.detailed),
    fragments: scaled(budgets.fragments), sparks: scaled(budgets.sparks),
    arcs: quality === 'low' ? 0 : scaled(budgets.arcs), retrievals: budgets.retrievals,
    lights: quality === 'low' ? 0 : scaled(budgets.lights) };
}
export const retrievalDuration = (unit: Unit) => .6 + profile(unit).size*.12;
export interface Burst { tick: number; speed: number; seed: number }
export interface Echo { tick: number; hull: Hull }
const samePoint = (a: Point,b: Point) => a.x === b.x && a.y === b.y;

// Only consecutive authoritative snapshots can start an effect. No render-frame event polling.
export class EffectHistory {
  readonly bursts = new Map<string,Burst>();
  readonly echoes = new Map<string,Echo>();
  readonly stands = new Set<number>();
  constructor(private previous: PlayerProjection, private units: ReadonlyMap<string,Unit>) {}

  update(view: PlayerProjection) {
    const old = this.previous;
    this.previous = view;
    if (old.tick === view.tick && old.matchId === view.matchId && old.playerId === view.playerId) return;
    if (old.matchId !== view.matchId || old.playerId !== view.playerId ||
        old.tick+1 !== view.tick || view.outcome !== 'playing') {
      this.bursts.clear();
      this.echoes.clear();
      this.stands.clear();
      return;
    }
    for (const [id,echo] of this.echoes) {
      if ((view.tick-echo.tick)/view.tickRate >= retrievalDuration(echo.hull.unit) ||
          !view.ships.some(s=>s.id===id)) this.echoes.delete(id);
    }
    if (this.bursts.size) {
      const present = new Set(view.enemyWreckage.map(publicKey));
      for (const job of view.recovery) if (job.loss) present.add(lossKey(job));
      for (const [key,b] of this.bursts) {
        if (!present.has(key) || view.tick-b.tick >= view.tickRate*12) this.bursts.delete(key);
      }
    }
    const start = (key: string, at: Point, speed: number) => {
      this.bursts.set(key,{ tick: view.tick,speed,seed: Math.floor(at.x*53+at.y*79+view.tick*17) });
    };
    for (const j of view.recovery) if (j.loss && j.orderedTick===view.tick) {
      const ship = old.ships.find(s=>s.id===j.shipId);
      if (ship) start(lossKey(j),j.loss,ship.speed);
    }
    const losses = view.combatEffects.filter(e=>e.kind==='disabled' && e.tick===view.tick);
    if (losses.length) for (const h of view.enemyWreckage) {
      if (losses.some(e=>samePoint(h,e.at))) {
        const ship = old.ships.find(s=>s.owner!==old.playerId && s.unitId===h.unitId && Math.hypot(s.x-h.x,s.y-h.y)<20);
        if (ship) start(publicKey(h),h,ship.speed);
      }
    }
    for (const event of view.recoveryEvents) {
      if (event.tick!==view.tick || event.kind!=='redeployed') continue;
      const job = old.recovery.find(j=>j.shipId===event.detail);
      if (!job?.loss || !view.ships.some(s=>s.id===job.shipId)) continue;
      this.echoes.set(job.shipId,{ tick:view.tick,hull:{ key:lossKey(job),unit:this.units.get(job.unitId)!,
        anchor:job.loss,heading:job.lossHeading ?? 0,job } });
    }
    for (const id of this.stands) if (!view.combatEffects.some(e=>e.id===id)) this.stands.delete(id);
    for (const e of view.combatEffects) if (e.kind==='last-stand') {
      const covered = view.enemyWreckage.some(h=>samePoint(h,e.at)) ||
        view.recovery.some(j=>j.loss && samePoint(j.loss,e.at));
      if (!covered) this.stands.delete(e.id);
      else if (e.tick===view.tick) this.stands.add(e.id);
    }
  }
}

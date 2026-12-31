import type { PlayerProjection } from '@star-realms/protocol';
import type { BattlefieldCamera } from './camera';
import { density, limits, profile, retrievalDuration } from './effect-profiles';
import type { Burst, EffectHistory } from './effect-profiles';
import { pose } from './wreckage';
import type { Hit, Hull, WreckOptions } from './wreckage';

type Context = CanvasRenderingContext2D;
type Style = ReturnType<typeof profile>;
const tau = Math.PI*2;
const clamp = (v: number) => Math.min(1,Math.max(0,v));
// Stateless, cosmetic samples keep fragment trajectories stable across skipped frames.
function noise(seed: number) {
  let n = Math.imul(seed ^ (seed>>>16),0x45d9f3b);
  n = Math.imul(n ^ (n>>>16),0x45d9f3b);
  return ((n ^ (n>>>16))>>>0)/4294967296;
}
function disk(c: Context,x: number,y: number,r: number,color: string,alpha: number) {
  c.fillStyle = color;
  c.globalAlpha = clamp(alpha);
  c.beginPath();
  c.arc(x,y,r,0,tau);
  c.fill();
}
function line(c: Context,x: number,y: number,u: number,v: number) {
  c.beginPath();
  c.moveTo(x,y);
  c.lineTo(u,v);
  c.stroke();
}
function arc(c: Context,p: Style,seed: number,r: number) {
  const [x,y] = p.sockets.discharge[0]!;
  const [u,v] = p.sockets.discharge[1]!;
  c.beginPath();
  c.moveTo(x,y);
  for (let k=1;k<10;k++) c.lineTo(x+(u-x)*k/10,y+(v-y)*k/10+(noise(seed+k)-.5)*.55);
  c.lineTo(u,v);
  c.strokeStyle = p.edge;
  c.lineWidth = 3/r;
  c.globalAlpha = .45;
  c.stroke();
  c.strokeStyle = '#e9fcff';
  c.lineWidth = 1.1/r;
  c.globalAlpha = .92;
  c.stroke();
}

export function createDestructionLayer() {
  const glows = new Map<string,HTMLCanvasElement>();
  function glow(c: Context,color: string,x: number,y: number,r: number,alpha: number) {
    let tile = glows.get(color);
    if (!tile) {
      tile = document.createElement('canvas');
      tile.width = tile.height = 128;
      const g = tile.getContext('2d')!;
      const ramp = g.createRadialGradient(64,64,0,64,64,64);
      ramp.addColorStop(0,'#ffffff');
      ramp.addColorStop(.14,color);
      ramp.addColorStop(.4,color+'85');
      ramp.addColorStop(1,color+'00');
      g.fillStyle = ramp;
      g.fillRect(0,0,128,128);
      glows.set(color,tile);
    }
    c.globalAlpha = clamp(alpha);
    c.drawImage(tile,x-r,y-r,r*2,r*2);
  }
  const plate = new Path2D('M-1 -.42 L.55 -.66 L1 .28 L-.55 .64Z');
  const tissue = new Path2D('M-1 0 Q-.53 -1.5 .12 -.7 Q1.6 -.6 .78 .28 Q.38 1.4 -.43 .55Z');
  const gear = new Path2D('M-1 -.7 H1 V-.2 H.2 V.5 H-.2 V-.2 H-1Z');
  const stats = { sequences:0, detailed:0, fragments:0, sparks:0, arcs:0, retrievals:0, lights:0, simplified:0 };
  const candidates: Hit[] = [];
  let cap = limits('high',false,false);
  function fragments(c: Context,p: Style,b: Burst,t: number,quantity: number,r: number,heading: number) {
    for (let i=0;i<quantity && stats.fragments<cap.fragments;i++) {
      const seed = b.seed+i*131;
      const large = p.size>=4 && i%3===0;
      const launch = large ? p.seconds*2.25/3.5 : p.seconds*(.03+.54*noise(seed));
      const age = t-launch;
      const life = (large ? 6 : p.size>=2 ? 4 : 2)*(1+noise(seed+1));
      if (age<0 || age>life) continue;
      const sockets = large ? p.sockets.fractures : p.sockets.debris;
      const [ox,oy] = sockets[i%sockets.length]!;
      const a = Math.atan2(oy,ox)+(noise(seed+2)-.5)*2.7;
      const dist = (1-Math.exp(-age*1.4))*(.6+noise(seed+3)*1.85);
      const spin = age*(noise(seed+4)-.5)*6;
      const scale = (large ? .2 : .047+.067*noise(seed+5))*(p.kind==='organic' ? 1.25 : 1);
      const carry = Math.min(.75,b.speed*.004)*Math.min(1,age);
      c.save();
      c.translate(ox+Math.cos(a)*dist+Math.cos(heading)*carry,oy+Math.sin(a)*dist+Math.sin(heading)*carry);
      c.rotate(a+spin);
      // Two independent tumble axes projected onto the battle plane.
      c.scale(scale*(.22+.78*Math.abs(Math.cos(spin*.8))),scale*(.12+.88*Math.abs(Math.sin(spin*1.3+seed))));
      const path = p.kind==='organic' ? tissue : p.kind==='machine' ? gear : plate;
      c.globalAlpha = .94*clamp((life-age)*.6);
      c.fillStyle = age<.36 ? p.hot : p.metal;
      c.fill(path);
      c.strokeStyle = age<1 ? p.edge : '#586473';
      c.lineWidth = Math.min(.27,.75/(r*scale));
      c.stroke(path);
      c.restore();
      stats.fragments++;
    }
  }

  function burst(c: Context,p: Style,b: Burst,t: number,r: number,detail: boolean,full: boolean,factor: number) {
    const phase = t/p.seconds;
    const organic = p.kind==='organic';
    const major = p.size===5;
    const timing = major ? capital : normal;
    const strength = detail ? 1 : .6;
    const lit = detail && stats.lights<cap.lights;
    if (lit) stats.lights++;
    if (p.kind==='shield' && phase<.6) {
      c.globalAlpha = .76*(1-phase/.6);
      c.strokeStyle = p.edge;
      c.lineWidth = 2/r;
      c.beginPath();
      c.ellipse(0,0,1.6-1.3*phase,1.26-1.5*phase,.1,phase*3,tau-phase*3);
      c.stroke();
    }
    const shutdown = major ? .96 : p.seconds*.39;
    if (t<shutdown && p.size>0) for (const [x,y] of p.sockets.engines) {
      const power = (1-t/shutdown)*(.75+.22*Math.cos(t*14));
      c.globalAlpha = power;
      c.fillStyle = p.hot;
      c.beginPath();
      c.ellipse(x-.45*power,y,.53*power,.086,0,0,tau);
      c.fill();
    }
    if (detail && t>=(major ? 1.25 : p.seconds*.12) && stats.arcs<cap.arcs && !organic) {
      arc(c,p,b.seed+Math.floor(t*9),r);
      stats.arcs++;
    }
    const total = detail ? p.bursts : 1;
    for (let i=0;i<total;i++) {
      const center = i===total-1 && total>1;
      const start = center ? .5 : timing[i]!;
      const local = (phase-start)/(center ? .48 : total===1 ? 1 : .38);
      if (local<0 || local>=1) continue;
      const [x,y] = p.sockets.impacts[(center ? p.sockets.impacts.length-1 : i)%p.sockets.impacts.length]!;
      const fade = (1-local)**1.3;
      const radius = p.sockets.bounds*(center ? 1.15 : .68)*(.34+Math.sqrt(local)*1.16);
      if (lit) glow(c,p.edge,x,y,radius*2.3,fade*.83);
      const lobes = detail ? full ? 12 : 6 : 3;
      for (let j=0;j<lobes;j++) {
        const seed = b.seed+31*i+17*j;
        const angle = noise(seed)*tau;
        const gap = radius*noise(seed+1)*(organic ? 1.5 : .78);
        const dx = x+Math.cos(angle)*gap;
        const dy = y+Math.sin(angle)*gap;
        const rad = radius*(.09+.25*noise(seed+2));
        disk(c,dx,dy,rad, j%3===1 ? p.hot : p.edge,fade*strength*.86);
        if (organic) disk(c,dx,dy,rad*.38,'#efffa1',fade);
      }
      disk(c,x,y,radius*.43,p.hot,fade*strength);
      disk(c,x,y,radius*.19,'#fffefa',fade);
      if (p.kind==='armor' && detail) {
        c.globalAlpha = fade*.84;
        c.strokeStyle = p.hot;
        c.lineWidth = .035;
        line(c,x-radius*1.7,y,x+radius*1.7,y);
      }
      const sparks = Math.round(factor*(p.kind==='machine' ? 42 : organic ? 14 : 23));
      for (let j=0;j<sparks && stats.sparks<cap.sparks;j++) {
        const seed = b.seed+31*i+j*19;
        const u = (phase-start)*p.seconds/(.2+.8*noise(seed+4));
        if (u>1) continue;
        const angle = noise(seed+1)*tau;
        const len = (.1+Math.sqrt(u)*2.25)*(.3+noise(seed+2));
        const dx = Math.cos(angle)*len;
        const dy = Math.sin(angle)*len;
        c.globalAlpha = (1-u)*.92;
        c.strokeStyle = j%2 ? p.hot : p.edge;
        c.lineWidth = Math.max(.019,1/r);
        if (organic) disk(c,x+dx,y+dy,.028+.075*u,p.edge,1-u);
        else line(c,x+dx,y+dy,x+dx*.81,y+dy*.81);
        stats.sparks++;
      }
    }
  }
  const capital = [0,.25/3.5,.75/3.5,1.25/3.5,.5];
  const normal = [0,.145,.31,.41,.5];

  function draw(c: Context,rig: BattlefieldCamera,w: number,h: number,v: PlayerProjection,o: WreckOptions,
    hits: Hit[],history: EffectHistory,tile: (h: Hull,q: WreckOptions['quality'])=>HTMLCanvasElement, fallback: boolean) {
    const far = !o.cinematic && rig.distance>3300;
    const quality = fallback && o.quality==='high' ? 'medium' : o.quality;
    const full = quality==='high' && (o.cinematic || rig.distance<1050);
    const factor = density[quality]*(full ? 1 : .7);
    cap = limits(quality,o.still,far);
    stats.sequences=stats.detailed=stats.fragments=stats.sparks=stats.arcs=stats.lights=stats.retrievals=stats.simplified=0;
    candidates.length=0;
    if (v.outcome!=='playing') return stats;
    for (const hit of hits) {
      const b = history.bursts.get(hit.hull.key);
      if (b) candidates.push(hit);
      else if (cap.arcs && hit.hull.job && (v.tick-hit.hull.job.orderedTick)/v.tickRate>4) candidates.push(hit);
    }
    const score = (a: Hit) => profile(a.hull.unit).size*3-Math.hypot(a.x-w/2,a.y-h/2)/w;
    if (candidates.length>cap.detailed) candidates.sort((a,b)=>score(b)-score(a));
    for (const hit of candidates) {
      const { hull, x, y, scale:r, angle } = hit;
      const b = history.bursts.get(hull.key);
      const p = profile(hull.unit);
      const age = (v.tick-(b?.tick ?? hull.job!.orderedTick))/v.tickRate;
      const active = b && age<p.seconds;
      if (active && (far || o.still || stats.sequences>=cap.sequences)) {
        c.save();
        disk(c,x,y,far ? 5 : r*.64,p.hot,(o.still ? .29 : .52)*(1-age/p.seconds));
        c.restore();
        stats.simplified++;
        continue;
      }
      if (far || o.still) continue;
      c.save();
      c.translate(x,y);
      c.scale(r,r*Math.max(.62,Math.sin(rig.pitch)));
      c.rotate(angle);
      const detail = stats.detailed<cap.detailed;
      if (active) {
        stats.sequences++;
        if (detail) stats.detailed++;
        else stats.simplified++;
        burst(c,p,b,age,r,detail,full,factor);
      } else if (cap.arcs && stats.arcs<cap.arcs) {
        const period = 17-p.size*2;
        const phase = (age+noise(Math.floor(hull.anchor.x*11+hull.anchor.y))*period)%period;
        if (phase<.36) {
          if (p.kind==='organic') glow(c,p.edge,0,0,.45,.36);
          else arc(c,p,Math.floor(phase*6),r);
          stats.arcs++;
        }
      }
      if (b && stats.fragments<cap.fragments) fragments(c,p,b,age,Math.ceil(p.pieces*factor),r,hull.heading+rig.yaw-angle);
      c.restore();
    }
    for (const echo of history.echoes.values()) {
      const pos = pose(echo.hull,v,o,rig);
      const at = rig.screen(pos,w,h,7);
      if (!at.visible || at.x<0 || at.y<0 || at.x>w || at.y>h) continue;
      const t = (v.tick-echo.tick)/v.tickRate/retrievalDuration(echo.hull.unit);
      const r = Math.max(6,(7+echo.hull.unit.hull*2)*h*1.207/rig.distance);
      c.save();
      c.translate(at.x,at.y);
      if (far || o.still || stats.retrievals>=cap.retrievals) {
        disk(c,0,0,far ? 4 : r*.7,'#83f5ff',.38*(1-t));
        stats.simplified++;
      } else {
        stats.retrievals++;
        c.scale(r,r*Math.max(.62,Math.sin(rig.pitch)));
        c.rotate(pos.angle+rig.yaw);
        const front = -1.5+t*3.5;
        glow(c,'#51c9ff',0,0,1.9,.57*(1-t));
        c.save();
        c.beginPath();
        c.rect(front,-1.5,3.5,3);
        c.clip();
        c.globalAlpha = 1-t;
        c.drawImage(tile(echo.hull,quality),-1.5,-1.5,3.5,3);
        c.restore();
        c.strokeStyle = '#bffaff';
        c.lineWidth = 1.6/r;
        c.globalAlpha = .9*(1-t);
        line(c,front,-1.1,front,1.1);
        for (let i=0;i<32*factor && stats.sparks<cap.sparks;i++) {
          const u = noise(i*83+echo.tick);
          const x = -1.4+u*3;
          if (x>front) continue;
          const k = clamp((1-t)/(1-u));
          disk(c,x*k,(noise(i*17+4)-.5)*1.75*k,.045,'#90faff',1-t);
          stats.sparks++;
        }
      }
      c.restore();
    }
    return stats;
  }
  return { draw, stats };
}

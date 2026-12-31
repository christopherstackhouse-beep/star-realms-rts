import { PLAYER_IDS } from '@star-realms/protocol';
import type { CombatEffect, CombatOrder, PlayerId, Point, Stance, TargetPriority } from '@star-realms/protocol';
import { clampPoint, distance } from './battlefield';
import type { Battlefield, Obstacle } from './battlefield';
import type { Catalog } from './catalog';
import type { CombatAsset, CombatContribution, CombatJournal } from './combat-journal';
import { combatBalance as rules, effectiveness, profile, sensorRange, weaponPeriod, weaponRange } from './combat-balance';
import { clearSegment, findRoute } from './navigation';
import type { Ship } from './ships';
import type { TradeRoutes } from './trade';

type Home = { readonly id: string; readonly owner: PlayerId; readonly position: Point; readonly radius: number; hull: number };
type Entity =
  | { readonly id: string; readonly owner: PlayerId; readonly position: Point; readonly radius: number; readonly ship: Ship }
  | { readonly id: string; readonly owner: PlayerId; readonly position: Point; readonly radius: number; readonly home: Home };

const cellSize = 250;
const tolerance = 1e-8;
const routeRefresh = 8;
type ObservedEffect = { effect: CombatEffect; source: string; target: string | null };

const shipAsset = (ship: Ship): CombatAsset => ({ id: ship.id, owner: ship.owner, unitId: ship.unit.id });
const asset = (entity: Entity): CombatAsset => 'ship' in entity ? shipAsset(entity.ship) :
  { id: entity.id, owner: entity.owner, unitId: null };

const compareId = (a: Entity, b: Entity) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const point = (value: Point): Point => ({ x: value.x, y: value.y });

function edgeDistance(from: Point, target: Entity) {
  return Math.max(0, distance(from, target.position) - ('home' in target ? target.radius : 0));
}

class SpatialShips {
  private readonly cells = new Map<string, Entity[]>();

  constructor(ships: readonly Entity[]) {
    for (const entity of ships) {
      const key = this.key(entity.position.x, entity.position.y);
      const bucket = this.cells.get(key) ?? [];
      bucket.push(entity);
      this.cells.set(key, bucket);
    }
  }

  private key(x: number, y: number) {
    return `${Math.floor(x / cellSize)},${Math.floor(y / cellSize)}`;
  }

  // A projection needs one witness, not a materialized array of all neighbors.
  sensed(owner: PlayerId, at: Point, radius: number) {
    const left = Math.floor((at.x-radius)/cellSize)*cellSize;
    const top = Math.floor((at.y-radius)/cellSize)*cellSize;
    for (let y=top; y<=at.y+radius; y+=cellSize) {
      for (let x=left; x<=at.x+radius; x+=cellSize) {
        const bucket = this.cells.get(this.key(x,y));
        if (!bucket) continue;
        for (const s of bucket) {
          if (s.owner === owner && 'ship' in s && distance(at,s.position) <= sensorRange(s.ship.unit)) return true;
        }
      }
    }
    return false;
  }

  nearby(origin: Point, radius: number, excludeOwner?: PlayerId): Entity[] {
    const result: Entity[] = [];
    const left = Math.floor((origin.x - radius) / cellSize) * cellSize;
    const top = Math.floor((origin.y - radius) / cellSize) * cellSize;
    for (let y = top; y <= origin.y + radius; y += cellSize) {
      for (let x = left; x <= origin.x + radius; x += cellSize) {
        const bucket = this.cells.get(this.key(x, y));
        if (bucket) for (const candidate of bucket) {
          if (candidate.owner !== excludeOwner && distance(origin, candidate.position) <= radius) result.push(candidate);
        }
      }
    }
    return result;
  }
}

export class Combat {
  private readonly homes: Record<PlayerId, Home>;
  private readonly activeCounts = { a: 0, b: 0 };
  private readonly seen = { a: new Set<string>(), b: new Set<string>() };
  private readonly tradeContacts = {
    a: new Map<string, Obstacle>(),
    b: new Map<string, Obstacle>(),
  };
  private readonly effects: Record<PlayerId, ObservedEffect[]> = { a: [], b: [] };
  private readonly deathWitnesses = new Map<string, readonly PlayerId[]>();
  private readonly entities = new Map<string, Entity>();
  private grid = new SpatialShips([]);
  private readonly nextEvent = { a: 1, b: 1 };
  private ended = false;
  private winner: PlayerId | null = null;

  constructor(
    private readonly field: Battlefield, private readonly ships: readonly Ship[],
    private readonly balance: Catalog['balance'], private readonly trade: TradeRoutes,
    homeAuthority?: Partial<Record<PlayerId, number>>, private readonly journal?: CombatJournal,
  ) {
    const makeHome = (owner: PlayerId): Home => {
      const position = field.homeworlds.find(home => home.id === owner)!;
      return {
        id: `home:${owner}`, owner, position,
        radius: field.obstacles.find(obstacle => obstacle.id === owner)!.radius,
        hull: homeAuthority?.[owner] ?? balance.starting_authority,
      };
    };
    this.homes = { a: makeHome('a'), b: makeHome('b') };
    this.refresh();
  }

  get finished() { return this.ended; }

  outcome(player: PlayerId) {
    if (!this.ended) return 'playing';
    if (!this.winner) return 'draw';
    return this.winner === player ? 'victory' : 'defeat';
  }

  authority(player: PlayerId) { return this.homes[player].hull; }

  visible(player: PlayerId, id: string) { return this.seen[player].has(id); }

  sandboxDiagnostic(id: string, reveal: boolean) {
    const source = this.entities.get(id);
    if (!this.journal || !source || !('ship' in source) || (!reveal && !this.visible('a', id))) return;
    const { unit, combat } = source.ship;
    const { role, size, preferred, range } = profile(unit);
    const target = combat.targetId ? this.entities.get(combat.targetId) : undefined;
    const visible = target && (reveal || this.visible('a', target.id));
    const gap = visible ? edgeDistance(source.position, target) : 0;
    return { role, size, preferred, range, target: visible ? {
      ...point(target.position), id: target.id, gap,
      factor: effectiveness(unit, 'ship' in target ? target.ship.unit : null, gap),
    } : null };
  }

  recentEffects(player: PlayerId) {
    return this.effects[player].flatMap(({ effect, source, target }) => {
      if (target && !target.startsWith('home:') && !this.visible(player, target) && !this.deathWitnesses.get(target)?.includes(player)) return [];
      const { from, ...visible } = effect;
      if (from && !this.visible(player, source) && !this.deathWitnesses.get(source)?.includes(player)) {
        return [{ ...visible, at: point(effect.at), kind: 'impact' as const, faction: 'Neutral' }];
      }
      return [{ ...visible, at: point(effect.at), ...(from ? { from: point(from) } : {}) }];
    });
  }

  refresh() {
    this.entities.clear();
    this.activeCounts.a = this.activeCounts.b = 0;
    const active: Entity[] = [];
    for (const ship of this.ships) {
      if (ship.combat.disabledAt !== null) continue;
      const entity: Entity = { id: ship.id, owner: ship.owner, position: ship.position, radius: ship.radius, ship };
      this.entities.set(entity.id, entity);
      active.push(entity);
      this.activeCounts[ship.owner]++;
    }
    for (const home of Object.values(this.homes)) if (home.hull > 0) {
      this.entities.set(home.id, { ...home, home });
    }
    this.grid = new SpatialShips(active);
    for (const owner of PLAYER_IDS) {
      this.seen[owner].clear();
      this.observe(owner, this.homes[owner].position, rules.homeworldSensor);
    }
    for (const entity of active) if ('ship' in entity) {
      this.seen[entity.owner].add(entity.id);
      this.observe(entity.owner, entity.position, sensorRange(entity.ship.unit));
    }
  }

  private observe(owner: PlayerId, origin: Point, radius: number) {
    const seen = this.seen[owner];
    if (this.activeCounts[owner === 'a' ? 'b' : 'a']) {
      for (const candidate of this.grid.nearby(origin, radius, owner)) seen.add(candidate.id);
    }
    const enemyHome = this.entities.get(owner === 'a' ? 'home:b' : 'home:a');
    if (enemyHome && edgeDistance(origin, enemyHome) <= radius) seen.add(enemyHome.id);
  }

  allows(player: PlayerId, order: CombatOrder) {
    if (order.kind === 'attack') {
      const target = this.entities.get(order.targetId);
      return target !== undefined && target.owner !== player && this.visible(player, target.id);
    }
    if (order.kind === 'escort') {
      const target = this.entities.get(order.targetId);
      return target?.owner === player && 'ship' in target;
    }
    return true;
  }

  tactics(ship: Ship, stance: Stance, priority: TargetPriority) {
    if (ship.combat.stance === stance && ship.combat.priority === priority) return;
    const previous = ship.combat.stance;
    ship.combat.stance = stance;
    ship.combat.priority = priority;
    if (stance === 'hold' && previous !== 'hold' && !ship.tradeRun) {
      this.mission(ship, 'hold', ship.position);
      ship.route = [];
      ship.speed = 0;
    } else {
      if (previous === 'hold' && stance !== 'hold' && ship.combat.mission === 'hold') {
        ship.combat.mission = 'defend';
      }
      ship.combat.targetId = null;
    }
  }

  mission(ship: Ship, kind: Ship['combat']['mission'], anchor: Point) {
    const state = ship.combat;
    state.mission = kind;
    state.anchor = point(anchor);
    state.escortId = null;
    state.designated = null;
    state.targetId = null;
    state.resumeRoute = null;
    state.nextRoute = 0;
    state.correction = null;
  }

  designate(ship: Ship, targetId: string) {
    ship.combat.resumeRoute ??= [...ship.route];
    ship.combat.designated = { id: targetId, origin: point(ship.position) };
    ship.combat.targetId = null;
    ship.combat.nextRoute = 0;
  }

  escort(ship: Ship, targetId: string) {
    this.mission(ship, 'escort', ship.position);
    ship.combat.escortId = targetId;
    ship.route = [];
  }

  redeployed(id: string) {
    this.deathWitnesses.delete(id);
  }

  step(tick: number, forced: ReadonlySet<string> = new Set(), ceasefire=false) {
    this.refresh();
    for (const owner of PLAYER_IDS) this.effects[owner] = this.effects[owner].filter(({ effect }) => effect.tick > tick - 14);
    const hits = new Map<Entity, number>();
    const shots = this.journal ? new Map<Entity, CombatContribution[]>() : undefined;
    for (const ship of this.ships) {
      if (ship.combat.disabledAt !== null) continue;
      if (forced.has(ship.id)) {
        hits.set(this.entities.get(ship.id)!, ship.combat.hull);
        continue;
      }
      if (ceasefire || ship.tradeRun) continue;
      this.engage(ship, tick, hits, shots);
    }
    // Every ship that was operational at the start of this fire phase gets its
    // shot. Last Stand resolves in subsequent simultaneous waves.
    let wave = this.damage(hits, tick, 'weapon', shots);
    const losses = [...wave];
    if (wave.length) this.refresh();
    while (wave.length) {
      const discharge = new Map<Entity, number>();
      const standHits = this.journal ? new Map<Entity, CombatContribution[]>() : undefined;
      for (const source of wave) {
        if (source.unit.last_stand_damage <= 0) continue;
        const radius = source.unit.last_stand_radius;
        const targets = this.nearbyTargets(source.position, radius, source.owner)
          .filter(target => this.canDamage(source.owner, target))
          .sort(compareId);
        if (!targets.length) continue;
        this.emit(tick, 'last-stand', source, source.position, undefined, radius);
        const share = source.unit.last_stand_damage / targets.length;
        if (this.journal) {
          const affected = targets.map(target => ({ target: asset(target), share }));
          const visibleTargets = affected.filter(entry => this.observed(entry.target));
          const event = { kind: 'last-stand' as const, source: shipAsset(source) };
          const full = { ...event, targets: affected, total: source.unit.last_stand_damage };
          this.journal.record(tick, full, this.observed(source) &&
            (visibleTargets.length === affected.length ? full : { ...event, targets: visibleTargets }));
        }
        for (const target of targets) this.collect(discharge, target, share, source, standHits);
      }
      wave = this.damage(discharge, tick, 'last-stand', standHits);
      losses.push(...wave);
      if (wave.length) this.refresh();
    }
    if (this.homes.a.hull === 0 || this.homes.b.hull === 0) {
      this.ended = true;
      this.winner = this.homes.a.hull > 0 ? 'a' : this.homes.b.hull > 0 ? 'b' : null;
      this.journal?.record(tick, { kind: 'outcome', winner: this.winner }, true);
    }
    return losses;
  }

  private nearbyTargets(origin: Point, radius: number, owner: PlayerId) {
    const targets = this.grid.nearby(origin, radius, owner);
    for (const home of Object.values(this.homes)) {
      const target = this.entities.get(home.id);
      if (target && edgeDistance(origin, target) <= radius) targets.push(target);
    }
    return targets;
  }

  private canDamage(owner: PlayerId, target: Entity) {
    // Future structure protection belongs here, before damage is collected.
    return target.owner !== owner && ('ship' in target ? target.ship.combat.disabledAt === null : target.home.hull > 0);
  }

  private pick(ship: Ship, range: number, anchor: Point) {
    const state = ship.combat;
    const leash = state.stance === 'aggressive' ? rules.aggressiveLeash : rules.defensiveLeash;
    const canPursue = state.stance !== 'hold' && state.mission !== 'move' && state.mission !== 'reform';
    const possible = (entity: Entity) =>
      this.canDamage(ship.owner, entity) && this.visible(ship.owner, entity.id) &&
      (state.mission !== 'raid' || ('ship' in entity && entity.ship.tradeRun !== null)) &&
      (edgeDistance(ship.position, entity) <= range || (canPursue &&
        edgeDistance(anchor, entity) <= leash && distance(anchor, ship.position) <= leash));

    const designated = state.designated;
    if (designated) {
      const chosen = this.entities.get(designated.id);
      if (chosen && this.canDamage(ship.owner, chosen) && this.visible(ship.owner, chosen.id) &&
          (edgeDistance(ship.position, chosen) <= range || (state.stance !== 'hold' &&
          edgeDistance(designated.origin, chosen) <= rules.explicitLeash && distance(designated.origin, ship.position) <= rules.explicitLeash))) {
        return chosen;
      }
      state.designated = null;
    }

    // Each player sees all its own ships. No additional contacts means no legal targets.
    if (this.seen[ship.owner].size === this.activeCounts[ship.owner]) return;
    const existing = state.targetId && this.entities.get(state.targetId);
    if (existing && possible(existing) && edgeDistance(ship.position, existing) <= range) return existing;
    // Prefer immediate fire over a chase. Keep a valid pursuit if no shot is available.
    const preferences = profile(ship.unit).targets;
    let best: Entity | undefined;
    let bestRank = Infinity;
    let bestScore = Infinity;
    const pursuing = existing && possible(existing) ? existing : undefined;
    for (const candidate of this.nearbyTargets(ship.position, pursuing || !canPursue ? range : Math.max(range, leash * 2), ship.owner)) {
      if (!possible(candidate)) continue;
      const gap = edgeDistance(ship.position, candidate);
      const role = 'ship' in candidate ? profile(candidate.ship.unit).role : 'structure';
      const economic = 'ship' in candidate && candidate.ship.tradeRun !== null;
      const preferred = state.priority === 'balanced' ? preferences.includes(role) || (economic && preferences.includes('support'))
        : state.priority === 'ships' ? 'ship' in candidate : 'home' in candidate;
      const threat = 'ship' in candidate && weaponRange(candidate.ship.unit) >= gap;
      const rank = (gap > range ? 2 : 0) + (preferred ? 0 : 1);
      const score = gap - (threat ? 240 : 0);
      if (!best || rank < bestRank || (rank === bestRank &&
          (score < bestScore || (score === bestScore && compareId(candidate, best) < 0)))) {
        bestRank = rank;
        best = candidate;
        bestScore = score;
      }
    }
    return best ?? pursuing;
  }

  private engage(ship: Ship, tick: number, hits: Map<Entity, number>, shots?: Map<Entity, CombatContribution[]>) {
    const state = ship.combat;
    if (state.mission === 'retreat') {
      if (ship.route.length) return;
      // Retreat suppresses fire until arrival, then holds the escape point.
      state.mission = 'hold';
      state.stance = 'hold';
    }
    const escort = state.escortId && this.entities.get(state.escortId);
    if (escort) state.anchor = escort.position;
    else if (state.mission === 'escort') { state.mission = 'defend'; state.escortId = null; }

    if (state.mission === 'attack-move' && state.resumeRoute === null && !state.targetId) {
      state.anchor = ship.position;
    }
    if (state.mission === 'reform' && !ship.route.length) state.mission = 'defend';
    const range = weaponRange(ship.unit);
    const target = range > 0 ? this.pick(ship, range, state.anchor) : undefined;
    if (!target) {
      state.targetId = null;
      state.correction = null;
      state.pursuingRaidTarget = false;
      if (state.resumeRoute) {
        const next = state.resumeRoute[0];
        ship.route = next ? [...this.route(ship, next), ...state.resumeRoute.slice(1)]
          : (state.mission === 'defend' || state.mission === 'attack-move' || state.mission === 'raid') && distance(ship.position, state.anchor) > 3 ? this.route(ship, state.anchor) : [];
        state.resumeRoute = null;
      }
      if (escort && distance(ship.position, escort.position) > rules.escortSpacing * 1.35) {
        this.approach(ship, escort.position, rules.escortSpacing, tick);
      }
      return;
    }

    if (state.targetId !== target.id) {
      state.pursuingRaidTarget = false;
      if (state.mission === 'raid') {
        this.journal?.record(tick, { kind: 'raid-acquired', source: shipAsset(ship), target: asset(target) },
          this.observed(ship) && this.observed(target));
      }
    }
    state.targetId = target.id;
    const gap = edgeDistance(ship.position, target);
    if (gap <= range && tick >= state.nextShot) {
      const period = weaponPeriod(ship.unit, this.balance.simulation_hz);
      state.nextShot = tick + period;
      const base = ship.unit.combat_value * period / (this.balance.combat_interval_s * this.balance.simulation_hz);
      const factor = effectiveness(ship.unit, 'ship' in target ? target.ship.unit : null, gap);
      this.collect(hits, target, base * factor, ship, shots);
      this.emit(tick, 'beam', ship, target.position, target);
    }
    const fixedOrder = state.mission === 'move' || state.mission === 'reform' || state.mission === 'hold';
    if (state.stance === 'hold' || (!state.designated && fixedOrder)) return;
    if (escort && !state.designated && distance(ship.position, escort.position) > rules.escortSpacing * 1.35) {
      this.approach(ship, escort.position, rules.escortSpacing, tick);
      return;
    }
    const { preferred, adjust } = profile(ship.unit);
    const { tolerance } = rules.positioning;
    const leash = state.stance === 'aggressive' ? rules.aggressiveLeash : rules.defensiveLeash;
    const pursue = gap > range || (adjust && gap > preferred + tolerance &&
      (state.designated || edgeDistance(state.anchor, target) <= Math.max(range, leash)));
    state.resumeRoute ??= [...ship.route];
    if (pursue && (!escort || state.designated || edgeDistance(escort.position, target) <= preferred + rules.escortSpacing)) {
      this.approach(ship, target.position, ('home' in target ? target.radius : 0) + preferred, tick);
      if (state.mission === 'raid' && ship.route.length && !state.pursuingRaidTarget) {
        state.pursuingRaidTarget = true;
        this.journal?.record(tick, { kind: 'raid-pursuit', source: shipAsset(ship), target: asset(target) },
          this.observed(ship) && this.observed(target));
      }
      return;
    }
    state.pursuingRaidTarget = false;
    if (!state.correction || ship.route[0] !== state.correction) {
      ship.route = [];
      ship.speed = 0;
      if (!state.correction && adjust && !escort && state.mission !== 'raid' && tick >= state.adjustAt) {
        this.space(ship, target, gap, preferred, tick);
      }
    }
  }

  // One short, unobstructed correction per engagement. Never chain retreats on target switches.
  private space(ship: Ship, target: Entity, gap: number, preferred: number, tick: number) {
    const { cooldownTicks, spacing, step, tolerance } = rules.positioning;
    ship.combat.adjustAt = tick + cooldownTicks;
    const from = ship.position;
    const neighbor = this.grid.nearby(from, spacing).find(other => other.owner === ship.owner && other.id < ship.id);
    const retreat = Math.min(step, Math.max(0, preferred - gap - tolerance));
    if (!neighbor && !retreat) return;
    const angle = Math.atan2(from.y - target.position.y, from.x - target.position.x);
    const x = Math.cos(angle), y = Math.sin(angle);
    const side = neighbor ? ((from.y - neighbor.position.y) * x - (from.x - neighbor.position.x) * y < 0 ? -1 : 1) : 0;
    const lateral = side * Math.min(step, spacing / 2);
    const radial = Math.min(retreat, Math.sqrt(step ** 2 - lateral ** 2));
    const end = clampPoint({ x: from.x + radial * x - lateral * y, y: from.y + radial * y + lateral * x }, this.field, ship.radius);
    if (edgeDistance(end, target) > weaponRange(ship.unit) || !clearSegment(from, end, this.field.obstacles, ship.radius)) return;
    ship.route = [end];
    ship.combat.correction = end;
  }

  private route(ship: Ship, destination: Point) {
    return findRoute(ship.position, destination, this.field, this.field.obstacles, ship.radius);
  }

  private approach(ship: Ship, destination: Point, spacing: number, tick: number) {
    if (tick < ship.combat.nextRoute) return;
    ship.combat.nextRoute = tick + routeRefresh;
    const gap = distance(ship.position, destination);
    if (gap <= spacing) return;
    const ratio = spacing / gap;
    let target = clampPoint({
      x: destination.x + (ship.position.x - destination.x) * ratio,
      y: destination.y + (ship.position.y - destination.y) * ratio,
    }, this.field, ship.radius);
    // Fan out along the firing arc when several nearby ships converge.
    // Only sample local crowding on route refresh, never on formation moves.
    const state = ship.combat;
    if (state.targetId && !state.escortId && state.mission !== 'raid' && profile(ship.unit).adjust) {
      const separation = rules.positioning.spacing;
      const nearby = this.grid.nearby(ship.position, separation * 3);
      const dx = (ship.position.x - destination.x) / gap;
      const dy = (ship.position.y - destination.y) / gap;
      let pressure = 0;
      for (const ally of nearby) {
        if (ally.id === ship.id || ally.owner !== ship.owner || !('ship' in ally) ||
            !weaponRange(ally.ship.unit) || ally.ship.combat.mission === 'move') continue;
        const lateral = (ship.position.y - ally.position.y) * dx - (ship.position.x - ally.position.x) * dy;
        pressure += Math.sign(lateral);
      }
      if (pressure) {
        const angle = Math.atan2(dy, dx) + Math.sign(pressure) *
          Math.min(.62, Math.acos(spacing / gap), Math.abs(pressure) * separation * .7 / spacing);
        const alternative = clampPoint({
          x: destination.x + spacing * Math.cos(angle), y: destination.y + spacing * Math.sin(angle),
        }, this.field, ship.radius);
        if (clearSegment(ship.position, alternative, this.field.obstacles, ship.radius + 3)) target = alternative;
      }
    }
    const end = ship.route.at(-1);
    if (!end || distance(end, target) > 16) ship.route = this.route(ship, target);
  }

  tradeThreats(): Record<PlayerId, readonly Obstacle[]> {
    const result: Record<PlayerId, Obstacle[]> = { a: [], b: [] };
    const maxSensor = this.ships.reduce((max, ship) => Math.max(max, sensorRange(ship.unit)), 0);
    for (const owner of PLAYER_IDS) {
      const contacts = this.tradeContacts[owner];
      for (const id of this.seen[owner]) {
        const entity = this.entities.get(id);
        if (!entity || entity.owner === owner || !('ship' in entity)) continue;
        const range = weaponRange(entity.ship.unit);
        if (range <= 0) continue;
        contacts.set(id, { id, ...point(entity.position), radius: range + rules.tradeSafety.weaponBuffer });
      }
      for (const [id, contact] of contacts) {
        // A lost contact remains at its last observed point until friendly sensors
        // can see that the point is empty. Retreat alone cannot clear a blockade.
        if (this.deathWitnesses.get(id)?.includes(owner) || (!this.visible(owner, id) &&
            this.covers(owner, contact, maxSensor))) contacts.delete(id);
        else result[owner].push(contact);
      }
    }
    return result;
  }

  visibleWreckage(owner: PlayerId) {
    const hulls: (Point & { unitId: string; heading: number })[] = [];
    let range: number | undefined;
    for (const s of this.ships) {
      if (s.owner === owner || s.combat.disabledAt === null) continue;
      if (range === undefined) range = this.ships.reduce((max, p) => p.owner === owner && p.combat.disabledAt === null
        ? Math.max(max, sensorRange(p.unit)) : max, 0);
      if (distance(this.homes[owner].position,s.position) <= rules.homeworldSensor ||
          (range > 0 && this.grid.sensed(owner,s.position,range))) {
        hulls.push({ x: s.position.x, y: s.position.y, unitId: s.unit.id, heading: s.heading });
      }
    }
    return hulls;
  }

  private covers(owner: PlayerId, position: Point, maxSensor: number) {
    return distance(this.homes[owner].position, position) <= rules.homeworldSensor ||
      this.grid.nearby(position, maxSensor).some(entity => entity.owner === owner &&
        'ship' in entity && distance(position, entity.position) <= sensorRange(entity.ship.unit));
  }

  private observed(entity: { readonly id: string; readonly owner: PlayerId }) {
    return entity.owner === 'a' || this.visible('a', entity.id) || this.deathWitnesses.get(entity.id)?.includes('a') === true;
  }

  private collect(hits: Map<Entity, number>, target: Entity, amount: number, source: Ship,
    contributions?: Map<Entity, CombatContribution[]>) {
    hits.set(target, (hits.get(target) ?? 0) + amount);
    if (!contributions) return;
    const list = contributions.get(target) ?? [];
    list.push({ source: shipAsset(source), amount });
    contributions.set(target, list);
  }

  private damage(hits: Map<Entity, number>, tick: number, cause: 'weapon' | 'last-stand',
    contributions?: Map<Entity, CombatContribution[]>) {
    const disabled: Ship[] = [];
    for (const [target, amount] of [...hits].sort(([a], [b]) => compareId(a, b))) {
      if ('ship' in target && target.ship.combat.disabledAt !== null) continue;
      const health = 'home' in target ? target.home : target.ship.combat;
      const before = health.hull;
      health.hull = this.remainingHull(before, amount);
      const sources = contributions?.get(target);
      if (sources) {
        const event = { kind: 'damage' as const, cause, target: asset(target), before, after: health.hull, sources };
        const visibleSources = sources.filter(hit => hit.source && this.observed(hit.source));
        const hiddenDamage = sources.reduce((total, hit) => total + (hit.source && this.observed(hit.source) ? 0 : hit.amount), 0);
        if (hiddenDamage) visibleSources.push({ source: null, amount: hiddenDamage });
        this.journal?.record(tick, event, this.observed(target) && { ...event, sources: visibleSources });
      }
      if ('home' in target || health.hull !== 0) continue;
      const ship = target.ship;
      this.journal?.record(tick, { kind: 'disabled', ship: shipAsset(ship) }, this.observed(ship));
      this.deathWitnesses.set(ship.id, PLAYER_IDS.filter(player => player === ship.owner || this.visible(player, ship.id)));
      this.emit(tick, 'disabled', ship, ship.position);
      ship.combat.disabledAt = tick;
      ship.combat.targetId = null;
      ship.combat.designated = null;
      ship.combat.resumeRoute = null;
      ship.wasTrading = ship.tradeRun !== null;
      this.trade.stop(ship);
      ship.route = [];
      ship.speed = 0;
      disabled.push(ship);
    }
    return disabled;
  }

  private remainingHull(current: number, damage: number) {
    const left = current - damage;
    return left <= tolerance ? 0 : left;
  }

  private emit(tick: number, kind: CombatEffect['kind'], source: Ship, at: Point, target?: Entity, radius?: number) {
    for (const player of PLAYER_IDS) {
      const seesSource = player === source.owner || this.visible(player, source.id) || this.deathWitnesses.get(source.id)?.includes(player);
      const seesTarget = target && (target.owner === player || this.visible(player, target.id));
      if (target ? !seesTarget : !seesSource) continue;
      const beam = target && seesSource;
      this.effects[player].push({ source: source.id, target: target?.id ?? null, effect: {
        id: this.nextEvent[player]++, tick, kind: target && !beam ? 'impact' : kind, at: point(at),
        faction: seesSource ? source.unit.faction : 'Neutral',
        ...(beam ? { from: point(source.position) } : {}),
        ...(radius === undefined ? {} : { radius }),
      } });
      if (this.effects[player].length > 96) this.effects[player].shift();
    }
  }
}

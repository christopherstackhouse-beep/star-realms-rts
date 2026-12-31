import type { PlayerId, Point, ShipProjection } from '@star-realms/protocol';
import type { BattlefieldCamera } from './camera';
import type { BattlefieldSession } from './session';

export type TouchMode = 'rally' | 'pan' | 'select' | 'move' | 'attack' | 'attack-move' | 'defend' | 'escort' | 'retreat';

export interface FieldActions {
  placeShip?: ((point: Point) => void) | null;
  wrecks: import('./wreckage').WreckOptions;
  selected: ReadonlySet<string>;
  touchMode: TouchMode;
  home(): void;
  marker: Point | null;
  trainingFlags: { home: Point; fleet: Point | null } | null;
  inspect(shipId: string): void;
  canInspectEnemy: boolean;
  select(ids: readonly string[], additive: boolean): void;
  move(point: Point, targetId?: string): void;
  assignGroup(group: number): void;
  recallGroup(group: number): void;
  cancel(): void;
}

export function bindFieldControls(
  canvas: HTMLCanvasElement, stage: HTMLElement, box: HTMLElement, rig: BattlefieldCamera, session: BattlefieldSession,
  layer: ReturnType<typeof import('./wreckage').createWreckLayer>,
  readActions: () => FieldActions, readRenderedShips: () => readonly ShipProjection[], homeworlds: readonly (Point & { readonly id: string })[],
) {
  const keys = new Set<string>();
  const touches = new Map<number, Point>();
  let touchMoved = false;
  let drag: { id: number; start: Point; last: Point; button: number; tilt: boolean } | undefined;
  const clean = new AbortController();
  const options = { signal: clean.signal };

  const pixel = (event: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const size = () => ({ w: canvas.clientWidth, h: canvas.clientHeight });
  const screenShips = (friendly: boolean | null = true) => {
    const { w, h } = size();
    return readRenderedShips()
      .filter(ship => friendly === null || (ship.owner === session.current.playerId) === friendly)
      .map(ship => ({ id: ship.id, owner: ship.owner, ...rig.screen(ship, w, h, 7) }))
      .filter(point => point.visible);
  };
  const moveAt = (pixel: Point) => {
    const { w, h } = size();
    const target = rig.ground(pixel, w, h);
    if (!target) return;
    const mode = readActions().touchMode;
    if (mode === 'attack' || mode === 'escort') {
      const contacts = new Set(session.current.ships.map(ship => ship.id));
      const found = screenShips(mode === 'escort').filter(ship => contacts.has(ship.id)).map(ship => ({
        id: ship.id, distance: Math.hypot(pixel.x - ship.x, pixel.y - ship.y),
      })).sort((a, b) => a.distance - b.distance)[0];
      const home = mode === 'attack' && homeworlds.find(site => site.id !== session.current.playerId &&
        Math.hypot(target.x - site.x, target.y - site.y) < 180);
      const id = found && found.distance <= 22 ? found.id : home ? `home:${home.id as PlayerId}` : undefined;
      readActions().move(target, id);
    } else readActions().move(target);
  };
  const selectAt = (point: Point, additive: boolean) => {
    const actions = readActions();
    const closest = screenShips(actions.canInspectEnemy && !additive ? null : true).map(ship => ({ ...ship, distance: Math.hypot(point.x - ship.x, point.y - ship.y) }))
      .sort((a, b) => a.distance - b.distance)[0];
    const picked = closest && closest.distance <= 20 ? closest : undefined;
    const hit = !picked && !additive && !actions.wrecks.cinematic && layer.pick(point);
    if (hit) return actions.wrecks.inspect(hit.hull.key);
    const ground = rig.ground(point, size().w, size().h);
    if (!picked && !additive && ground && homeworlds.some(h => h.id === session.current.playerId &&
        Math.hypot(ground.x-h.x, ground.y-h.y) < 165)) actions.home();
    else if (picked && picked.owner !== session.current.playerId) actions.inspect(picked.id);
    else actions.select(picked ? [picked.id] : [], additive);
  };
  function panDelta(dx: number, dy: number) {
    const ratio = rig.distance / Math.max(1, canvas.clientHeight) * 0.8;
    rig.pan(dx * ratio, dy * ratio);
  }

  canvas.addEventListener('contextmenu', event => event.preventDefault(), options);
  // Chromium and Firefox surface trackpad pinch as a modified wheel event.
  // Safari also sends incremental updates through its gesture events.
  let gestureScale: number | null = null;
  const gestureOptions = { ...options, passive: false };
  stage.addEventListener('wheel', event => {
    const pinch = event.ctrlKey || event.metaKey;
    if (event.target !== canvas && !pinch) return; // Keep ordinary HUD panel scrolling.
    event.preventDefault();
    if (gestureScale !== null) return;
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 :
      event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? canvas.clientHeight : 1;
    const delta = Math.max(-150, Math.min(150, event.deltaY * unit));
    if (event.altKey && !pinch) rig.tilt(delta * 0.002);
    else if (delta) rig.zoom(Math.exp(delta * 0.002));
  }, gestureOptions);

  stage.addEventListener('gesturestart', event => {
    event.preventDefault();
    gestureScale = 1;
  }, gestureOptions);
  stage.addEventListener('gesturechange', event => {
    event.preventDefault();
    const scale = (event as Event & { scale?: number }).scale;
    if (gestureScale !== null && scale && Number.isFinite(scale) && scale > 0) {
      rig.zoom(gestureScale / scale);
      gestureScale = scale;
    }
  }, gestureOptions);
  stage.addEventListener('gestureend', event => {
    event.preventDefault();
    gestureScale = null;
  }, gestureOptions);

  canvas.addEventListener('pointerdown', event => {
    const point = pixel(event);
    if (event.pointerType === 'touch') {
      event.preventDefault();
      if (!touches.size) { touchMoved = false; drag = { id: event.pointerId, start: point, last: point, button: 0, tilt: false }; }
      touches.set(event.pointerId, point);
      if (touches.size > 1) touchMoved = true;
      canvas.setPointerCapture(event.pointerId);
      return;
    }
    if (event.button === 2) {
      event.preventDefault();
      moveAt(point);
    } else if (event.button === 0 || event.button === 1) {
      event.preventDefault();
      canvas.focus({ preventScroll: true });
      drag = { id: event.pointerId, start: point, last: point, button: event.button, tilt: event.altKey || event.shiftKey };
      canvas.setPointerCapture(event.pointerId);
    }
  }, options);

  canvas.addEventListener('pointerleave', () => layer.hover(null), options);
  canvas.addEventListener('pointermove', event => {
    layer.hover(event.pointerType === 'mouse' && !drag ? pixel(event) : null);
    const point = pixel(event);
    if (event.pointerType === 'touch' && touches.has(event.pointerId)) {
      const previous = touches.get(event.pointerId)!;
      if (touches.size > 1) {
        const other = [...touches].find(([id]) => id !== event.pointerId)![1];
        const before = Math.hypot(previous.x - other.x, previous.y - other.y);
        const after = Math.hypot(point.x - other.x, point.y - other.y);
        if (before > 4 && after > 4) rig.zoom(before / after);
        panDelta((previous.x - point.x) / 2, (previous.y - point.y) / 2);
      } else if (touchMoved || (drag && Math.hypot(point.x - drag.start.x, point.y - drag.start.y) > 7)) {
        touchMoved = true;
        panDelta(previous.x - point.x, previous.y - point.y);
      }
      touches.set(event.pointerId, point);
      return;
    }

    if (!drag || drag.id !== event.pointerId) return;
    if (drag.button === 1) {
      if (drag.tilt) rig.tilt((point.y - drag.last.y) * 0.007);
      else panDelta(drag.last.x - point.x, drag.last.y - point.y);
    } else if (Math.hypot(point.x - drag.start.x, point.y - drag.start.y) > 6) {
      box.hidden = false;
      box.style.left = `${Math.min(point.x, drag.start.x)}px`;
      box.style.top = `${Math.min(point.y, drag.start.y)}px`;
      box.style.width = `${Math.abs(point.x - drag.start.x)}px`;
      box.style.height = `${Math.abs(point.y - drag.start.y)}px`;
    }
    drag.last = point;
  }, options);

  canvas.addEventListener('pointerup', event => {
    const point = pixel(event);
    const spawn = readActions().placeShip;
    if (
      spawn &&
      event.button === 0 &&
      box.hidden &&
      (event.pointerType !== 'touch' || (!touchMoved && touches.size === 1))
    ) {
      const { w, h } = size();
      const target = rig.ground(point, w, h);
      if (target) spawn(target);
      touches.delete(event.pointerId);
      drag = undefined;
      return;
    }
    if (event.pointerType === 'touch') {
      touches.delete(event.pointerId);
      if (!touchMoved && !touches.size) {
        const mode = readActions().touchMode;
        if (mode !== 'pan' && mode !== 'select') moveAt(point);
        else selectAt(point, mode === 'select');
      }
      if (!touches.size) drag = undefined;
      return;
    }
    if (drag?.id !== event.pointerId) return;
    if (drag.button === 0) {
      if (box.hidden) {
        const mode = readActions().touchMode;
        if (mode !== 'pan' && mode !== 'select') moveAt(point);
        else selectAt(point, event.shiftKey || mode === 'select');
      }
      else {
        const { start } = drag;
        const ids = screenShips().filter(ship =>
          ship.x >= Math.min(start.x, point.x) && ship.x <= Math.max(start.x, point.x) &&
          ship.y >= Math.min(start.y, point.y) && ship.y <= Math.max(start.y, point.y),
        ).map(ship => ship.id);
        readActions().select(ids, event.shiftKey);
      }
    }
    box.hidden = true;
    drag = undefined;
  }, options);

  canvas.addEventListener('pointercancel', event => {
    touches.delete(event.pointerId);
    if (drag?.id === event.pointerId) drag = undefined;
    box.hidden = true;
    touchMoved = true;
  }, options);

  window.addEventListener('keydown', event => {
    if (event.target instanceof HTMLElement && event.target.closest('input,select,textarea,[contenteditable]')) return;
    if (event.metaKey || event.altKey || (event.ctrlKey && !/^(Digit|Numpad)[0-9]$/.test(event.code))) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'].includes(event.code)) {
      keys.add(event.code);
      event.preventDefault();
    } else if (event.code === 'Home' || event.code === 'Escape') {
      event.preventDefault();
      if (event.code === 'Home') rig.returnHome();
      else readActions().cancel();
    } else if (/^(Digit|Numpad)[0-9]$/.test(event.code) && !event.repeat) {
      event.preventDefault();
      const group = Number(event.code.at(-1));
      if (event.ctrlKey) readActions().assignGroup(group);
      else readActions().recallGroup(group);
    }
  }, options);
  window.addEventListener('keyup', event => { keys.delete(event.code); }, options);
  window.addEventListener('blur', () => { keys.clear(); gestureScale = null; }, options);

  return {
    update(dt: number) {
      const speed = rig.distance * 0.59 * dt;
      const amount = (positive: string, negative: string) => Number(keys.has(positive)) - Number(keys.has(negative));
      const right = amount('KeyD', 'KeyA');
      const down = amount('KeyS', 'KeyW');
      if (right || down) rig.pan(right * speed, down * speed);
      if (keys.has('KeyQ') || keys.has('KeyE')) rig.rotate(amount('KeyQ', 'KeyE') * dt * 1.5);
    },
    dispose: () => clean.abort(),
  };
}

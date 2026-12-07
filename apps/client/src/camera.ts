import { PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from 'three';
import type { Point } from '@star-realms/protocol';

export const ZOOM_LEVELS = { strategic: 6900, command: 1650, cinematic: 660 } as const;
export type ZoomLevel = keyof typeof ZOOM_LEVELS;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export class BattlefieldCamera {
  readonly camera = new PerspectiveCamera(45, 1, 10, 24_000);
  private readonly ray = new Raycaster();
  private readonly plane = new Plane(new Vector3(0, 1, 0));
  private readonly scratch = new Vector3();
  private readonly ndc = new Vector2();
  private nextX: number;
  private nextY: number;
  private nextDistance: number = ZOOM_LEVELS.command;
  private nextYaw = 0;
  private nextPitch = 1.07;
  private strategic = false;
  x: number;
  y: number;
  distance: number = ZOOM_LEVELS.command;
  yaw = 0;
  pitch = 1.07;

  constructor(readonly width: number, readonly height: number, readonly home: Point) {
    this.x = this.nextX = home.x + (home.x < width / 2 ? 230 : -230);
    this.y = this.nextY = home.y;
    this.update(0);
  }

  resize(width: number, height: number) {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    if (this.strategic) this.nextDistance = this.strategicDistance;
  }

  private get strategicDistance() {
    const horizontal = this.width / (2 * Math.tan(Math.PI / 8) * this.camera.aspect);
    return Math.min(12_000, Math.max(ZOOM_LEVELS.strategic, horizontal * 1.1));
  }

  focus(point: Point) {
    this.nextX = clamp(point.x, 0, this.width);
    this.nextY = clamp(point.y, 0, this.height);
  }

  returnHome() {
    this.setPreset('command');
    this.focus({ x: this.home.x + (this.home.x < this.width / 2 ? 230 : -230), y: this.home.y });
    this.nextYaw = 0;
  }

  setPreset(level: ZoomLevel) {
    this.strategic = level === 'strategic';
    this.nextDistance = this.strategic ? this.strategicDistance : ZOOM_LEVELS[level];
    this.nextPitch = level === 'strategic' ? 1.39 : level === 'cinematic' ? 0.57 : 1.07;
    if (level === 'strategic') this.focus({ x: this.width / 2, y: this.height / 2 });
  }

  pan(right: number, down: number) {
    const x = right * Math.cos(this.yaw) + down * Math.sin(this.yaw);
    const y = -right * Math.sin(this.yaw) + down * Math.cos(this.yaw);
    this.focus({ x: this.nextX + x, y: this.nextY + y });
  }

  zoom(factor: number) {
    this.strategic = false;
    this.nextDistance = clamp(this.nextDistance * factor, ZOOM_LEVELS.cinematic, Math.max(7500, this.strategicDistance));
  }

  rotate(radians: number) { this.nextYaw += radians; }
  tilt(radians: number) { this.nextPitch = clamp(this.nextPitch + radians, 0.55, 1.46); }

  update(dt: number) {
    const blend = 1 - Math.exp(-dt * 13);
    this.x += (this.nextX - this.x) * blend;
    this.y += (this.nextY - this.y) * blend;
    this.distance += (this.nextDistance - this.distance) * blend;
    this.yaw += (this.nextYaw - this.yaw) * blend;
    this.pitch += (this.nextPitch - this.pitch) * blend;
    const x = this.x - this.width / 2;
    const z = this.y - this.height / 2;
    const horizontal = Math.cos(this.pitch) * this.distance;
    this.camera.position.set(x + Math.sin(this.yaw) * horizontal, Math.sin(this.pitch) * this.distance, z + Math.cos(this.yaw) * horizontal);
    this.camera.lookAt(x, 0, z);
    this.camera.updateMatrixWorld();
  }

  screen(point: Point, width: number, height: number, elevation = 0) {
    this.scratch.set(point.x - this.width / 2, elevation, point.y - this.height / 2).project(this.camera);
    return { x: (this.scratch.x + 1) * width / 2, y: (1 - this.scratch.y) * height / 2, visible: this.scratch.z >= -1 && this.scratch.z <= 1 };
  }

  ground(pixel: Point, width: number, height: number, horizon?: number): Point | null {
    this.ndc.set((pixel.x / width) * 2 - 1, 1 - (pixel.y / height) * 2);
    this.ray.setFromCamera(this.ndc, this.camera);
    const hit = this.ray.ray.intersectPlane(this.plane, this.scratch);
    if (hit && (!horizon || hit.distanceTo(this.camera.position) <= horizon)) {
      return { x: hit.x + this.width / 2, y: hit.z + this.height / 2 };
    }
    if (!horizon) return null;
    const far = this.ray.ray.at(horizon, this.scratch);
    return { x: far.x + this.width / 2, y: far.z + this.height / 2 };
  }
}

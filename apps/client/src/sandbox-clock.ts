export const SANDBOX_SPEEDS = [0.25, 0.5, 1, 2, 5] as const;
export type SandboxSpeed = typeof SANDBOX_SPEEDS[number];

export class SandboxClock {
  paused = true;
  speed: SandboxSpeed = 1;
  private lastTime: number | null = null;
  private elapsed = 0;

  constructor(private readonly tickRate: number) {}

  setPaused(paused: boolean, now: number) {
    this.paused = paused;
    this.lastTime = now;
  }

  setSpeed(speed: SandboxSpeed, now: number) {
    this.speed = speed;
    this.lastTime = now;
  }

  update(now: number, tick: () => void) {
    if (this.paused) return;
    const delta = this.lastTime === null ? 0 : now - this.lastTime;
    this.lastTime = now;
    // Limit catch-up after a suspended tab. Physics always advances by whole fixed ticks.
    this.elapsed += Math.max(0, Math.min(250, delta)) * this.speed;
    const period = 1000 / this.tickRate;
    while (this.elapsed >= period) {
      this.elapsed -= period;
      tick();
    }
  }

  advanceSecond(tick: () => void) {
    if (!this.paused) return;
    for (let index = 0; index < this.tickRate; index += 1) tick();
  }
}

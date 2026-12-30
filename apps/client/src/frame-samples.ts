export class FrameSamples {
  private intervals: number[] = [];
  private cursor = 0;
  private previous: number | undefined;
  private published = 0;
  reset() {
    this.intervals.length = 0;
    this.cursor = this.published = 0;
    this.previous = undefined;
  }
  record(now: number) {
    const last = this.previous;
    this.previous = now;
    if (last === undefined || now <= last) return;
    const ms = now - last;
    this.intervals[this.cursor] = ms;
    this.cursor = (this.cursor + 1) % 300;
    if (now - this.published < 500) return;
    this.published = now;
    const sorted = this.intervals.slice().sort((a, b) => b - a);
    const fps = (values: number[]) => (1000 * values.length) / values.reduce((a, b) => a + b, 0);
    return {
      ms,
      current: 1000 / ms,
      average: fps(sorted),
      low: fps(sorted.slice(0, Math.ceil(sorted.length * 0.01))),
    };
  }
}

export function readScale(value: string | null) {
  const scale = Number(value);
  return Number.isFinite(scale) && scale >= 0.5 && scale <= 3 ? scale : 1;
}

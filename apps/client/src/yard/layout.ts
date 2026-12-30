import { designs } from './models';
export const counts = [1, 10, 25, 50, 100, 200];
export const factions = ['All Ships', ...new Set(designs.map((d) => d.faction))];
export const key = (f: string) => (f === 'All Ships' ? 'all' : f.toLowerCase().replaceAll(' ', '-'));
export function members(group: string) {
  return designs.filter((d) => group === 'all' || key(d.faction) === group || group.split(',').includes(d.id));
}
export function readSelection(q = new URLSearchParams(location.search)) {
  const stress = q.get('stress') ?? '',
    compare = q.get('compare') ?? '';
  const group = factions.some((f) => key(f) === stress) ? stress : '';
  const valid =
    compare.split(',').every((id) => designs.some((d) => d.id === id)) || factions.some((f) => key(f) === compare);
  const mode: 'Inspect' | 'Stress' | 'Compare' = group ? 'Stress' : valid ? 'Compare' : 'Inspect';
  const ship = members(group || 'all').find((d) => d.id === q.get('ship')) ?? designs[0]!;
  const count = Number(q.get('count'));
  return {
    mode,
    group: group || (valid ? compare : key(ship.faction)),
    id: group && ship.id !== q.get('ship') ? 'mixed' : ship.id,
    count: counts.includes(count) ? count : 25,
  };
}
export type Selection = ReturnType<typeof readSelection>;
export type Mode = Selection['mode'];

// Pack bounding spheres in camera space. Reserve a label strip per row.
export function arrange(diameters: number[], w: number, h: number) {
  let best = 0,
    cells: { x: number; y: number; width: number; bottom: number }[] = [];
  const n = diameters.length;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const label = Math.min(40, (h * 0.32) / rows);
    const heights = Array.from(
      { length: rows },
      (_, r) => Math.max(...diameters.slice(r * cols, (r + 1) * cols)) * 1.24,
    );
    const widths = Array.from(
      { length: cols },
      (_, c) => Math.max(...diameters.filter((_, i) => i % cols === c)) * 1.24,
    );
    const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
    const pixels = Math.min((h * 0.84 - rows * label) / sum(heights), (w * 0.94) / sum(widths));
    const minWidth = Math.min(108, (w * 0.94) / cols);
    const size = widths.map((v) => Math.max(minWidth, v * pixels));
    const scale = (pixels * w * 0.94) / Math.max(w * 0.94, sum(size));
    if (scale <= best) continue;
    best = scale;
    const widthsPx = size.map((v) => (v * scale) / pixels);
    cells = diameters.map((_, i) => {
      const row = Math.floor(i / cols),
        col = i % cols;
      const x =
        sum(widthsPx.slice(0, col)) +
        widthsPx[col]! / 2 -
        sum(widthsPx.slice(0, Math.min(cols, n - row * cols))) / 2;
      const y =
        (sum(heights) / 2 - sum(heights.slice(0, row)) - heights[row]! / 2) * scale +
        label * (rows / 2 - row) -
        h * 0.025;
      return { x: x / scale, y: y / scale, width: widthsPx[col]!, bottom: heights[row]! * 0.46 };
    });
  }
  return { cells, vertical: h / best };
}

import type { Pt } from '../sim/types';

/** A building in the simple look: a tidy house box, or a big building that keeps its real outline. */
export interface Home { id: number; small: boolean; ring: Pt[]; x: number; y: number; turn: number; long: number; wide: number; /** Mapped height in metres, when there is one. */ high?: number }
const SMALL = 260, APART = 11.5; // square metres; metres between houses

/** The tightest upright-or-turned box around a shape. */
function boxAround(ring: Pt[]) {
  let best = { size: Infinity, x: 0, y: 0, turn: 0, long: 0, wide: 0 };
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 1.5) continue; const t = Math.atan2(q[1] - p[1], q[0] - p[0]), c = Math.cos(t), s = Math.sin(t); let a = Infinity, b = -Infinity, d = Infinity, e = -Infinity;
    for (const [x, y] of ring) { const u = x * c + y * s, v = y * c - x * s; if (u < a) a = u; if (u > b) b = u; if (v < d) d = v; if (v > e) e = v; }
    const long = b - a, wide = e - d, size = long * wide; if (size >= best.size) continue; const u = (a + b) / 2, v = (d + e) / 2; best = { size, x: u * c - v * s, y: u * s + v * c, turn: long >= wide ? t : t + Math.PI / 2, long: Math.max(long, wide), wide: Math.min(long, wide) };
  }
  return best;
}
/** Fewer, tidier buildings: big ones stay, and rows of small houses are thinned so each one can be seen. Only the picture changes, never what stands in a road's way. */
export function tidy(shapes: Pt[][]): Home[] {
  const out: Home[] = [], small: Home[] = [], bins = new Map<string, Home[]>();
  shapes.forEach((ring, id) => {
    const b = boxAround(ring); if (b.size === Infinity || b.size < 18) return; const home = { id, small: b.size < SMALL && b.long < 32, ring, x: b.x, y: b.y, turn: b.turn, long: b.long, wide: b.wide }; if (home.small) small.push(home); else out.push(home);
  });
  for (const h of small.sort((a, b) => b.long * b.wide - a.long * a.wide)) {
    const i = Math.floor(h.x / 20), j = Math.floor(h.y / 20); let free = true; const room = Math.max(APART, h.long * 0.8);
    for (let x = i - 1; x <= i + 1 && free; x++) for (let y = j - 1; y <= j + 1 && free; y++) free = !(bins.get(`${x},${y}`) ?? []).some((q) => Math.hypot(q.x - h.x, q.y - h.y) < room);
    if (!free) continue; const k = `${i},${j}`; (bins.get(k) ?? bins.set(k, []).get(k)!).push(h);
    const l = Math.max(7.5, Math.min(h.long * 0.92, 24)), w = Math.max(6, Math.min(h.wide * 0.92, 13)), c = Math.cos(h.turn), s = Math.sin(h.turn); h.long = l; h.wide = w;
    h.ring = [[-l, -w], [l, -w], [l, w], [-l, w]].map(([u, v]): Pt => [h.x + (u * c - v * s) / 2, h.y + (u * s + v * c) / 2]); out.push(h);
  }
  return out;
}

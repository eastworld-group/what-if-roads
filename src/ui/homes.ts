import type { Pt } from '../sim/types';

/** A building in the simple look: a tidy house box, or a big building that keeps its real outline. */
export interface Home { id: number; small: boolean; ring: Pt[]; x: number; y: number; turn: number; long: number; wide: number; /** Mapped height in metres, when there is one. */ high?: number }
const SMALL = 260; // square metres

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
/** Every building at its real place and size: big ones keep their outline, small ones become the box that fits them best. */
export function tidy(shapes: Pt[][]): Home[] {
  return shapes.flatMap((ring, id) => { const b = boxAround(ring); if (b.size === Infinity || b.size < 12) return []; return [{ id, small: b.size < SMALL && b.long < 32, ring, x: b.x, y: b.y, turn: b.turn, long: b.long * 0.97, wide: b.wide * 0.97 }]; });
}

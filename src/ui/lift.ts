import type { Kind, Pt } from '../sim/types';
import { Heap, type Piece } from '../sim/network';
import { lineLength, project } from '../sim/geo';

const TOP: Partial<Record<Kind, number>> = { bridge: 8, skyway: 13, ramp: 6, path: 7 };
export const raised = (k: Kind) => k in TOP;
const ease = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
/** Height of a new road at each distance along it: up a slope, level, and down again. `ends` are the heights of what it joins. */
export function heightOf(kind: Kind, total: number, ends: [number, number]) {
  const top = Math.max(TOP[kind] ?? 0, ...(kind === 'ramp' ? [] : ends)), [a, b] = ends.map((h) => Math.max(0.3, h)), reach = Math.max(1, Math.min(total * 0.42, top * 13));
  if (kind === 'ramp' && Math.abs(a - b) > 1) return (s: number) => a + (b - a) * ease(s / total);
  // A walking bridge climbs evenly, so its ready-made pieces fit end to end.
  if (kind === 'path') { const even = (h: number, far: number) => { const from = h > 1 ? h : 0; return from + (top - from) * Math.min(1, Math.max(0, far / reach)); }; return (s: number) => Math.min(even(ends[0], s), even(ends[1], total - s)); }
  return (s: number) => Math.min(a + (top - a) * ease(s / reach), b + (top - b) * ease((total - s) / reach));
}

/** One existing bridge, flyover or footbridge: its height in metres at any distance along the piece. */
export interface Lift { piece: Piece; total: number; up: (s: number) => number; /** More than two bridge parts meet at this end, so its side walls stay open. */ open: [boolean, boolean] }
/** The map says which roads are bridges and which pass over which, not how high they are. This works out believable heights:
 *  a bridge starts at street level wherever it meets a street, climbs, and parts that join each other meet at the same height. */
export function lifts(pieces: Piece[]): Map<string, Lift> {
  const up = pieces.filter((p) => p.bridge && !p.tunnel && !p.isNew && p.line.length > 1), at = new Map<number, Piece[]>(), ground = new Set<number>(), len = new Map(up.map((p) => [p, lineLength(p.line)]));
  for (const p of up) for (const n of [p.a, p.b]) (at.get(n) ?? at.set(n, []).get(n)!).push(p);
  for (const p of pieces) if (!p.bridge && !p.isNew) { if (at.has(p.a)) ground.add(p.a); if (at.has(p.b)) ground.add(p.b); }
  for (const [n, l] of at) if (l.length === 1) ground.add(n); // a loose end, or the edge of the map
  const spread = (start: Iterable<number>) => {
    const d = new Map<number, number>(), h = new Heap(); for (const n of start) { d.set(n, 0); h.push(0, n); }
    while (h.size) { const [k, n] = h.pop(); if (k > d.get(n)!) continue; for (const p of at.get(n)!) { const o = p.a === n ? p.b : p.a, v = k + len.get(p)!; if (v < (d.get(o) ?? Infinity)) { d.set(o, v); h.push(v, o); } } }
    return d;
  };
  const far = spread(ground), own = (p: Piece) => (p.mask === 0 ? 6 : 6.5 * Math.max(1, Math.min(3, p.layer || 1)));
  // Bridge parts that touch form one structure. A short one cannot climb far, so it stays low.
  const reach = new Map<number, number>(), seen = new Set<number>();
  for (const s of at.keys()) {
    if (seen.has(s)) continue; const group = [s]; seen.add(s); let most = 0;
    for (let i = 0; i < group.length; i++) for (const p of at.get(group[i])!) { most = Math.max(most, ((far.get(p.a) ?? 1e3) + (far.get(p.b) ?? 1e3) + len.get(p)!) / 2); for (const o of [p.a, p.b]) if (!seen.has(o)) { seen.add(o); group.push(o); } }
    for (const n of group) reach.set(n, most);
  }
  const top = new Map<number, number>(); for (const [n, l] of at) top.set(n, l.reduce((s, p) => s + own(p), 0) / l.length);
  const out = new Map<string, Lift>();
  for (const p of up) {
    // Everything below is the same for both parts that meet at a point, so they always meet at the same height.
    const total = len.get(p)!, room = reach.get(p.a)!, climb = Math.max(6, Math.min(room * 0.8, 80)), cap = Math.min(2 + room * 0.14, climb * 0.28), da = far.get(p.a) ?? 1e4, db = far.get(p.b) ?? 1e4;
    const mid = Math.min(own(p), cap), ta = Math.min(top.get(p.a)!, cap), tb = Math.min(top.get(p.b)!, cap);
    const height = (s: number) => { const t = total ? s / total : 0, level = t < 0.5 ? ta + (mid - ta) * ease(t * 2) : tb + (mid - tb) * ease(2 - t * 2); return Math.max(0.35, level * ease(Math.min(da + s, db + total - s) / climb)); };
    out.set(p.key, { piece: p, total, up: height, open: [at.get(p.a)!.length > 2, at.get(p.b)!.length > 2] });
  }
  return out;
}
/** Height of an existing road at a place, or 0 when it is on the ground. */
export const liftAt = (l: Lift | undefined, p: Pt) => (l ? l.up(project(l.piece.line, p).along) : 0);

import type { Network, Piece } from './sim/network';
import { angleDiff, bearing, cutLine, lineLength, project } from './sim/geo';
import type { Pt } from './sim/types';

/** Direction of travel when arriving at, or leaving from, one end of a road. */
const into = (p: Piece, n: number) => (p.b === n ? bearing(p.line[p.line.length - 2], p.line[p.line.length - 1]) : bearing(p.line[1], p.line[0]));
const out = (p: Piece, n: number) => into(p, n) + Math.PI;
const arrives = (p: Piece, n: number) => (p.b === n ? p.dir >= 0 : p.dir <= 0), leaves = (p: Piece, n: number) => (p.a === n ? p.dir >= 0 : p.dir <= 0);
const usable = (p: Piece) => p.mask > 0 && !p.closed && !p.uturn && p.line.length > 1;
/** Which roads touch each junction. */
export function corners(net: Network) { const at = new Map<number, Piece[]>(); for (const p of net.pieces) if (usable(p)) for (const n of [p.a, p.b]) (at.get(n) ?? at.set(n, []).get(n)!).push(p); return at; }

/** Every left or right turn off the given roads, or only those into roads `ok` accepts. Philippine traffic keeps right. */
export function turnsOff(net: Network, from: Piece[], side: 'left' | 'right', ok: (p: Piece) => boolean = () => true): [string, string][] {
  const at = corners(net), list = new Map<string, [string, string]>(), mine = new Set(from);
  const turned = (d: number) => (side === 'right' ? d < -0.6 && d > -2.7 : d > 0.6 && d < 2.7);
  for (const p of from) if (usable(p)) for (const n of [p.a, p.b]) {
    if (!arrives(p, n)) continue;
    for (const q of at.get(n) ?? []) {
      if (q === p || mine.has(q) || !leaves(q, n)) continue; const add = () => list.set(`${p.key} ${q.key}`, [p.key, q.key]);
      if (ok(q)) { if (turned(angleDiff(into(p, n), out(q, n)))) add(); continue; }
      // Many big junctions turn by a short unnamed slip road, so look at the road it leads to.
      if (q.name || lineLength(q.line) > 200) continue; const o = q.a === n ? q.b : q.a; if ((at.get(o) ?? []).some((r) => r !== q && ok(r) && leaves(r, o) && turned(angleDiff(into(p, n), out(r, o))))) add();
    }
  }
  return [...list.values()];
}

/** Where a U-turn from this place on a road would come out: the other side of the same divided road, or the same spot on a two-way road. Null when there is nothing to turn into. */
export function across(net: Network, p: Piece, at: Pt): Pt | null {
  if (!usable(p)) return null; const here = project(p.line, at); if (!p.dir) return here.at;
  const way = (q: Piece, to: Pt) => { const k = project(q.line, to).along, len = lineLength(q.line); return bearing(cutLine(q.line, Math.max(0, k - 5))[2], cutLine(q.line, Math.min(len, k + 5))[2]) + (q.dir < 0 ? Math.PI : 0); }, mine = way(p, here.at);
  let best: Pt | null = null, far = 60; for (const q of net.pieces) if (q !== p && usable(q) && q.dir && q.name === p.name) { const r = project(q.line, here.at); if (r.away < far && Math.abs(angleDiff(mine, way(q, here.at))) > 2.4) { far = r.away; best = r.at; } }
  return best;
}

/** Openings mapped in the middle of divided roads where drivers turn back: a short one-way link from one side to the other side of the same road. */
export function openings(net: Network): { piece: Piece; road: string }[] {
  const at = corners(net), found: { piece: Piece; road: string }[] = [];
  for (const p of net.pieces) {
    if (!usable(p) || p.isNew || p.bridge || p.tunnel || p.name || !p.dir || lineLength(p.line) > 450) continue; const [s, e0] = p.dir > 0 ? [p.a, p.b] : [p.b, p.a]; let road = '', e = e0;
    // The slot may end in a short slip road that joins the other side.
    const slip = (at.get(e0) ?? []).filter((q) => q !== p && leaves(q, e0)); if (slip.length === 1 && !slip[0].name && slip[0].dir && lineLength(slip[0].line) < 200) e = slip[0].dir > 0 ? slip[0].b : slip[0].a;
    const from = [s, ...(at.get(s) ?? []).filter((q) => q !== p && !q.name && q.dir && arrives(q, s) && lineLength(q.line) < 60).map((q) => (q.dir > 0 ? q.a : q.b))];
    for (const s of from) for (const a of at.get(s) ?? []) if (!road && a !== p && a.name && arrives(a, s)) for (const b of at.get(e) ?? []) if (b !== p && b.name === a.name && b.dir && leaves(b, e) && Math.abs(angleDiff(into(a, s), out(b, e))) > 2.5) { road = a.name; break; }
    if (road) found.push({ piece: p, road });
  }
  return found;
}

/** When a new road starts and ends on the same side of divided roads and runs along with them, as an underpass for one side does: 1 if it was drawn with the traffic, -1 if against it. Otherwise 0. */
export function sameSide(net: Network, pts: { p: Pt; on?: string }[]): 1 | -1 | 0 {
  const at = pts.map((d) => net.proj.to(d.p)), end = at.length - 1; if (end < 1) return 0;
  const flow = (i: number) => {
    let best: { p: Piece; along: number; away: number } | null = null; for (const p of net.pieces) if (p.key === pts[i].on) { const r = project(p.line, at[i]); if (!best || r.away < best.away) best = { p, along: r.along, away: r.away }; } if (!best?.p.dir) return null;
    const { p, along } = best, len = lineLength(p.line), a = cutLine(p.line, Math.max(0, along - 8))[2], b = cutLine(p.line, Math.min(len, along + 8))[2]; return { name: p.name, way: bearing(a, b) + (p.dir < 0 ? Math.PI : 0) };
  };
  const a = flow(0), b = flow(end); if (!a || !b) return 0; const first = bearing(at[0], at[1]), last = bearing(at[end - 1], at[end]), near = (x: number, y: number, by: number) => Math.abs(angleDiff(x, y)) < by;
  if (!near(a.way, b.way, a.name && a.name === b.name ? 1.6 : 0.8)) return 0; if (near(first, a.way, 0.7) && near(last, b.way, 0.7)) return 1; if (near(first + Math.PI, a.way, 0.7) && near(last + Math.PI, b.way, 0.7)) return -1; return 0;
}

import type { Network, Piece } from './sim/network';
import { angleDiff, bearing, lineLength } from './sim/geo';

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

/** Openings mapped in the middle of divided roads where drivers turn back: a short one-way link from one side to the other side of the same road. */
export function openings(net: Network): { piece: Piece; road: string }[] {
  const at = corners(net), found: { piece: Piece; road: string }[] = [];
  for (const p of net.pieces) {
    if (!usable(p) || p.isNew || p.bridge || p.tunnel || p.name || !p.dir || lineLength(p.line) > 90) continue; const [s, e] = p.dir > 0 ? [p.a, p.b] : [p.b, p.a]; let road = '';
    for (const a of at.get(s) ?? []) if (!road && a !== p && a.name && a.dir && arrives(a, s)) for (const b of at.get(e) ?? []) if (b !== p && b.name === a.name && b.dir && leaves(b, e) && Math.abs(angleDiff(into(a, s), out(b, e))) > 2.5) { road = a.name; break; }
    if (road) found.push({ piece: p, road });
  }
  return found;
}

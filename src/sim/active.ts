import type { Trip } from './types';
import { BIKE_KPH, WALK_KPH } from './assumptions';
import { Heap, type Network } from './network';
import { dist, lineLength } from './geo';

/** Metres on foot or by bike from one place to others, on every road and path that people may walk on. */
export class WalkMap {
  private adj = new Map<number, [number, number][]>();
  constructor(net: Network) {
    const put = (a: number, b: number, d: number) => { const l = this.adj.get(a); if (l) l.push([b, d]); else this.adj.set(a, [[b, d]]); };
    for (const p of net.pieces) if (p.walk && !p.closed) { const d = lineLength(p.line); put(p.a, p.b, d); put(p.b, p.a, d); }
  }
  from(s: number, limit: number): Map<number, number> {
    const best = new Map([[s, 0]]), h = new Heap(); h.push(0, s);
    while (h.size) {
      const [d, i] = h.pop(); if (d > best.get(i)!) continue;
      for (const [j, w] of this.adj.get(i) ?? []) if (d + w <= limit && d + w < (best.get(j) ?? Infinity)) { best.set(j, d + w); h.push(d + w, j); }
    }
    return best;
  }
}
const seconds = (m: number, bike: boolean) => m / ((bike ? BIKE_KPH : WALK_KPH) / 3.6);
/** Chance of walking or cycling instead of riding, given both times. */
export const chance = (active: number, ride: number) => (active === Infinity ? 0 : 1 / (1 + Math.exp((active - ride) / 420 + 1.4)));

/** Which short trips would leave their vehicle because the new link makes walking or cycling quicker. */
export function modeShift(before: Network, after: Network, trips: Trip[], ride: Float64Array): Map<number, number> {
  const a = new WalkMap(before), b = new WalkMap(after), out = new Map<number, number>(), groups = new Map<number, number[]>();
  trips.forEach((t, i) => {
    if (t.through || ![0, 4, 5].includes(t.vehicle) || Number.isNaN(ride[i]) || dist(before.xy[t.from], before.xy[t.to]) > 4000) return;
    const g = groups.get(t.from); if (g) g.push(i); else groups.set(t.from, [i]);
  });
  for (const [s, ids] of groups) {
    const old = a.from(s, 6000), now = b.from(s, 6000);
    for (const i of ids) {
      const t = trips[i], bike = (t.u * 997) % 1 < 0.3, m0 = old.get(t.to) ?? Infinity, m1 = now.get(t.to) ?? Infinity;
      if (m1 >= m0 - 1) continue;
      const p0 = chance(seconds(m0, bike), ride[i]), p1 = chance(seconds(m1, bike), ride[i]);
      if (t.u < (p1 - p0) / (1 - p0)) out.set(i, seconds(m1, bike));
    }
  }
  return out;
}
/** Walking minutes between the two ends of each new link, before and after. */
export function linkEnds(before: Network, after: Network): { before: number | null; after: number }[] {
  const byKey = new Map<string, number[]>();
  for (const p of after.pieces) if (p.isNew && p.walk && !p.closed) (byKey.get(p.key) ?? byKey.set(p.key, []).get(p.key)!).push(p.a, p.b);
  const a = new WalkMap(before), b = new WalkMap(after), out: { before: number | null; after: number }[] = [];
  const known = new Set(before.pieces.flatMap((p) => (p.walk ? [p.a, p.b] : [])));
  // A new end is usually a fresh point in the middle of a road, so use the closest old junction for "before".
  const old = (n: number) => { if (known.has(n)) return n; let m = -1, d = Infinity; for (const k of known) { const q = dist(before.xy[k], after.xy[n]); if (q < d) { d = q; m = k; } } return m; };
  for (const ns of byKey.values()) {
    const s = ns[0], e = ns[ns.length - 1], d0 = a.from(old(s), 15000).get(old(e)), d1 = b.from(s, 15000).get(e);
    if (d1 !== undefined) out.push({ before: d0 === undefined ? null : seconds(d0, false) / 60, after: seconds(d1, false) / 60 });
  }
  return out;
}

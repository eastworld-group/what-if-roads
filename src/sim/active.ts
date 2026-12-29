import type { Pt, Trip } from './types';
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
  // A walk can only get shorter by crossing something new, so it is enough to know how far everything is from the new links.
  const fresh = after.pieces.filter((p) => p.isNew && p.walk && !p.closed).map((p) => ({ d: lineLength(p.line), a: b.from(p.a, 6000), b: b.from(p.b, 6000) })), over = (s: number, t: number) => fresh.reduce((m, q) => Math.min(m, (q.a.get(s) ?? Infinity) + q.d + (q.b.get(t) ?? Infinity), (q.b.get(s) ?? Infinity) + q.d + (q.a.get(t) ?? Infinity)), Infinity);
  const isBike = (t: Trip) => (t.u * 997) % 1 < 0.3;
  trips.forEach((t, i) => {
    if (t.through || ![0, 4, 5].includes(t.vehicle) || Number.isNaN(ride[i]) || dist(before.xy[t.from], before.xy[t.to]) > 4000) return;
    const m = over(t.from, t.to); if (m > 6000 || t.u >= chance(seconds(m, isBike(t)), ride[i])) return; // even with the new link, this person would ride
    const g = groups.get(t.from); if (g) g.push(i); else groups.set(t.from, [i]);
  });
  for (const [s, ids] of groups) {
    const old = a.from(s, 6000);
    for (const i of ids) {
      const t = trips[i], bike = isBike(t), m0 = old.get(t.to) ?? Infinity, m1 = over(s, t.to);
      if (m1 >= m0 - 1) continue;
      const p0 = chance(seconds(m0, bike), ride[i]), p1 = chance(seconds(m1, bike), ride[i]);
      if (t.u < (p1 - p0) / (1 - p0)) out.set(i, seconds(m1, bike));
    }
  }
  return out;
}
/** One new walking or cycling link: minutes between its ends, and how many people live near the end that gains most. */
export interface WalkLink { before: number | null; after: number; road?: string; near?: { walk: [number, number]; bike: [number, number] } }
export const NEAR_WALK = 15, NEAR_BIKE = 10; // minutes
type Zones = [number, number, number, number][];
/** People who live within reach of a place on foot or by bike. Each square's people are spread over the streets inside it, so it is rough close up. */
export class People {
  private at: { n: number; w: number }[] = [];
  constructor(net: Network, zones: Zones) {
    const G = 280, cell = new Map<string, number[]>(), walk = new Set(net.pieces.flatMap((p) => (p.walk && !p.closed ? [p.a, p.b] : []))), key = (p: Pt) => `${Math.floor(p[0] / G)},${Math.floor(p[1] / G)}`;
    for (const n of walk) { const k = key(net.xy[n]); (cell.get(k) ?? cell.set(k, []).get(k)!).push(n); }
    for (const [lon, lat, people] of zones) { if (!people) continue; const p = net.proj.to([lon, lat]), near: number[] = []; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (const n of cell.get(key([p[0] + x * G, p[1] + y * G])) ?? []) if (Math.abs(net.xy[n][0] - p[0]) < G / 2 && Math.abs(net.xy[n][1] - p[1]) < G / 2) near.push(n); for (const n of near) this.at.push({ n, w: people / near.length }); }
  }
  within(walk: WalkMap, from: number, metres: number) { const near = walk.from(from, metres); return this.at.reduce((s, q) => s + (near.has(q.n) ? q.w : 0), 0); }
}
const metres = (minutes: number, bike: boolean) => (minutes / 60) * (bike ? BIKE_KPH : WALK_KPH) * 1000;
/** Walking minutes between the two ends of each new link, before and after, and who lives near. */
export function linkEnds(before: Network, after: Network, zones: Zones = []): WalkLink[] {
  const byKey = new Map<string, number[]>();
  for (const p of after.pieces) if (p.isNew && p.walk && !p.closed) (byKey.get(p.key) ?? byKey.set(p.key, []).get(p.key)!).push(p.a, p.b);
  const a = new WalkMap(before), b = new WalkMap(after), out: WalkLink[] = [], p0 = new People(before, zones), p1 = new People(after, zones);
  const known = new Set(before.pieces.flatMap((p) => (p.walk ? [p.a, p.b] : [])));
  // A new end is usually a fresh point in the middle of a road, so use the closest old junction for "before".
  const old = (n: number) => { if (known.has(n)) return n; let m = -1, d = Infinity; for (const k of known) { const q = dist(before.xy[k], after.xy[n]); if (q < d) { d = q; m = k; } } return m; };
  for (const ns of byKey.values()) {
    const use = new Map<number, number>(); for (const n of ns) use.set(n, (use.get(n) ?? 0) + 1); const tips = [...use].filter(([, k]) => k === 1).map(([n]) => n), [s, e] = tips.length === 2 ? tips : [ns[0], ns[ns.length - 1]];
    const d0 = a.from(old(s), 15000).get(old(e)), d1 = b.from(s, 15000).get(e); if (d1 === undefined) continue;
    const link: WalkLink = { before: d0 === undefined ? null : seconds(d0, false) / 60, after: seconds(d1, false) / 60 };
    if (zones.length) {
      const ends = [s, e].map((n) => ({ n, walk: [p0.within(a, old(n), metres(NEAR_WALK, false)), p1.within(b, n, metres(NEAR_WALK, false))] as [number, number], bike: [p0.within(a, old(n), metres(NEAR_BIKE, true)), p1.within(b, n, metres(NEAR_BIKE, true))] as [number, number] })).sort((x, y) => y.walk[1] - y.walk[0] - (x.walk[1] - x.walk[0]))[0];
      link.near = { walk: ends.walk, bike: ends.bike }; link.road = after.pieces.find((p) => p.name && (p.a === ends.n || p.b === ends.n))?.name ?? undefined;
    }
    out.push(link);
  }
  return out;
}

import { Heap, type Network } from './sim/network';
import { classInfo } from './sim/assumptions';
import { cutLine, dist, lineLength, project, simplify, smooth } from './sim/geo';
import type { Kind, Pt } from './sim/types';
import { RAMP } from './ui/dive';

/** One stretch between two clicks. `hits` are the buildings (by number) that would have to go. */
export interface Leg { pts: Pt[]; length: number; hits: number[]; wet: boolean }
export type Box = [number, number, number, number]; // metres: left, bottom, right, top
const CELL = 8, HOUSE = 1, WATER = 2, STREET = 4, MAIN = 8, TIGHT = 16, MOST = 160_000;
export const halfWidth = (kind: Kind, lanes: number) => (kind === 'path' ? 3 : (lanes * 3.4) / 2 + 1);
export const boxOf = (l: Pt[], by = 0): Box => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of l) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a - by, b - by, c + by, d + by]; };
const inside = (p: Pt, r: Pt[]) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > p[1] !== r[j][1] > p[1] && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

/** What already stands on the ground, as a grid of small squares. It lets a new road find its way like in a city-building game. */
export class Land {
  readonly shapes: Pt[][] = []; private boxes: Box[] = []; private bins = new Map<number, number[]>(); private gone = new Set<number>();
  private W: number; private H: number; private x0: number; private y0: number; private bits: Uint8Array;
  constructor(area: Box, net: Network, water: Pt[][]) {
    [this.x0, this.y0] = area; this.W = Math.ceil((area[2] - area[0]) / CELL); this.H = Math.ceil((area[3] - area[1]) / CELL); this.bits = new Uint8Array(this.W * this.H);
    for (const w of water) this.flood(w);
    for (const p of net.pieces) { if (!p.mask || p.tunnel) continue; const bit = classInfo(p.cls).rank >= 4 ? MAIN : STREET; for (let i = 1; i < p.line.length; i++) { const [a, b] = [p.line[i - 1], p.line[i]], n = Math.ceil(dist(a, b) / 5) || 1; for (let k = 0; k <= n; k++) this.set([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], bit); } }
  }
  private at(p: Pt) { const i = Math.floor((p[0] - this.x0) / CELL), j = Math.floor((p[1] - this.y0) / CELL); return i < 0 || j < 0 || i >= this.W || j >= this.H ? -1 : j * this.W + i; }
  private set(p: Pt, bit: number) { const k = this.at(p); if (k >= 0) this.bits[k] |= bit; }
  /** Fills a water shape row by row. */
  private flood(ring: Pt[]) {
    const [, b, , d] = boxOf(ring);
    for (let j = Math.max(0, Math.floor((b - this.y0) / CELL)); j <= Math.min(this.H - 1, Math.floor((d - this.y0) / CELL)); j++) {
      const y = this.y0 + (j + 0.5) * CELL, xs: number[] = []; for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) if (ring[i][1] > y !== ring[k][1] > y) xs.push(((ring[k][0] - ring[i][0]) * (y - ring[i][1])) / (ring[k][1] - ring[i][1]) + ring[i][0]);
      xs.sort((p, q) => p - q); for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.ceil((xs[i] - this.x0) / CELL - 0.5)); x <= Math.min(this.W - 1, Math.floor((xs[i + 1] - this.x0) / CELL - 0.5)); x++) this.bits[j * this.W + x] |= WATER;
    }
  }
  add(list: Pt[][]) {
    for (const s of list) { const n = this.shapes.push(s) - 1, b = boxOf(s); this.boxes.push(b); for (let x = Math.floor(b[0] / 200); x <= Math.floor(b[2] / 200); x++) for (let y = Math.floor(b[1] / 200); y <= Math.floor(b[3] / 200); y++) { const k = x * 100003 + y, bin = this.bins.get(k); if (bin) bin.push(n); else this.bins.set(k, [n]); } this.mark(n); }
  }
  private mark(n: number) {
    const s = this.shapes[n], ring = [...s, s[0]], [a, b, c, d] = this.boxes[n];
    for (let j = Math.max(0, Math.floor((b - 10 - this.y0) / CELL)); j <= Math.min(this.H - 1, Math.floor((d + 10 - this.y0) / CELL)); j++) for (let i = Math.max(0, Math.floor((a - 10 - this.x0) / CELL)); i <= Math.min(this.W - 1, Math.floor((c + 10 - this.x0) / CELL)); i++) {
      const k = j * this.W + i, p: Pt = [this.x0 + (i + 0.5) * CELL, this.y0 + (j + 0.5) * CELL]; if ((this.bits[k] & (HOUSE | TIGHT)) === (HOUSE | TIGHT)) continue;
      const far = p[0] > a && p[0] < c && p[1] > b && p[1] < d && inside(p, s) ? 0 : project(ring, p).away; if (far < 5) this.bits[k] |= HOUSE | TIGHT; else if (far < 9) this.bits[k] |= TIGHT;
    }
  }
  /** Which buildings have been cleared. Their ground becomes free to build on. */
  setGone(ids: Iterable<number>) {
    const next = new Set(ids), diff = [...next].filter((n) => !this.gone.has(n)).concat([...this.gone].filter((n) => !next.has(n))); if (!diff.length) return; this.gone = next; const again = new Set<number>(), keep = ~(HOUSE | TIGHT);
    // Only the ground around buildings that changed is worked out again.
    for (const n of diff) {
      const [a, b, c, d] = this.boxes[n]; for (const m of this.near([a - 30, b - 30, c + 30, d + 30])) if (!next.has(m)) again.add(m);
      for (let j = Math.max(0, Math.floor((b - 10 - this.y0) / CELL)); j <= Math.min(this.H - 1, Math.floor((d + 10 - this.y0) / CELL)); j++) for (let i = Math.max(0, Math.floor((a - 10 - this.x0) / CELL)); i <= Math.min(this.W - 1, Math.floor((c + 10 - this.x0) / CELL)); i++) this.bits[j * this.W + i] &= keep;
    }
    again.forEach((n) => this.mark(n));
  }
  private near(b: Box): number[] { const out = new Set<number>(); for (let x = Math.floor(b[0] / 200); x <= Math.floor(b[2] / 200); x++) for (let y = Math.floor(b[1] / 200); y <= Math.floor(b[3] / 200); y++) for (const n of this.bins.get(x * 100003 + y) ?? []) { const q = this.boxes[n]; if (q[2] > b[0] && q[0] < b[2] && q[3] > b[1] && q[1] < b[3]) out.add(n); } return [...out]; }
  /** Buildings whose middle lies in a box. */
  within(b: Box): number[] { return this.near(b).filter((n) => { const q = this.boxes[n], x = (q[0] + q[2]) / 2, y = (q[1] + q[3]) / 2; return x > b[0] && x < b[2] && y > b[1] && y < b[3]; }); }
  /** Standing buildings touched by a road along `pts`. */
  hits(kind: Kind, pts: Pt[], lanes: number, all = false): number[] {
    // A tunnel is out of the way except where its two ramps lie open.
    if (kind === 'tunnel') { const l = smooth(pts), total = lineLength(l), ramp = Math.min(RAMP, total * 0.4); if (total < 1) return []; return [...new Set([cutLine(l, ramp)[0], cutLine(l, total - ramp)[1]].flatMap((q) => this.hits('ramp', q, lanes, all)))]; }
    const full = halfWidth(kind, lanes), l = smooth(pts), out = new Set<number>();
    // A viaduct above a main road stands on the road's own strip, so houses beside that road can stay.
    const above = (p: Pt) => { const k = this.at(p); return (kind === 'bridge' || kind === 'skyway') && k >= 0 && (this.bits[k] & MAIN) > 0; };
    for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], half = above([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) ? Math.min(full, 4.5) : full, seg = [a, b], n = Math.max(1, Math.ceil(dist(a, b) / 4));
      for (const k of this.near(boxOf(seg, half))) { if (out.has(k) || (!all && this.gone.has(k))) continue; const s = this.shapes[k], q = this.boxes[k]; let hit = s.some((p) => project(seg, p).away < half); for (let t = 0; !hit && t <= n; t++) { const p: Pt = [a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n]; hit = p[0] > q[0] && p[0] < q[2] && p[1] > q[1] && p[1] < q[3] && inside(p, s); if (!hit && t % 2 === 0) hit = p[0] > q[0] - half && p[0] < q[2] + half && p[1] > q[1] - half && p[1] < q[3] + half && project([...s, s[0]], p).away < half; } if (hit) out.add(k); } }
    return [...out];
  }
  private leg(kind: Kind, pts: Pt[], lanes: number): Leg {
    const l = smooth(pts); let wet = false; if (kind === 'road') for (let i = 1; i < l.length && !wet; i++) for (let t = 0, n = Math.ceil(dist(l[i - 1], l[i]) / 5); t <= n; t++) { const k = this.at([l[i - 1][0] + ((l[i][0] - l[i - 1][0]) * t) / (n || 1), l[i - 1][1] + ((l[i][1] - l[i - 1][1]) * t) / (n || 1)]); if (k >= 0 && this.bits[k] & WATER && !(this.bits[k] & (MAIN | STREET))) { wet = true; break; } }
    return { pts, length: lineLength(l), hits: this.hits(kind, pts, lanes), wet };
  }
  /** A believable way from a to b. It keeps clear of buildings; only when there is no clear way does it go through the fewest. */
  route(kind: Kind, a: Pt, b: Pt, lanes: number, straight = false): Leg {
    const direct = this.leg(kind, [a, b], lanes); if (straight || kind === 'tunnel' || dist(a, b) < 24) return direct;
    const clear = this.search(kind, a, b, lanes, false); if (clear) { const l = this.shape(kind, clear, lanes); if (!l.hits.length || l.hits.length <= direct.hits.length) return l; }
    const soft = this.search(kind, a, b, lanes, true); if (!soft) return direct; const l = this.shape(kind, soft, lanes); return direct.hits.length < l.hits.length ? direct : l;
  }
  /** Turns a stepped path into few points and easy bends, keeping the smoothest version that hits nothing more. */
  private shape(kind: Kind, r: { pts: Pt[]; raw: Pt[]; step: number }, lanes: number): Leg {
    let best: Leg | null = null; const n = r.pts.length;
    for (const [path, t] of [[r.pts, 1.6], [r.pts, 1], [r.pts, 0.6], [r.pts, 0.3], [r.raw, 0.6], [r.raw, 0.2]] as [Pt[], number][]) { const l = this.leg(kind, simplify(path, r.step * t).filter((p, i, all) => i === 0 || i === all.length - 1 || (dist(p, r.pts[0]) > 20 && dist(p, r.pts[n - 1]) > 20)), lanes); if (!best || l.hits.length < best.hits.length) best = l; if (!best.hits.length) break; }
    return best!;
  }
  private search(kind: Kind, a: Pt, b: Pt, lanes: number, through: boolean): { pts: Pt[]; raw: Pt[]; step: number } | null {
    const gap = dist(a, b), pad = Math.max(160, gap * 0.35), B = boxOf([a, b], pad), lo = (v: number, o: number) => Math.max(0, Math.floor((v - o) / CELL));
    const i0 = lo(B[0], this.x0), j0 = lo(B[1], this.y0), i1 = Math.min(this.W - 1, lo(B[2], this.x0)), j1 = Math.min(this.H - 1, lo(B[3], this.y0)), k = Math.max(1, Math.ceil(Math.sqrt(((i1 - i0) * (j1 - j0)) / MOST))), step = CELL * k, w = Math.floor((i1 - i0) / k), h = Math.floor((j1 - j0) / k); if (w < 2 || h < 2) return null;
    const ground = kind === 'road', high = kind === 'bridge' || kind === 'skyway', solid = lanes > 2 && kind !== 'path' ? TIGHT : HOUSE, price = new Float32Array(w * h), mid = (n: number): Pt => [this.x0 + (i0 + ((n % w) + 0.5) * k) * CELL, this.y0 + (j0 + (Math.floor(n / w) + 0.5) * k) * CELL];
    const cell = (p: Pt) => Math.min(h - 1, Math.max(0, Math.floor(((p[1] - this.y0) / CELL - j0) / k))) * w + Math.min(w - 1, Math.max(0, Math.floor(((p[0] - this.x0) / CELL - i0) / k)));
    const cost = (x: number, y: number) => {
      let bit = 0, full = 0; for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) { const q = this.bits[(j0 + y * k + v) * this.W + i0 + x * k + u]; bit |= q; if (q & (solid === TIGHT && high && q & MAIN ? HOUSE : solid)) full++; }
      // Close to either end the new road has to squeeze up to the road it joins.
      if (full) { const c = mid(y * w + x); if (dist(c, a) < 22 || dist(c, b) < 22) return 5; return through ? 12 + (30 * full) / (k * k) : -1; }
      if (bit & WATER) return ground ? (through ? 60 : -1) : 0.9;
      return ground ? (bit & (MAIN | STREET) ? 2 : 1) : bit & MAIN ? 0.75 : 1;
    };
    const s = cell(a), e = cell(b), goal = mid(e), g = new Float32Array(w * h).fill(Infinity), prev = new Int32Array(w * h).fill(-1), done = new Uint8Array(w * h), heap = new Heap(); g[s] = 0; heap.push(0, s);
    const of = (n: number) => (price[n] ||= cost(n % w, Math.floor(n / w)));
    while (heap.size) {
      const [, n] = heap.pop(); if (done[n]) continue; done[n] = 1; if (n === e) break; const x = n % w, y = (n - x) / w, here = Math.max(1, of(n));
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if ((!dx && !dy) || x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= h) continue; const m = n + dy * w + dx; if (done[m]) continue; const c = of(m); if (c < 0) continue; if (dx && dy && !through && of(n + dx) < 0 && of(n + dy * w) < 0) continue;
        const t = g[n] + (dx && dy ? 1.414 : 1) * (c + Math.min(here, 3)) * 0.5; if (t < g[m] - 1e-4) { g[m] = t; prev[m] = n; const q = mid(m); heap.push(t + (dist(q, goal) / step) * 0.75, m); } }
    }
    if (prev[e] < 0) return null; const out: Pt[] = []; for (let n = prev[e]; n >= 0 && n !== s; n = prev[n]) out.push(mid(n));
    const raw = [a, ...out.reverse(), b], l = raw.slice(); for (let r = 0; r < 60; r++) for (let i = 1; i < l.length - 1; i++) { const m: Pt = [(l[i - 1][0] + l[i + 1][0]) / 2, (l[i - 1][1] + l[i + 1][1]) / 2], c = of(cell(m)); if (c > 0 && c <= Math.max(1, of(cell(l[i])))) l[i] = m; }
    return { pts: l, raw, step };
  }
}

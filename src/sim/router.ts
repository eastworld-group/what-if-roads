import type { Flow } from './junctions';
import { SMALL_STREET, TOP_SPEED } from './assumptions';

export const BIN = 300; // seconds in one time slice
export interface Times { bins: number; t: Float32Array } // seconds spent on link l when entered in slice b: t[b*L+l]
/** Large vehicles strongly prefer main roads; everyone slightly avoids small lanes. Affects choice, not measured time. */
export const dislike = (rank: number, v: number) => (rank >= 3 ? 1 : v === 2 || v === 3 ? 3 : v === 1 ? 2 : SMALL_STREET);

/** The network packed into flat arrays, with scratch space that is reused between searches. */
class Graph {
  first: Int32Array; next: Int32Array; turn: Float32Array; to: Int32Array; mask: Uint8Array; delay: Float32Array;
  min: Float32Array[]; like: Float32Array[]; top: number[];
  x: Float64Array; y: Float64Array; rest: Float64Array; cost: Float64Array; clock: Float64Array; prev: Int32Array; stamp: Int32Array; done: Int32Array; run = 0;
  hk: Float64Array; hv: Int32Array; hn = 0;
  constructor(f: Flow) {
    const L = f.links.length, E = f.next.reduce((s, n) => s + n.length, 0);
    this.first = new Int32Array(L + 1); this.next = new Int32Array(E); this.turn = new Float32Array(E);
    for (let l = 0, e = 0; l < L; l++) { for (let k = 0; k < f.next[l].length; k++, e++) { this.next[e] = f.next[l][k]; this.turn[e] = f.turn[l][k]; } this.first[l + 1] = e; }
    this.to = Int32Array.from(f.links, (l) => l.to); this.mask = Uint8Array.from(f.links, (l) => l.mask); this.delay = Float32Array.from(f.delay);
    this.min = TOP_SPEED.map((s) => Float32Array.from(f.links, (l, i) => l.len / (Math.min(l.speed, s) / 3.6) + f.delay[i]));
    this.like = TOP_SPEED.map((_, v) => Float32Array.from(f.links, (l) => dislike(l.rank, v)));
    const fastest = f.links.reduce((m, l) => Math.max(m, l.speed), 10);
    this.top = TOP_SPEED.map((s) => Math.min(s, fastest) / 3.6);
    this.x = Float64Array.from(f.links, (l) => f.xy[l.to][0]); this.y = Float64Array.from(f.links, (l) => f.xy[l.to][1]); this.rest = new Float64Array(L);
    this.cost = new Float64Array(L); this.clock = new Float64Array(L); this.prev = new Int32Array(L); this.stamp = new Int32Array(L); this.done = new Int32Array(L);
    this.hk = new Float64Array(E + L + 16); this.hv = new Int32Array(E + L + 16);
  }
  /** For each vehicle kind: quickest possible cost from each road to a few far-apart places, and back. Never more than the real cost, so searches can aim well without missing a quicker route. */
  private marks: ({ n: number; table: Float32Array } | undefined)[] = []; private back: { first: Int32Array; prev: Int32Array; turn: Float32Array } | null = null;
  landmarks(f: Flow, v: number) {
    if (this.marks[v]) return this.marks[v]!; const L = this.to.length, E = this.next.length;
    if (!this.back) { const n = new Int32Array(L + 1); for (let e = 0; e < E; e++) n[this.next[e] + 1]++; for (let l = 0; l < L; l++) n[l + 1] += n[l]; const at = n.slice(), prev = new Int32Array(E), turn = new Float32Array(E); for (let l = 0; l < L; l++) for (let e = this.first[l]; e < this.first[l + 1]; e++) { const k = at[this.next[e]]++; prev[k] = l; turn[k] = this.turn[e]; } this.back = { first: n, prev, turn }; }
    const bit = 1 << v, own = Float32Array.from(this.min[v], (m, l) => m * this.like[v][l] * 0.9999), B = this.back;
    // Cost of the roads after this one, up to and including the landmark road (or the same looking backwards).
    const spread = (s: number, first: Int32Array, list: Int32Array, turn: Float32Array, ahead: boolean) => {
      const d = new Float32Array(L).fill(Infinity); d[s] = 0; this.hn = 0; this.push(0, s); const shut = new Uint8Array(L);
      while (this.hn) { const l = this.pop(); if (shut[l]) continue; shut[l] = 1; for (let e = first[l]; e < first[l + 1]; e++) { const k = list[e]; if (!(this.mask[k] & bit)) continue; const c = d[l] + turn[e] * 0.9999 + (ahead ? own[k] : own[l]); if (c < d[k]) { d[k] = c; this.push(c, k); } } }
      return d;
    };
    const pts = f.xy, seeds: number[] = [], spots: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
    let seen = new Float32Array(0), most = -1; for (let i = 0, step = Math.max(1, (L / 7) | 0); i < L; i += step) { if (!(this.mask[i] & bit)) continue; const d = spread(i, this.first, this.next, this.turn, true); let n = 0; for (const x of d) if (x < Infinity) n++; if (n > most) { most = n; seen = d; } }
    for (const [x, y] of spots) { let best = -1, far = -Infinity; for (let l = 0; l < L; l++) if (seen[l] < Infinity) { const p = pts[this.to[l]], q = p[0] * x + p[1] * y; if (q > far) { far = q; best = l; } } if (best >= 0 && !seeds.includes(best)) seeds.push(best); }
    // Kept side by side for each road, because a search reads them all together.
    const n = seeds.length, table = new Float32Array(L * n * 2); seeds.forEach((s, m) => { const from = spread(s, this.first, this.next, this.turn, true), to = spread(s, B.first, B.prev, B.turn, false); for (let l = 0; l < L; l++) { table[(l * n + m) * 2] = from[l]; table[(l * n + m) * 2 + 1] = to[l]; } });
    return (this.marks[v] = { n, table });
  }
  push(key: number, val: number) {
    const { hk, hv } = this; let i = this.hn++;
    while (i) { const p = (i - 1) >> 1; if (hk[p] <= key) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; }
    hk[i] = key; hv[i] = val;
  }
  pop(): number {
    const { hk, hv } = this, out = hv[0], n = --this.hn, key = hk[n], val = hv[n]; let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= key) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; }
    hk[i] = key; hv[i] = val; return out;
  }
}
/** Cars and motorcycles (or buses and trucks) can share a search unless some road treats them differently. */
export function searchAs(f: Flow): number[] {
  const twin = (a: number, b: number) => f.links.every((l) => !(l.mask & (1 << a)) === !(l.mask & (1 << b)));
  return [0, 1, 2, twin(2, 3) ? 2 : 3, 4, twin(0, 5) ? 0 : 5];
}
const graphs = new WeakMap<Flow, Graph>();
export interface Route { path: number[]; cost: number; time: number }

/** Quickest routes from one place at one time to one or more places, following turn rules and vehicle limits. */
export function routes(f: Flow, times: Times, from: number, targets: number[], depart: number, v: number): Map<number, Route> {
  const want = new Set(targets), out = new Map<number, Route>();
  // A few targets: aim straight at each. Many: one search outward finds them all.
  if (want.size <= 4) for (const t of want) search(f, times, from, new Set([t]), depart, v, t, out);
  else search(f, times, from, want, depart, v, -1, out);
  return out;
}
function search(f: Flow, times: Times, from: number, want: Set<number>, depart: number, v: number, aim: number, out: Map<number, Route>) {
  let g = graphs.get(f); if (!g) graphs.set(f, (g = new Graph(f)));
  const L = f.links.length, run = ++g.run, bit = 1 << v, min = g.min[v], like = g.like[v], { cost, clock, prev, stamp, done, to, mask, first, next, turn } = g, tt = times.t, lastBin = times.bins - 1;
  // Straight-line distance at top speed never overestimates, so aiming cannot miss the quickest route.
  const goal = aim >= 0 ? f.xy[aim] : null, pace = 1 / g.top[v], marks = goal && L > 3000 ? g.landmarks(f, v) : null, M = marks ? marks.n : 0, table = marks?.table ?? null, X = g.x, Y = g.y, left = g.rest; g.hn = 0;
  // The least cost from each landmark to the goal, and from the goal to each landmark.
  const near = new Float64Array(M).fill(Infinity), away = new Float64Array(M).fill(-Infinity); if (marks) for (const l of f.into.get(aim) ?? []) { if (!(mask[l] & bit)) continue; for (let m = 0; m < M; m++) { near[m] = Math.min(near[m], table![(l * M + m) * 2]); away[m] = Math.max(away[m], table![(l * M + m) * 2 + 1]); } }
  const enter = (l: number, c: number, t: number, p: number) => {
    if (!(mask[l] & bit)) return;
    const seen = tt[Math.min(lastBin, (t / BIN) | 0) * L + l], dt = seen > min[l] ? seen : min[l], nc = c + dt * like[l];
    const known = stamp[l] === run; if (known && nc >= cost[l]) return;
    stamp[l] = run; cost[l] = nc; clock[l] = t + dt; prev[l] = p;
    let rest = known ? left[l] : 0; if (goal && !known) { const x = X[l] - goal[0], y = Y[l] - goal[1]; rest = Math.sqrt(x * x + y * y) * pace;
      if (table && to[l] !== aim) for (let m = 0, k = l * M * 2; m < M; m++, k += 2) { const a = near[m] - table[k], b = table[k + 1] - away[m]; if (a > rest && a < 1e9) rest = a; if (b > rest && b < 1e9) rest = b; }
      left[l] = rest; }
    g.push(nc + rest, l);
  };
  for (const l of f.outOf.get(from) ?? []) enter(l, 0, depart, -1);
  while (g.hn && want.size) {
    const l = g.pop(); if (done[l] === run) continue; done[l] = run;
    if (want.delete(to[l])) { const path: number[] = []; for (let k = l; k >= 0; k = prev[k]) path.push(k); out.set(to[l], { path: path.reverse(), cost: cost[l], time: clock[l] - depart }); }
    for (let e = first[l]; e < first[l + 1]; e++) if (done[next[e]] !== run) enter(next[e], cost[l] + turn[e], clock[l] + turn[e], l);
  }
}

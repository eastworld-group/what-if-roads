import type { Flow } from './junctions';
import { TOP_SPEED } from './assumptions';

export const BIN = 300; // seconds in one time slice
export interface Times { bins: number; t: Float32Array } // seconds spent on link l when entered in slice b: t[b*L+l]
/** Large vehicles strongly prefer main roads; everyone slightly avoids small lanes. Affects choice, not measured time. */
export const dislike = (rank: number, v: number) => (rank >= 3 ? 1 : v === 2 || v === 3 ? 3 : v === 1 ? 2 : 1.15);

/** The network packed into flat arrays, with scratch space that is reused between searches. */
class Graph {
  first: Int32Array; next: Int32Array; turn: Float32Array; to: Int32Array; mask: Uint8Array; delay: Float32Array;
  min: Float32Array[]; like: Float32Array[]; top: number[];
  cost: Float64Array; clock: Float64Array; prev: Int32Array; stamp: Int32Array; done: Int32Array; run = 0;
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
    this.cost = new Float64Array(L); this.clock = new Float64Array(L); this.prev = new Int32Array(L); this.stamp = new Int32Array(L); this.done = new Int32Array(L);
    this.hk = new Float64Array(E + L + 16); this.hv = new Int32Array(E + L + 16);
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
  const goal = aim >= 0 ? f.xy[aim] : null, pace = 1 / g.top[v]; g.hn = 0;
  const enter = (l: number, c: number, t: number, p: number) => {
    if (!(mask[l] & bit)) return;
    const seen = tt[Math.min(lastBin, (t / BIN) | 0) * L + l], dt = seen > min[l] ? seen : min[l], nc = c + dt * like[l];
    if (stamp[l] === run && nc >= cost[l]) return;
    stamp[l] = run; cost[l] = nc; clock[l] = t + dt; prev[l] = p;
    let rest = 0; if (goal) { const q = f.xy[to[l]], x = q[0] - goal[0], y = q[1] - goal[1]; rest = Math.sqrt(x * x + y * y) * pace; }
    g.push(nc + rest, l);
  };
  for (const l of f.outOf.get(from) ?? []) enter(l, 0, depart, -1);
  while (g.hn && want.size) {
    const l = g.pop(); if (done[l] === run) continue; done[l] = run;
    if (want.delete(to[l])) { const path: number[] = []; for (let k = l; k >= 0; k = prev[k]) path.push(k); out.set(to[l], { path: path.reverse(), cost: cost[l], time: clock[l] - depart }); }
    for (let e = first[l]; e < first[l + 1]; e++) if (done[next[e]] !== run) enter(next[e], cost[l] + turn[e], clock[l] + turn[e], l);
  }
}

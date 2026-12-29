import type { Trip } from './types';
import { CAR_SPACE, CROWD, LEAST_ROOM, STUCK_AFTER, TOP_SPEED } from './assumptions';
import type { Flow } from './junctions';
import { BIN, type Times } from './router';

export interface QueueResult {
  tripTime: Float64Array;      // seconds including waiting to enter; NaN if the trip had no route
  unfinished: number; squeezed: number; times: Times;
  count: Float64Array;         // vehicles that used each link
  spent: Float64Array;         // vehicle-seconds on each link
  peakQueue: Float64Array;     // highest share of the link's space in use
  fill: Float32Array;          // share of space in use, by time slice
  entered?: (Float32Array | null)[];
}
/** Things that will happen, soonest first. */
class Events {
  private k: Float64Array; private v: Int32Array; size = 0;
  constructor(room: number) { this.k = new Float64Array(room); this.v = new Int32Array(room); }
  time = 0; get soonest() { return this.k[0]; }
  push(key: number, val: number) {
    let i = this.size++; if (i >= this.k.length) { const k = new Float64Array(i * 2), v = new Int32Array(i * 2); k.set(this.k); v.set(this.v); this.k = k; this.v = v; }
    const { k, v } = this; while (i) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; } k[i] = key; v[i] = val;
  }
  /** Takes the next one out. Its time is left in `time`. */
  pop(): number {
    const { k, v } = this, out = v[0], n = --this.size, key = k[n], val = v[n]; this.time = k[0]; let i = 0;
    if (n) { for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = key; v[i] = val; }
    return out;
  }
}
/**
 * Event-driven queue model. A vehicle needs at least the free travel time to reach the end of a link, leaves no faster
 * than the link's capacity, and only if the next link has room. When it has none, the queue spills back.
 */
export function runQueues(f: Flow, trips: Trip[], paths: (number[] | null)[], weight: number, bins: number, record?: Set<number>): QueueResult {
  const L = f.links.length, END = bins * BIN;
  // Each start place gets a waiting line outside the network, stored as an extra link after the real ones.
  const gate = new Map<number, number>(); let Q = L;
  for (let i = 0; i < trips.length; i++) { const p = paths[i]; if (p?.length && !gate.has(p[0])) gate.set(p[0], Q++); }
  // Everything a vehicle or road needs sits in flat lists, because a test looks at them millions of times. `paths` end to end, and each queue as a chain from its first vehicle to its last.
  const T = trips.length, from = new Int32Array(T + 1); for (let i = 0; i < T; i++) from[i + 1] = from[i] + (paths[i]?.length ?? 0) + 1;
  const way = new Int32Array(from[T]).fill(-1); for (let i = 0; i < T; i++) { const p = paths[i]; if (p) for (let k = 0, o = from[i]; k < p.length; k++) way[o + k] = p[k]; }
  const first = new Int32Array(Q).fill(-1), final = new Int32Array(Q).fill(-1), behind = new Int32Array(T).fill(-1);
  const used = new Float64Array(Q), nextFree = new Float64Array(Q), blockedAt = new Float64Array(Q).fill(-1), waitsFor = new Int32Array(Q).fill(-1);
  const waiting: number[][] = [];
  const step = Int32Array.from(from.subarray(0, T), (o) => o - 1), ready = new Float64Array(T), since = new Float64Array(T);
  const tripTime = new Float64Array(T).fill(NaN), space = Float64Array.from(trips, (t) => CAR_SPACE[t.vehicle] * weight);
  const sum = new Float64Array(bins * L), num = new Float64Array(bins * L), fill = new Float32Array(bins * L);
  const count = new Float64Array(L), spent = new Float64Array(L), peakQueue = new Float64Array(L);
  const entered: (Float32Array | null)[] = record ? trips.map((_, i) => (record.has(i) && paths[i] ? new Float32Array(paths[i]!.length + 1) : null)) : [];
  const lanes = Float64Array.from(f.links, (l) => l.lanes), len = Float64Array.from(f.links, (l) => l.len), { free, delay, storage, capacity } = f, top = TOP_SPEED.map((s) => s / 3.6), kind = Uint8Array.from(trips, (t) => t.vehicle);
  const h = new Events(Q + 1024); // the front of this road's queue may leave
  let squeezed = 0, finished = 0; const room = Float64Array.from(f.storage, (s) => Math.max(s, 3 * weight, LEAST_ROOM)); // each simulated car stands for several real ones
  const schedule = (q: number, t: number) => { pending[q] = t; h.push(t, q); };
  const pending = new Float64Array(Q).fill(Infinity);
  // Departures are known beforehand, so they wait in a sorted list and not among the events.
  const leaving = Int32Array.from(trips.flatMap((_, i) => (paths[i]?.length ? [i] : []))).sort((a, b) => trips[a].depart - trips[b].depart), active = leaving.length; let gone = 0;
  const wait = (q: number, to: number) => { if (waitsFor[q] !== to) { waitsFor[q] = to; (waiting[to] ??= []).push(q); } };

  const join = (v: number, q: number, t: number) => {
    since[v] = t; used[q] += space[v];
    if (q < L) {
      const packed = Math.min(1, (used[q] - space[v]) / Math.max(storage[q], 6 * weight)); // the fuller the road, the slower everyone drives
      ready[v] = t + Math.max(free[q], len[q] / top[kind[v]]) / (1 - CROWD * packed) + delay[q];
      const share = Math.min(1, used[q] / storage[q]); if (share > peakQueue[q]) peakQueue[q] = share;
      const k = Math.min(bins - 1, (t / BIN) | 0) * L + q; if (share > fill[k]) fill[k] = share;
      if (record && entered[v]) entered[v]![step[v] - from[v]] = t;
    } else ready[v] = t;
    behind[v] = -1; const alone = first[q] < 0; if (alone) first[q] = v; else behind[final[q]] = v; final[q] = v;
    if (alone) schedule(q, Math.max(ready[v], nextFree[q]));
    else if (q < L && blockedAt[q] >= 0 && lanes[q] >= 2) { const at = Math.max(ready[v], nextFree[q]); if (at < pending[q]) schedule(q, at); } // may be able to pass
  };
  const full = (u: number, w: number) => u >= 0 && used[u] > 0 && used[u] + space[w] > room[u];
  const front = (q: number, t: number) => {
    let again = Infinity, v = first[q], to = way[step[v] + 1], ahead = -1;
    // With more than one lane, drivers going another way pass the queue for a full exit, until that queue fills all lanes but one.
    let passed = false;
    if (q < L && lanes[q] >= 2 && full(to, v)) {
      const limit = (storage[q] * (lanes[q] - 1)) / lanes[q]; let held = space[v];
      for (let k = 1, last = v, w = behind[v]; w >= 0 && k < 60 && held <= limit; k++, last = w, w = behind[w]) {
        if (ready[w] > t) { again = ready[w]; break; } const u = way[step[w] + 1];
        if (u !== to && !full(u, w)) { v = w; to = u; ahead = last; passed = true; break; }
        held += space[w];
      }
    }
    if (!passed && full(to, v)) {
      if (blockedAt[q] < 0) blockedAt[q] = t;
      if (t - blockedAt[q] < STUCK_AFTER - 1e-6) { wait(q, to); schedule(q, Math.min(again, blockedAt[q] + STUCK_AFTER)); return; }
      if (q < L) squeezed++;
      else { blockedAt[q] = t; wait(q, to); schedule(q, t + STUCK_AFTER); return; } // cars outside keep waiting
    }
    if (!passed) { blockedAt[q] = -1; waitsFor[q] = -1; } pending[q] = Infinity;
    if (ahead < 0) first[q] = behind[v]; else { behind[ahead] = behind[v]; if (final[q] === v) final[q] = ahead; }
    used[q] = first[q] < 0 ? 0 : Math.max(0, used[q] - space[v]);
    let lost = 0;
    if (q < L) {
      nextFree[q] = Math.max(nextFree[q], t) + (space[v] * 3600) / capacity[q];
      const took = t - since[v], b = Math.min(bins - 1, Math.floor(since[v] / BIN));
      sum[b * L + q] += took; num[b * L + q]++; count[q] += weight; spent[q] += took * weight;
      if (to >= 0) lost = f.turn[q][f.next[q].indexOf(to)] ?? 0;
    }
    step[v]++;
    if (to < 0) { tripTime[v] = t - trips[v].depart; finished++; if (record && entered[v]) entered[v]![step[v] - from[v]] = t; }
    else { join(v, to, t); if (lost) { ready[v] += lost; if (first[to] === v) schedule(to, Math.max(ready[v], nextFree[to])); } }
    if (first[q] >= 0) schedule(q, Math.max(ready[first[q]], nextFree[q], t));
    if (q < L) { const w = waiting[q]?.shift(); if (w !== undefined && waitsFor[w] === q) { waitsFor[w] = -1; if (blockedAt[w] >= 0) schedule(w, Math.max(t, nextFree[w])); } }
  };
  for (;;) {
    if (gone < active && (!h.size || trips[leaving[gone]].depart <= h.soonest)) { const v = leaving[gone++], t = trips[v].depart; if (t > END) break; join(v, gate.get(way[from[v]])!, t); continue; }
    if (!h.size) break; const q = h.pop(), t = h.time; if (t > END) break;
    if (pending[q] !== t || first[q] < 0) continue; // replaced by a newer plan
    front(q, t);
  }
  for (let i = 0; i < T; i++) if (paths[i]?.length && Number.isNaN(tripTime[i])) tripTime[i] = END - trips[i].depart;
  // Vehicles still on a link count too, or a frozen road would look empty.
  for (let q = 0; q < L; q++) for (let v = first[q]; v >= 0; v = behind[v]) {
    const took = END - since[v], b = Math.min(bins - 1, Math.floor(since[v] / BIN));
    sum[b * L + q] += took; num[b * L + q]++; spent[q] += took * weight; count[q] += weight;
  }
  const t = new Float32Array(bins * L);
  for (let b = 0; b < bins; b++) for (let l = 0; l < L; l++) t[b * L + l] = num[b * L + l] ? sum[b * L + l] / num[b * L + l] : f.free[l] + f.delay[l];
  return { tripTime, unfinished: active - finished, squeezed, times: { bins, t }, count, spent, peakQueue, fill, entered: record ? entered : undefined };
}

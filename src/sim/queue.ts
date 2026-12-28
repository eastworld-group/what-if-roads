import type { Trip } from './types';
import { CAR_SPACE, STUCK_AFTER, TOP_SPEED } from './assumptions';
import type { Flow } from './junctions';
import { Heap } from './network';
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
/**
 * Event-driven queue model. A vehicle needs at least the free travel time to reach the end of a link, leaves no faster
 * than the link's capacity, and only if the next link has room. When it has none, the queue spills back.
 */
export function runQueues(f: Flow, trips: Trip[], paths: (number[] | null)[], weight: number, bins: number, record?: Set<number>): QueueResult {
  const L = f.links.length, END = bins * BIN;
  // Each start place gets a waiting line outside the network, stored as an extra link after the real ones.
  const gate = new Map<number, number>(); let Q = L;
  for (let i = 0; i < trips.length; i++) { const p = paths[i]; if (p?.length && !gate.has(p[0])) gate.set(p[0], Q++); }
  const queue: number[][] = Array.from({ length: Q }, () => []), start = new Int32Array(Q);
  const used = new Float64Array(Q), nextFree = new Float64Array(Q), token = new Int32Array(Q), blockedAt = new Float64Array(Q).fill(-1), waitsFor = new Int32Array(Q).fill(-1);
  const waiting: number[][] = Array.from({ length: L }, () => []);
  const T = trips.length, step = new Int32Array(T).fill(-1), ready = new Float64Array(T), since = new Float64Array(T);
  const tripTime = new Float64Array(T).fill(NaN), space = trips.map((t) => CAR_SPACE[t.vehicle] * weight);
  const sum = new Float64Array(bins * L), num = new Float64Array(bins * L), fill = new Float32Array(bins * L);
  const count = new Float64Array(L), spent = new Float64Array(L), peakQueue = new Float64Array(L);
  const entered: (Float32Array | null)[] = record ? trips.map((_, i) => (record.has(i) && paths[i] ? new Float32Array(paths[i]!.length + 1) : null)) : [];
  const h = new Heap(); // value: link*2 for "front of queue may leave", or trip*2+1 for a departure
  let squeezed = 0, finished = 0, active = 0; const room = Float64Array.from(f.storage, (s) => Math.max(s, 3 * weight)); // each simulated car stands for several real ones
  const schedule = (q: number, t: number) => { token[q]++; pending[q] = t; h.push(t, q * 2); };
  const pending = new Float64Array(Q).fill(Infinity);
  for (let i = 0; i < T; i++) if (paths[i]?.length) { h.push(trips[i].depart, i * 2 + 1); active++; }

  const join = (v: number, q: number, t: number) => {
    since[v] = t; used[q] += space[v];
    if (q < L) {
      const l = f.links[q];
      ready[v] = t + Math.max(f.free[q], l.len / (TOP_SPEED[trips[v].vehicle] / 3.6)) + f.delay[q];
      peakQueue[q] = Math.max(peakQueue[q], Math.min(1, used[q] / f.storage[q]));
      const b = Math.min(bins - 1, Math.floor(t / BIN)); fill[b * L + q] = Math.max(fill[b * L + q], Math.min(1, used[q] / f.storage[q]));
      if (record && entered[v]) entered[v]![step[v]] = t;
    } else ready[v] = t;
    queue[q].push(v);
    if (queue[q].length - start[q] === 1) schedule(q, Math.max(ready[v], nextFree[q]));
    else if (q < L && blockedAt[q] >= 0 && f.links[q].lanes >= 2) { const at = Math.max(ready[v], nextFree[q]); if (at < pending[q]) schedule(q, at); } // may be able to pass
  };
  const front = (q: number, t: number) => {
    const list = queue[q], pick = start[q]; let again = Infinity, v = list[pick], path = paths[v]!, to = path[step[v] + 1];
    const full = (u: number | undefined, w: number) => u !== undefined && used[u] > 0 && used[u] + space[w] > room[u];
    // With more than one lane, drivers going another way pass the queue for a full exit, until that queue fills all lanes but one.
    let passed = false;
    if (q < L && f.links[q].lanes >= 2 && full(to, v)) {
      const limit = (f.storage[q] * (f.links[q].lanes - 1)) / f.links[q].lanes; let held = space[v];
      for (let k = pick + 1, end = Math.min(list.length, pick + 60); k < end && held <= limit; k++) {
        const w = list[k], u = paths[w]![step[w] + 1]; if (ready[w] > t) { again = ready[w]; break; }
        if (u !== to && !full(u, w)) { list.splice(k, 1); list.splice(start[q], 0, w); v = w; path = paths[w]!; to = u; passed = true; break; }
        held += space[w];
      }
    }
    if (!passed && full(to, v)) {
      if (blockedAt[q] < 0) blockedAt[q] = t;
      if (t - blockedAt[q] < STUCK_AFTER - 1e-6) { if (waitsFor[q] !== to) { waitsFor[q] = to; waiting[to].push(q); } schedule(q, Math.min(again, blockedAt[q] + STUCK_AFTER)); return; }
      if (q < L) squeezed++;
      else { blockedAt[q] = t; if (waitsFor[q] !== to) { waitsFor[q] = to; waiting[to].push(q); } schedule(q, t + STUCK_AFTER); return; } // cars outside keep waiting
    }
    if (!passed) { blockedAt[q] = -1; waitsFor[q] = -1; } pending[q] = Infinity;
    if (++start[q] > 500 && start[q] * 2 > queue[q].length) { queue[q] = queue[q].slice(start[q]); start[q] = 0; }
    used[q] = Math.max(0, used[q] - space[v]); if (queue[q].length === start[q]) used[q] = 0;
    let lost = 0;
    if (q < L) {
      nextFree[q] = Math.max(nextFree[q], t) + (space[v] * 3600) / f.capacity[q];
      const took = t - since[v], b = Math.min(bins - 1, Math.floor(since[v] / BIN));
      sum[b * L + q] += took; num[b * L + q]++; count[q] += weight; spent[q] += took * weight;
      if (to !== undefined) lost = f.turn[q][f.next[q].indexOf(to)] ?? 0;
    }
    step[v]++;
    if (to === undefined) { tripTime[v] = t - trips[v].depart; finished++; if (record && entered[v]) entered[v]![path.length] = t; }
    else { join(v, to, t); if (lost) { ready[v] += lost; if (queue[to].length - start[to] === 1) schedule(to, Math.max(ready[v], nextFree[to])); } }
    if (queue[q].length > start[q]) schedule(q, Math.max(ready[queue[q][start[q]]], nextFree[q], t));
    if (q < L) { const w = waiting[q].shift(); if (w !== undefined && waitsFor[w] === q) { waitsFor[w] = -1; if (blockedAt[w] >= 0) schedule(w, Math.max(t, nextFree[w])); } }
  };
  while (h.size) {
    const [t, x] = h.pop();
    if (t > END) break;
    if (x & 1) { const v = x >> 1; join(v, gate.get(paths[v]![0])!, t); continue; }
    const q = x >> 1;
    if (pending[q] !== t || queue[q].length === start[q]) continue; // replaced by a newer plan
    front(q, t);
  }
  for (let i = 0; i < T; i++) if (paths[i]?.length && Number.isNaN(tripTime[i])) tripTime[i] = END - trips[i].depart;
  // Vehicles still on a link count too, or a frozen road would look empty.
  for (let q = 0; q < L; q++) for (let k = start[q]; k < queue[q].length; k++) {
    const v = queue[q][k], took = END - since[v], b = Math.min(bins - 1, Math.floor(since[v] / BIN));
    sum[b * L + q] += took; num[b * L + q]++; spent[q] += took * weight; count[q] += weight;
  }
  const t = new Float32Array(bins * L);
  for (let b = 0; b < bins; b++) for (let l = 0; l < L; l++) t[b * L + l] = num[b * L + l] ? sum[b * L + l] / num[b * L + l] : f.free[l] + f.delay[l];
  return { tripTime, unfinished: active - finished, squeezed, times: { bins, t }, count, spent, peakQueue, fill, entered: record ? entered : undefined };
}

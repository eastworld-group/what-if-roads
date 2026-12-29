import type { Trip } from './types';
import type { Flow } from './junctions';
import type { Network } from './network';
import { rng } from './geo';
import { CAR_SPACE } from './assumptions';
import { BIN, dislike, routes, searchAs, type Times } from './router';
import { runQueues, type QueueResult } from './queue';

type Paths = (number[] | null)[];
/** What drivers know when a run starts: their usual route and the usual travel times. */
export interface Habit { paths: Paths; times: Times }
export interface Assignment extends QueueResult { /** Each trip's time, averaged over the last few rounds, because one day is partly luck. */ usual: Float64Array; paths: Paths; rounds: number; settled: boolean; gap: number; habit: Habit }
export interface AssignOptions { rounds?: number; /** Never stop before this many rounds, however calm it looks. */ least?: number; exact?: boolean; target?: number; start?: Habit; record?: Set<number>; onRound?: (k: number, gap: number) => void; /** Keep every round's result, so it can be shown while drivers are still adapting. */ live?: boolean }
export const DAYS_AVERAGED = 4;
export const average = (l: Float64Array[]) => l[0].map((_, i) => l.reduce((s, q) => s + q[i], 0) / l.length);
const LOOK = 0.4; // share of drivers who look for a better route each day
const SLICE = 1800; // drivers leaving the same place in the same half hour look at the same travel times

/**
 * Drivers try routes, meet the queues, and some switch. Repeats until switching would save almost nothing.
 * gap = share of travel time drivers could still save by switching.
 */
export function assign(f: Flow, trips: Trip[], weight: number, bins: number, seed: number, opt: AssignOptions = {}): Assignment {
  const run = rounds(f, trips, weight, bins, seed, opt); for (;;) { const r = run.next(); if (r.done) return r.value; }
}
/** The same, one round at a time, so a worker can do it in the background and still listen. */
export function* rounds(f: Flow, trips: Trip[], weight: number, bins: number, seed: number, opt: AssignOptions = {}): Generator<{ k: number; gap: number; paths: Paths; out: QueueResult }, Assignment> {
  const L = f.links.length, most = opt.rounds ?? 24, target = opt.target ?? 0.05, rand = rng(seed ^ 0x51ab), as = searchAs(f);
  const free = () => { const t = new Float32Array(bins * L); for (let i = 0; i < t.length; i++) t[i] = f.free[i % L] + f.delay[i % L]; return t; };
  const times: Times = { bins, t: opt.start ? opt.start.times.t.slice() : free() };
  const clockOf = (t: Trip, still: boolean) => (still ? 0 : (Math.floor(t.depart / SLICE) + 0.5) * SLICE);
  const quickest = (ids: number[], still: boolean, visit: (i: number, r: { path: number[]; cost: number } | null) => void) => {
    const groups = new Map<string, number[]>();
    for (const i of ids) { const t = trips[i], k = `${t.from}|${as[t.vehicle]}|${clockOf(t, still)}`, g = groups.get(k); if (g) g.push(i); else groups.set(k, [i]); }
    for (const g of groups.values()) {
      const t = trips[g[0]], r = routes(f, times, t.from, g.map((i) => trips[i].to), clockOf(t, still), as[t.vehicle]);
      for (const i of g) visit(i, r.get(trips[i].to) ?? null);
    }
  };
  const costOf = (i: number) => {
    const v = as[trips[i].vehicle], p = paths[i]!; let clock = clockOf(trips[i], false), c = 0;
    for (let k = 0; k < p.length; k++) {
      const l = p[k], dt = times.t[Math.min(bins - 1, Math.floor(clock / BIN)) * L + l], turn = k + 1 < p.length ? f.turn[l][f.next[l].indexOf(p[k + 1])] ?? 0 : 0;
      c += dt * dislike(f.links[l].rank, v) + turn; clock += dt + turn;
    }
    return c;
  };
  const paths: Paths = opt.start ? opt.start.paths.slice() : new Array(trips.length).fill(null);
  if (opt.start) quickest(trips.flatMap((_, i) => (paths[i] ? [] : [i])), false, (i, r) => { paths[i] = r?.path ?? null; });
  else plan();
  /** A first guess that respects how much each road can carry, so the queues do not start from everybody on the same shortest road. Drivers are added in groups, and roads slow down as they fill. */
  function plan() {
    const load = new Float64Array(L), hours = Math.max(0.5, trips.reduce((m, t) => Math.max(m, t.depart), 0) / 3600), add = (i: number, sign: number) => { const w = sign * weight * CAR_SPACE[trips[i].vehicle]; for (const l of paths[i] ?? []) load[l] += w; };
    const slow = (part: number) => { for (let l = 0; l < L; l++) { const use = load[l] / part / hours / f.capacity[l], base = f.free[l] + f.delay[l]; const t = base * (1 + 0.6 * Math.min(use, 1.5) ** 4) + Math.max(0, use - 0.95) * hours * 1800; for (let b = 0; b < bins; b++) times.t[b * L + l] = t; } };
    const G = 8, order = trips.map(() => rand());
    for (let g = 0; g < G; g++) { quickest(trips.flatMap((_, i) => (Math.floor(order[i] * G) === g ? [i] : [])), true, (i, r) => { paths[i] = r?.path ?? null; add(i, 1); }); slow((g + 1) / G); }
    for (let g = 0; g < 4; g++) { quickest(trips.flatMap((_, i) => (Math.floor(((order[i] * 97) % 1) * 8) === g && paths[i] ? [i] : [])), true, (i, r) => { if (r) { add(i, -1); paths[i] = r.path; add(i, 1); } }); slow(1); }
  }
  let out = runQueues(f, trips, paths, weight, bins), gap = 1, calm = 0, k = 1;
  const means: number[] = [], recent: Float64Array[] = [], mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  for (; k <= most; k++) {
    // Drivers remember earlier days, so one bad day does not swing everybody at once.
    // After a change, the first days teach them the most, or old queues would stay in their minds long after they are gone.
    const learn = opt.start ? (k < 5 ? 0.6 : 0.25) : k === 1 ? 0.6 : Math.max(0.2, 1 / (k + 1));
    for (let i = 0; i < times.t.length; i++) times.t[i] += (out.times.t[i] - times.t[i]) * learn;
    // Every day some drivers look for something better. The more time it would save, the likelier they switch, so big mistakes go first and small ones do not make everybody swing.
    const some = trips.flatMap((_, i) => (rand() < (opt.start ? 0.25 : LOOK) && paths[i] ? [i] : []));
    let now = 0, best = 0;
    quickest(some, false, (i, r) => {
      if (!r) return;
      const c = costOf(i); now += c; best += Math.min(c, r.cost);
      if (r.cost < c * 0.98 && rand() < Math.min(1, 0.1 + 4 * (1 - r.cost / c))) paths[i] = r.path;
    });
    gap = now ? (now - best) / now : 0;
    out = runQueues(f, trips, paths, weight, bins, opt.live ? opt.record : undefined);
    opt.onRound?.(k, gap); yield { k, gap, paths, out };
    calm = gap < target ? calm + 1 : 0; recent.push(out.tripTime); if (recent.length > DAYS_AVERAGED) recent.shift(); let t = 0, n = 0; for (const x of out.tripTime) if (x === x) { t += x; n++; } means.push(n ? t / n : 0);
    // From a settled start it is also not over while the average trip is still getting longer or shorter.
    const now4 = mean(means.slice(-DAYS_AVERAGED)), still = !opt.start || (means.length >= DAYS_AVERAGED * 2 && Math.abs(now4 / (mean(means.slice(-2 * DAYS_AVERAGED, -DAYS_AVERAGED)) || 1) - 1) < 0.015);
    if (calm >= 2 && still && k >= (opt.least ?? 0) && !opt.exact) break;
  }
  if (opt.record && !opt.live) out = runQueues(f, trips, paths, weight, bins, opt.record);
  return { ...out, usual: average(recent.length ? recent : [out.tripTime]), paths, rounds: Math.min(k, most), settled: opt.exact ? gap < target : calm >= 2, gap, habit: { paths, times } };
}

/** Carries usual routes over to a changed network. A route that uses a changed road is dropped, so that driver looks again. */
export function carry(habit: Habit, trips: Trip[], n0: Network, f0: Flow, n1: Network, f1: Flow): Habit {
  const id = (n: Network, f: Flow, i: number) => { const l = f.links[i], p = n.pieces[l.piece]; return `${p.key}|${l.from}|${l.to}|${l.back}`; };
  const at = new Map(f1.links.map((_, i) => [id(n1, f1, i), i])), to = f0.links.map((_, i) => at.get(id(n0, f0, i)) ?? -1);
  const L0 = f0.links.length, L1 = f1.links.length, bins = habit.times.bins, t = new Float32Array(bins * L1);
  for (let i = 0; i < t.length; i++) t[i] = f1.free[i % L1] + f1.delay[i % L1];
  to.forEach((j, i) => { if (j >= 0) for (let b = 0; b < bins; b++) t[b * L1 + j] = Math.max(t[b * L1 + j], habit.times.t[b * L0 + i]); });
  const paths = habit.paths.map((p, i) => {
    if (!p) return null;
    const q = p.map((l) => to[l]), v = 1 << trips[i].vehicle;
    return q.every((l, k) => l >= 0 && f1.links[l].mask & v && (!k || f1.next[q[k - 1]].includes(l))) ? q : null;
  });
  return { paths, times: { bins, t } };
}

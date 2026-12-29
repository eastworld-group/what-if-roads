import type { Edit, MapData, Trip } from './types';
import { CODED, ODD_EVEN, PEOPLE, REAL_CHANGE } from './assumptions';
import { average, carry, DAYS_AVERAGED, rounds, type Assignment } from './assign';
import { runQueues } from './queue';
import { makeDemand } from './demand';
import { buildFlow, cutOff, type Flow } from './junctions';
import { buildNetwork, type Network } from './network';
import { linkEnds, modeShift, type WalkLink } from './active';
import { rng } from './geo';

export interface Moving { v: number; path: Int32Array; at: Float32Array }
export interface Scene { level: Uint8Array; bins: number; links: { piece: number; back: boolean }[]; moving: Moving[]; /** How many real vehicles each drawn one stands for. */ each: number; /** Vehicles that used each link in the busy hour. */ cars: Float32Array; /** Average speed in km/h on each link, by time slice. */ speed: Uint8Array }
export interface Report {
  verdict: 'better' | 'worse' | 'same' | 'unsure' | 'blocked'; change: number; low: number; high: number;
  before: number; after: number; faster: number; slower: number; blocked: number; switched: number; /** Private cars an hour that number coding keeps at home (above zero) or lets back on the road (below zero). */ coded: number; /** Hours all people together save in the test hour. Below zero, they lose them. */ saved: number;
  byVehicle: { v: number; before: number; after: number; n: number }[];
  roads: { name: string; hours: number }[]; walk: WalkLink[];
  settled: boolean; gapBefore: number; gapAfter: number; rounds: number; unfinished: number; squeezed: number;
  /** Vehicles an hour on the newly built links, and their average trip with and without them. */
  users: { count: number; before: number; after: number } | null;
  /** The same for each new road by its own number, with vehicles an hour by kind. */
  mine: Record<number, Users>;
  trips: number; tests: number; warnings: string[]; cutOff: [number, number][];
}
export interface Result { report: Report; before: Scene; after: Scene }
const HOURS = 1, BINS = 36;

const scene = (f: Flow, a: Pick<Assignment, 'fill' | 'times' | 'entered' | 'paths' | 'count'>, trips: Trip[], weight: number): Scene => {
  const L = f.links.length, level = new Uint8Array(BINS * L), speed = new Uint8Array(BINS * L);
  for (let b = 0; b < BINS; b++) for (let l = 0; l < L; l++) {
    speed[b * L + l] = Math.min(255, Math.round((f.links[l].len / Math.max(1, a.times.t[b * L + l])) * 3.6)); const i = b * L + l, t = a.times.t[i], queue = t - f.free[l] - f.delay[l], r = f.free[l] / t;
    // 0 means nobody used it; 1 moving, 2 slow, 3 jammed. Held against an open road, so red lights show as slow, but only a queue counts as a jam. Tiny waits do not count.
    level[i] = !a.fill[i] ? 0 : t - f.free[l] < 8 || r > 0.65 ? 1 : r > 0.3 || queue < 15 ? 2 : 3;
  }
  const moving: Moving[] = [];
  a.entered?.forEach((at, i) => { if (at && a.paths[i]) moving.push({ v: trips[i].vehicle, path: Int32Array.from(a.paths[i]!), at }); });
  return { level, bins: BINS, links: f.links.map((l) => ({ piece: l.piece, back: l.back })), moving, each: moving.length ? (weight * trips.length) / moving.length : 1, cars: Float32Array.from(a.count), speed };
};
const roadHours = (net: Network, f: Flow, a: Assignment, sign: number, into: Map<string, number>) =>
  f.links.forEach((l, i) => {
    const p = net.pieces[l.piece], name = p.isNew ? null : p.name;
    if (name) into.set(name, (into.get(name) ?? 0) + (sign * Math.max(0, a.spent[i] - a.count[i] * (f.free[i] + f.delay[i]))) / 3600);
  });

/** Trips that use one new road: how many, their minutes before and after, and which vehicles. */
export interface Users { count: number; before: number; after: number; by: number[] }
interface Sums { users: number; ub: number; ua: number; b: number; a: number; w: number; faster: number; slower: number; n: number; all: number; blocked: number; switched: number; coded: number; saved: number; unfinished: number; squeezed: number }
/** One test day. Plain data, so it can be sent back from a worker. */
export interface Day { index: number; sum: Sums; by: { v: number; before: number; after: number; n: number }[]; hours: [string, number][]; /** Seconds, added up over every trip that uses each new road. */ mine: Record<number, Users>; settled: boolean; gapBefore: number; gapAfter: number; rounds: number;
  walk: Report['walk']; warnings: string[]; cutOff: [number, number][]; scenes?: Pick<Result, 'before' | 'after'> }
export interface DayOptions { busy: number; out?: number; index: number; maxTrips?: number }

const ROUNDS = 24, TARGET = 0.05, SETTLE = 10, LEARN = 10; // at least this many rounds for normal traffic, and for finding a new road
/** Today's traffic for one test day. It does not depend on the idea, so it can be worked out while someone is still building, and kept for the next test. */
export class Today {
  readonly net: Network; readonly flow: Flow; readonly trips: Trip[]; readonly weight: number; readonly seed: number; readonly record?: Set<number>; usual: Assignment | null = null;
  /** The routes after each extra round from the settled day. */
  private later: { paths: Assignment['paths']; gap: number; time: Float64Array }[] = []; private run: ReturnType<typeof rounds>;
  constructor(map: MapData, o: DayOptions) {
    this.net = buildNetwork(map); this.flow = buildFlow(this.net);
    // Each day has other trips and is a little lighter or busier. Before and After always share the same trips.
    this.seed = 101 + o.index * 977; const busy = o.busy * [1, 0.9, 1.1][o.index % 3], large = map.detail === 'major';
    const { trips, weight } = makeDemand(map, this.net, this.flow, { seed: this.seed, busy, out: o.out, hours: HOURS, maxTrips: o.maxTrips ?? (large ? 24000 : 7000) }); this.trips = trips; this.weight = weight;
    if (!trips.length) throw new Error('This map has no trips to test.');
    const r = rng(this.seed); this.record = o.index ? undefined : new Set(trips.flatMap((_, i) => (r() < 3000 / trips.length ? [i] : [])));
    this.run = rounds(this.flow, trips, weight, BINS, this.seed, { rounds: ROUNDS, least: SETTLE });
  }
  /** The newest round, for showing traffic before it has settled. */
  latest: { paths: Assignment['paths']; gap: number; tripTime: Float64Array } | null = null;
  get ready() { return this.later.length >= ROUNDS; }
  /** One more round. Finds normal traffic first, then carries on from there. */
  step() {
    const r = this.run.next(); if (!r.done) { if (!this.usual) this.latest = { paths: r.value.paths, gap: r.value.gap, tripTime: r.value.out.tripTime }; if (this.usual) this.later.push({ paths: r.value.paths.slice(), gap: r.value.gap, time: r.value.out.tripTime }); return; }
    if (!this.usual) { this.usual = r.value; this.run = rounds(this.flow, this.trips, this.weight, BINS, this.seed, { start: r.value.habit, rounds: ROUNDS, exact: true }); }
  }
  settle(onRound: () => void) { while (!this.usual) { this.step(); onRound(); } return this.usual; }
  /** Today's traffic after exactly `n` extra rounds, so it had as many as the idea got. */
  after(n: number, onRound: () => void): Assignment {
    while (this.later.length < n) { this.step(); onRound(); } const { paths, gap } = this.later[n - 1];
    return { ...runQueues(this.flow, this.trips, paths, this.weight, BINS, this.record), usual: average(this.later.slice(Math.max(0, n - DAYS_AVERAGED), n).map((q) => q.time)), paths, gap, rounds: n, settled: gap < TARGET, habit: this.usual!.habit };
  }
}

/** How things look partway through a test, while drivers are still finding new routes. */
export interface Live { round: number; gap: number; before: number; after: number; /** Share of trips that can no longer be made. They are left out of both times, so losing them never looks like an improvement. */ blocked?: number; scene?: Scene }
/** Average minutes for each person, over trips that could be made. */
const minutes = (trips: Trip[], time: Float64Array) => { let t = 0, w = 0; trips.forEach((q, i) => { if (!Number.isNaN(time[i])) { t += time[i] * PEOPLE[q.vehicle]; w += PEOPLE[q.vehicle]; } }); return w ? t / w / 60 : 0; };
/** Traffic without any changes, to show as soon as a map opens. */
export const nowScene = (t: Today): Live => { const u = t.usual ?? t.latest!, out = runQueues(t.flow, t.trips, u.paths, t.weight, BINS, t.record); return { round: t.usual ? 1 : 0, gap: u.gap, before: minutes(t.trips, u.tripTime), after: minutes(t.trips, u.tripTime), scene: t.record && scene(t.flow, { ...out, paths: u.paths }, t.trips, t.weight) }; };
export function testDay(map: MapData, edits: Edit[], o: DayOptions, progress: (share: number, text: string) => void = () => {}, today = new Today(map, o)): Day {
  const run = trial(map, edits, o, progress, today, false); for (;;) { const r = run.next(); if (r.done) return r.value; }
}
/** One test day, a round at a time. With `live`, each round can be shown while the test goes on. The final answer is the same either way. */
export function* trial(map: MapData, edits: Edit[], o: DayOptions, progress: (share: number, text: string) => void, today: Today, live: boolean): Generator<Live | null, Day> {
  const { net: net0, flow: f0, trips, weight, seed, record } = today, net1 = buildNetwork(map, edits), f1 = buildFlow(net1);
  const newWalk = net1.pieces.some((p) => p.isNew && p.walk), hours = new Map<string, number>(), by = PEOPLE.map((_, v) => ({ v, before: 0, after: 0, n: 0 }));
  const tell = (part: number, text: string) => { let n = 0; return () => { n++; progress((part + n / (n + 5)) / 3, text); }; };
  // Both sides start from the same settled day and then get the same number of rounds, so neither has a head start.
  const first = tell(0, 'finding normal traffic'); while (!today.usual) { today.step(); first(); yield null; } const usual = today.usual, normal = minutes(trips, usual.tripTime);
  const shift = newWalk ? modeShift(net0, net1, trips, usual.tripTime) : new Map<number, number>();
  // Number coding. Today's rule is part of today's traffic, so a stricter rule takes out more cars, and lifting it adds the ones that stay home now. Only trips made both before and after are compared.
  const rule = edits.reduce<string | null>((r, e) => (e.type === 'coding' ? e.rule : r), null), plate = rng(seed ^ 0xc0de), plates = trips.map(() => plate()), home = new Set(rule === 'strict' ? trips.flatMap((t, i) => (t.vehicle === 0 && plates[i] < 1 - (1 - ODD_EVEN) / (1 - CODED) ? [i] : [])) : []), extra: Trip[] = rule === 'none' ? trips.flatMap((t, i) => (t.vehicle === 0 && plates[i] < CODED / (1 - CODED) ? [{ ...t, depart: plate() * HOURS * 3600, u: plate() }] : [])) : [];
  const riders: Trip[] = [], where = new Int32Array(trips.length).fill(-1), rec1 = record && new Set<number>();
  trips.forEach((t, i) => { if (!shift.has(i) && !home.has(i)) { where[i] = riders.length; if (record?.has(i)) rec1!.add(riders.length); riders.push(t); } });
  riders.push(...extra); const kept = { ...usual.habit, paths: [...usual.habit.paths.filter((_, i) => where[i] >= 0), ...extra.map(() => null)] }, compared = riders.length - extra.length;
  const run = rounds(f1, riders, weight, BINS, seed, { start: carry(kept, riders, net0, f0, net1, f1), record: rec1, least: LEARN, onRound: tell(1, 'with your idea'), live }); let b: Assignment;
  for (;;) { const r = run.next(); if (r.done) { b = r.value; break; } const now = r.value.out.tripTime, lost = trips.map((_, i) => where[i] >= 0 && Number.isNaN(now[where[i]]) && !Number.isNaN(usual.tripTime[i])), n = lost.filter(Boolean).length; yield live ? { round: r.value.k, gap: r.value.gap, before: n || home.size ? minutes(trips, usual.tripTime.map((t, i) => (lost[i] || home.has(i) ? NaN : t))) : normal, after: minutes(riders.slice(0, compared), now), blocked: n / trips.length, scene: rec1 && scene(f1, { ...r.value.out, paths: r.value.paths }, riders, weight) } : null; }
  const a = today.after(b.rounds, tell(2, 'checking against today'));
  const fresh = f1.links.map((l) => net1.pieces[l.piece].isNew && net1.pieces[l.piece].mask > 0);
  const maker = f1.links.map((l) => { const p = net1.pieces[l.piece]; return p.isNew && p.mask > 0 && Number.isInteger(p.way) ? -p.way : 0; }), mine: Record<number, Users> = {};
  const sum: Sums = { users: 0, ub: 0, ua: 0, b: 0, a: 0, w: 0, faster: 0, slower: 0, n: 0, all: 0, blocked: 0, switched: shift.size * weight, coded: (home.size - extra.length) * weight, saved: 0, unfinished: (a.unfinished + b.unfinished) / (2 * trips.length), squeezed: a.squeezed + b.squeezed };
  trips.forEach((t, i) => {
    const x = a.usual[i]; if (Number.isNaN(x)) return;
    if (home.has(i)) return;
    const y = where[i] < 0 ? shift.get(i)! : b.usual[where[i]], p = PEOPLE[t.vehicle];
    sum.all++;
    if (Number.isNaN(y)) { sum.blocked++; return; }
    if (where[i] >= 0 && b.paths[where[i]]?.some((l) => fresh[l])) { sum.users += weight; sum.ub += x * weight; sum.ua += y * weight;
      for (const id of new Set(b.paths[where[i]]!.map((l) => maker[l]))) if (id) { const u = (mine[id] ??= { count: 0, before: 0, after: 0, by: PEOPLE.map(() => 0) }); u.count += weight; u.before += x * weight; u.after += y * weight; u.by[t.vehicle] += weight; } }
    sum.b += x * p; sum.a += y * p; sum.w += p; sum.n++;
    if (y < x - 60 && y < x * 0.95) sum.faster++; else if (y > x + 60 && y > x * 1.05) sum.slower++;
    by[t.vehicle].before += x; by[t.vehicle].after += y; by[t.vehicle].n++;
  });
  sum.saved = ((sum.b - sum.a) * weight) / 3600; roadHours(net0, f0, a, -1, hours); roadHours(net1, f1, b, 1, hours);
  return { index: o.index, sum, by, mine, hours: [...hours], settled: a.settled && b.settled, gapBefore: a.gap, gapAfter: b.gap, rounds: usual.rounds + b.rounds,
    walk: newWalk ? linkEnds(net0, net1, map.zones) : [], warnings: net1.warnings, cutOff: cutOff(f0, f1).slice(0, 200).map((n) => net1.xy[n] as [number, number]),
    scenes: record && { before: scene(f0, a, trips, weight), after: scene(f1, b, riders, weight) } };
}

export function summarise(days: Day[]): Result {
  days = [...days].sort((p, q) => p.index - q.index);
  const total = (k: keyof Sums) => days.reduce((t, d) => t + d.sum[k], 0), n = days.length, changes = days.map((d) => (d.sum.b ? ((d.sum.a - d.sum.b) / d.sum.b) * 100 : 0));
  const change = ((total('a') - total('b')) / total('b')) * 100, low = Math.min(...changes), high = Math.max(...changes), blocked = total('blocked') / total('all'), settled = days.every((d) => d.settled);
  const verdict = blocked > 0.01 ? 'blocked' : !settled ? 'unsure' : change < -REAL_CHANGE && high < 0 ? 'better' : change > REAL_CHANGE && low > 0 ? 'worse' : Math.abs(change) <= REAL_CHANGE && high - low < 6 ? 'same' : 'unsure';
  const hours = new Map<string, number>(); for (const d of days) for (const [k, h] of d.hours) hours.set(k, (hours.get(k) ?? 0) + h / n);
  const by = days[0].by.map((q, v) => days.reduce((t, d) => ({ v, before: t.before + d.by[v].before, after: t.after + d.by[v].after, n: t.n + d.by[v].n }), { ...q, before: 0, after: 0, n: 0 }));
  const mine: Report['mine'] = {}; for (const d of days) for (const [id, u] of Object.entries(d.mine)) { const q = (mine[+id] ??= { count: 0, before: 0, after: 0, by: u.by.map(() => 0) }); q.count += u.count; q.before += u.before; q.after += u.after; u.by.forEach((v, k) => (q.by[k] += v)); }
  for (const q of Object.values(mine)) { q.before /= q.count * 60; q.after /= q.count * 60; q.count /= n * HOURS; q.by = q.by.map((v) => v / n / HOURS); }
  return { ...days.find((d) => d.scenes)!.scenes!, report: { mine,
    verdict, change, low, high, before: total('b') / total('w') / 60, after: total('a') / total('w') / 60, faster: total('faster') / total('n'), slower: total('slower') / total('n'), blocked,
    switched: Math.round(total('switched') / n), coded: Math.round(total('coded') / n), saved: total('saved') / n, byVehicle: by.filter((q) => q.n > 20).map((q) => ({ ...q, before: q.before / q.n / 60, after: q.after / q.n / 60 })),
    roads: [...hours].map(([name, h]) => ({ name, hours: h })).filter((q) => Math.abs(q.hours) >= 1).sort((p, q) => Math.abs(q.hours) - Math.abs(p.hours)).slice(0, 6),
    walk: days[0].walk, settled, gapBefore: Math.max(...days.map((d) => d.gapBefore)), gapAfter: Math.max(...days.map((d) => d.gapAfter)), rounds: Math.max(...days.map((d) => d.rounds)),
    users: total('users') ? { count: Math.round(total('users') / n / HOURS), before: total('ub') / total('users') / 60, after: total('ua') / total('users') / 60 } : null,
    unfinished: total('unfinished') / n, squeezed: total('squeezed'), trips: total('all'), tests: n, warnings: days[0].warnings, cutOff: days[0].cutOff,
  } };
}
/** All days one after another; used by the tests. */
export const compare = (map: MapData, edits: Edit[], opt: { busy: number; out?: number; tests?: number; maxTrips?: number }): Result =>
  summarise(Array.from({ length: opt.tests ?? 3 }, (_, index) => testDay(map, edits, { ...opt, index })));

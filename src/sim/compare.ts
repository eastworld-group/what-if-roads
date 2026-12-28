import type { Edit, MapData, Trip } from './types';
import { PEOPLE } from './assumptions';
import { assign, carry, type Assignment } from './assign';
import { makeDemand } from './demand';
import { buildFlow, cutOff, type Flow } from './junctions';
import { buildNetwork, type Network } from './network';
import { linkEnds, modeShift } from './active';
import { rng } from './geo';

export interface Moving { v: number; path: Int32Array; at: Float32Array }
export interface Scene { level: Uint8Array; bins: number; links: { piece: number; back: boolean }[]; moving: Moving[] }
export interface Report {
  verdict: 'better' | 'worse' | 'same' | 'unsure' | 'blocked'; change: number; low: number; high: number;
  before: number; after: number; faster: number; slower: number; blocked: number; switched: number;
  byVehicle: { v: number; before: number; after: number; n: number }[];
  roads: { name: string; hours: number }[]; walk: { before: number | null; after: number }[];
  settled: boolean; gapBefore: number; gapAfter: number; rounds: number; unfinished: number; squeezed: number;
  trips: number; tests: number; warnings: string[]; cutOff: [number, number][];
}
export interface Result { report: Report; before: Scene; after: Scene }
const HOURS = 1, BINS = 36;

const scene = (f: Flow, a: Assignment, trips: Trip[]): Scene => {
  const L = f.links.length, level = new Uint8Array(BINS * L);
  for (let b = 0; b < BINS; b++) for (let l = 0; l < L; l++) {
    const i = b * L + l, normal = f.free[l] + f.delay[l], r = normal / a.times.t[i];
    // 0 means nobody used it; 1 moving, 2 slow, 3 jammed. Tiny waits on short roads do not count as jams.
    level[i] = !a.fill[i] ? 0 : a.times.t[i] - normal < 8 || r > 0.6 ? 1 : r > 0.3 ? 2 : 3;
  }
  const moving: Moving[] = [];
  a.entered?.forEach((at, i) => { if (at && a.paths[i]) moving.push({ v: trips[i].vehicle, path: Int32Array.from(a.paths[i]!), at }); });
  return { level, bins: BINS, links: f.links.map((l) => ({ piece: l.piece, back: l.back })), moving };
};
const roadHours = (net: Network, f: Flow, a: Assignment, sign: number, into: Map<string, number>) =>
  f.links.forEach((l, i) => {
    const p = net.pieces[l.piece], name = p.isNew ? null : p.name;
    if (name) into.set(name, (into.get(name) ?? 0) + (sign * Math.max(0, a.spent[i] - a.count[i] * (f.free[i] + f.delay[i]))) / 3600);
  });

export function compare(map: MapData, edits: Edit[], opt: { busy: number; tests?: number; maxTrips?: number }, progress: (share: number, text: string) => void = () => {}): Result {
  const net0 = buildNetwork(map), net1 = buildNetwork(map, edits), f0 = buildFlow(net0), f1 = buildFlow(net1);
  const lost = cutOff(f0, f1), tests = opt.tests ?? 3, changes: number[] = [];
  const newWalk = net1.pieces.some((p) => p.isNew && p.walk), hours = new Map<string, number>();
  const sum = { b: 0, a: 0, w: 0, faster: 0, slower: 0, n: 0, all: 0, blocked: 0, switched: 0, unfinished: 0, squeezed: 0 };
  const by = PEOPLE.map((_, v) => ({ v, before: 0, after: 0, n: 0 }));
  let first: Pick<Result, 'before' | 'after'> | null = null, settled = true, gapBefore = 0, gapAfter = 0, rounds = 0;
  for (let k = 0; k < tests; k++) {
    // Each test is a different day: other trips, a little lighter or busier. Before and After always share the same trips.
    const seed = 101 + k * 977, busy = opt.busy * [1, 0.9, 1.1, 0.95, 1.05][k % 5];
    const { trips, weight } = makeDemand(map, net0, f0, { seed, busy, hours: HOURS, maxTrips: opt.maxTrips ?? 7000 });
    if (!trips.length) throw new Error('This map has no trips to test.');
    const r = rng(seed), record = k ? undefined : new Set(trips.flatMap((_, i) => (r() < 1500 / trips.length ? [i] : [])));
    const tell = (part: number, text: string) => (n: number) => progress((k + (part + n / (n + 5)) / 3) / tests, `Day ${k + 1} of ${tests}: ${text}`);
    // Both sides start from the same settled day and then get the same number of rounds, so neither has a head start.
    const usual = assign(f0, trips, weight, BINS, seed, { onRound: tell(0, 'finding normal traffic') });
    const shift = newWalk ? modeShift(net0, net1, trips, usual.tripTime) : new Map<number, number>();
    const riders: Trip[] = [], where = new Int32Array(trips.length).fill(-1), rec1 = record && new Set<number>();
    trips.forEach((t, i) => { if (!shift.has(i)) { where[i] = riders.length; if (record?.has(i)) rec1!.add(riders.length); riders.push(t); } });
    const kept = { ...usual.habit, paths: usual.habit.paths.filter((_, i) => where[i] >= 0) };
    const b = assign(f1, riders, weight, BINS, seed, { start: carry(kept, riders, net0, f0, net1, f1), record: rec1, onRound: tell(1, 'with your idea') });
    const a = assign(f0, trips, weight, BINS, seed, { start: usual.habit, rounds: b.rounds, exact: true, record, onRound: tell(2, 'checking against today') });
    let tb = 0, ta = 0;
    trips.forEach((t, i) => {
      const x = a.tripTime[i]; if (Number.isNaN(x)) return;
      const y = where[i] < 0 ? shift.get(i)! : b.tripTime[where[i]], p = PEOPLE[t.vehicle];
      sum.all++;
      if (Number.isNaN(y)) { sum.blocked++; return; }
      tb += x * p; ta += y * p; sum.w += p; sum.n++;
      if (y < x - 60 && y < x * 0.95) sum.faster++; else if (y > x + 60 && y > x * 1.05) sum.slower++;
      by[t.vehicle].before += x; by[t.vehicle].after += y; by[t.vehicle].n++;
    });
    sum.b += tb; sum.a += ta; changes.push(tb ? ((ta - tb) / tb) * 100 : 0);
    sum.switched += shift.size * weight; sum.unfinished += (a.unfinished + b.unfinished) / (2 * trips.length); sum.squeezed += a.squeezed + b.squeezed;
    roadHours(net0, f0, a, -1, hours); roadHours(net1, f1, b, 1, hours);
    settled &&= a.settled && b.settled; gapBefore = Math.max(gapBefore, a.gap); gapAfter = Math.max(gapAfter, b.gap); rounds = Math.max(rounds, a.rounds, b.rounds);
    first ??= { before: scene(f0, a, trips), after: scene(f1, b, riders) };
  }
  const change = ((sum.a - sum.b) / sum.b) * 100, low = Math.min(...changes), high = Math.max(...changes), blocked = sum.blocked / sum.all;
  const verdict = blocked > 0.01 ? 'blocked' : !settled ? 'unsure' : change < -2 && high < 0 ? 'better' : change > 2 && low > 0 ? 'worse'
    : Math.abs(change) <= 2 && high - low < 6 ? 'same' : 'unsure';
  const roads = [...hours].map(([name, h]) => ({ name, hours: h / tests })).filter((r) => Math.abs(r.hours) >= 1).sort((p, q) => Math.abs(q.hours) - Math.abs(p.hours)).slice(0, 6);
  return { ...first!, report: {
    verdict, change, low, high, before: sum.b / sum.w / 60, after: sum.a / sum.w / 60, faster: sum.faster / sum.n, slower: sum.slower / sum.n, blocked,
    switched: Math.round(sum.switched / tests), byVehicle: by.filter((q) => q.n > 20).map((q) => ({ ...q, before: q.before / q.n / 60, after: q.after / q.n / 60 })),
    roads, walk: newWalk ? linkEnds(net0, net1) : [], settled, gapBefore, gapAfter, rounds, unfinished: sum.unfinished / tests, squeezed: sum.squeezed,
    trips: sum.all, tests, warnings: net1.warnings, cutOff: lost.slice(0, 200).map((n) => net1.xy[n] as [number, number]),
  } };
}

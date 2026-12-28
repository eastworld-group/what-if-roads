import { describe, expect, test } from 'vitest';
import type { Edit, Trip } from '../src/sim/types';
import { buildNetwork } from '../src/sim/network';
import { buildFlow, cutOff } from '../src/sim/junctions';
import { runQueues } from '../src/sim/queue';
import { assign } from '../src/sim/assign';
import { makeDemand } from '../src/sim/demand';
import { routes } from '../src/sim/router';
import { at, fakeMap } from './helpers';

const flowOf = (m: ReturnType<typeof fakeMap>, e: Edit[] = []) => { const net = buildNetwork(m, e); return { net, flow: buildFlow(net) }; };
const cars = (n: number, from: number, to: number, gap: number, vehicle = 0): Trip[] => Array.from({ length: n }, (_, i) => ({ from, to, depart: i * gap, vehicle, through: true, u: 0 }));
const free = (f: ReturnType<typeof buildFlow>, bins = 24) => { const L = f.links.length, t = new Float32Array(bins * L); for (let i = 0; i < t.length; i++) t[i] = f.free[i % L] + f.delay[i % L]; return { bins, t }; };
const cross = fakeMap([{ id: 1, pts: [[-1000, 0], [0, 0], [1000, 0]] }, { id: 2, pts: [[0, -1000], [0, 0], [0, 1000]] }]);

describe('editing', () => {
  const two = fakeMap([{ id: 1, pts: [[-500, 0], [500, 0]] }, { id: 2, pts: [[-500, 400], [500, 400]] }, { id: 3, pts: [[-500, 200], [500, 200]] }]);
  const add = (kind: 'road' | 'bridge'): Edit => ({ id: 1, type: 'add', kind, lanes: 2, speed: 40, pts: [{ p: at(0, 0), on: '1:0' }, { p: at(0, 400), on: '2:0' }] });
  test('a bridge joins only at its ends', () => {
    const { net } = flowOf(two, [add('bridge')]);
    expect(net.pieces.filter((p) => p.way === 3)).toHaveLength(1);
    expect(net.pieces.filter((p) => p.way === 1)).toHaveLength(2);
    expect(net.pieces.filter((p) => p.isNew)).toHaveLength(1);
  });
  test('a ground road makes a junction where it crosses', () => {
    const { net } = flowOf(two, [add('road')]);
    expect(net.pieces.filter((p) => p.way === 3)).toHaveLength(2);
    expect(net.pieces.filter((p) => p.isNew)).toHaveLength(2);
  });
  test('whole divided road turns one-way in one direction, even round a bend', () => {
    const m = fakeMap([
      { id: 1, name: 'Main', oneway: 1, pts: [[0, -900], [0, 0], [300, 600], [900, 900]] },
      { id: 2, name: 'Main', oneway: 1, pts: [[880, 915], [285, 615], [-15, 0], [-15, -900]] }]);
    const { net } = flowOf(m, [{ id: 1, type: 'oneway', target: 'road:Main', dir: 1 }]);
    for (const l of net.links) expect(net.xy[l.to][1]).toBeGreaterThan(net.xy[l.from][1]);
  });
  test('U-turn slot joins two sides of a divided road, and warns when there is no opposite side', () => {
    const m = fakeMap([{ id: 1, name: 'E', oneway: 1, pts: [[-900, 0], [900, 0]] }, { id: 2, name: 'E', oneway: 1, pts: [[900, 15], [-900, 15]] }]);
    const slot: Edit = { id: 1, type: 'uturn', at: { p: at(0, 0), on: '1:0' } };
    const { net, flow } = flowOf(m, [slot]);
    const r = routes(flow, free(flow), 0, [3], 0, 0).get(3);
    expect(r && r.time).toBeGreaterThan(r!.path.reduce((s, l) => s + flow.free[l], 0));
    expect(net.links.filter((l) => l.uturn)).toHaveLength(2);
    expect(buildNetwork(m, [{ id: 2, type: 'oneway', target: 'road:E', dir: 1 }, slot]).warnings.join()).toContain('no opposite lanes');
  });
  test('closing a road warns about places cut off; limits apply per vehicle', () => {
    const before = flowOf(cross).flow;
    expect(cutOff(before, flowOf(cross, [{ id: 1, type: 'close', target: '1:1' }]).flow)).toHaveLength(1);
    const lim = flowOf(cross, [{ id: 1, type: 'limit', target: '1:1', mask: 1 }]).flow;
    expect(routes(lim, free(lim), 0, [2], 0, 0).size).toBe(1);
    expect(routes(lim, free(lim), 0, [2], 0, 3).size).toBe(0);
  });
});

describe('queues', () => {
  test('a lone car takes the free travel time', () => {
    const { flow } = flowOf(cross), trips = cars(1, 0, 2, 1), r = routes(flow, free(flow), 0, [2], 0, 0).get(2)!;
    const out = runQueues(flow, trips, [r.path], 1, 24);
    expect(out.tripTime[0]).toBeCloseTo(r.time, 3);
  });
  test('everyone arrives, and a bottleneck passes no more than its capacity', () => {
    const m = fakeMap([{ id: 1, lanes: 8, pts: [[-1500, 0], [0, 0]] }, { id: 2, lanes: 2, pts: [[0, 0], [1000, 0]] }]);
    const { flow } = flowOf(m), trips = cars(1200, 0, 2, 1), p = routes(flow, free(flow), 0, [2], 0, 0).get(2)!.path;
    const out = runQueues(flow, trips, trips.map(() => p), 1, 24);
    expect(out.unfinished).toBe(0);
    const ends = trips.map((t, i) => t.depart + out.tripTime[i]).sort((a, b) => a - b);
    expect(1199 / ((ends[1199] - ends[0]) / 3600)).toBeLessThanOrEqual(flow.capacity[p[1]] * 1.01);
    // The jam fills the small road, then backs up into the big one.
    expect(out.peakQueue[p[0]]).toBeGreaterThan(0.5);
  });
});

describe('route choice', () => {
  const loop = { id: 2, lanes: 2, pts: [[0, 0], [0, 500], [1000, 500], [1000, 0]] as [number, number][] };
  const main = [{ id: 1, lanes: 6, pts: [[-1000, 0], [0, 0]] as [number, number][] }, { id: 3, lanes: 2, pts: [[0, 0], [1000, 0]] as [number, number][] }, { id: 4, lanes: 6, pts: [[1000, 0], [1900, 0]] as [number, number][] }];
  const mean = (a: Float64Array) => a.reduce((x, y) => x + y, 0) / a.length;
  test('drivers spread to a second road, travel times settle, and it helps', () => {
    const trips = cars(2000, 0, 3, 1.5), one = flowOf(fakeMap(main)).flow, two = flowOf(fakeMap([...main, loop])).flow;
    const a = assign(one, trips.map((t) => ({ ...t, to: 3 })), 1, 36, 1), b = assign(two, trips, 1, 36, 1);
    expect(b.settled).toBe(true);
    expect(new Set(b.paths.map((p) => p!.join())).size).toBeGreaterThan(1);
    expect(mean(b.tripTime)).toBeLessThan(mean(a.tripTime) * 0.8);
  });
  test('same trips and no change give exactly the same answer', () => {
    const { net, flow } = flowOf(cross), d = makeDemand(cross, net, flow, { seed: 3, busy: 1, maxTrips: 800, hours: 1 });
    expect(assign(flow, d.trips, d.weight, 24, 1).tripTime).toEqual(assign(flowOf(cross, []).flow, d.trips, d.weight, 24, 1).tripTime);
  });
  test('demand includes through and local trips', () => {
    const big = fakeMap([{ id: 1, pts: [[-2000, 0], [-700, 0], [0, 0], [700, 0], [2000, 0]] }, { id: 2, pts: [[-700, 0], [-700, 600], [0, 600], [0, 0]], cls: 'residential' }, { id: 3, pts: [[0, 600], [700, 600], [700, 0]], cls: 'residential' }]);
    const { net, flow } = flowOf(big), d = makeDemand(big, net, flow, { seed: 1, busy: 1, maxTrips: 1000, hours: 1 });
    expect(d.trips.some((t) => t.through)).toBe(true);
    expect(d.trips.some((t) => !t.through)).toBe(true);
  });
});

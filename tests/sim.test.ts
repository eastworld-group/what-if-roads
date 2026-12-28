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

describe('bigger building tools', () => {
  const rows = fakeMap([{ id: 1, pts: [[-900, 0], [900, 0]] }, { id: 2, pts: [[-900, 300], [900, 300]] }, { id: 3, pts: [[-900, -300], [900, -300]] }]);
  const pts = (...l: [number, number, string?][]) => l.map(([x, y, on]) => ({ p: at(x, y), on }));
  const tall = (kind: 'skyway' | 'tunnel'): Edit => ({ id: 1, type: 'add', kind, lanes: 4, speed: 80, pts: pts([0, 300, '2:0'], [0, -300, '3:0']) });
  test('a skyway and a tunnel pass a road without joining it', () => {
    for (const kind of ['skyway', 'tunnel'] as const) {
      const { net } = flowOf(rows, [tall(kind)]);
      expect(net.pieces.filter((p) => p.way === 1)).toHaveLength(1);
      expect(net.pieces.find((p) => p.isNew)).toMatchObject({ tunnel: kind === 'tunnel', bridge: kind === 'skyway' });
    }
  });
  test('a ramp joins a skyway partway along, one way only; a street cannot', () => {
    const ramp: Edit = { id: 2, type: 'add', kind: 'ramp', lanes: 1, speed: 40, oneway: true, pts: pts([400, 0, '1:0'], [0, 60, 'n1']) };
    const { net, flow } = flowOf(rows, [tall('skyway'), ramp]);
    expect(net.pieces.filter((p) => p.key === 'n1')).toHaveLength(2);
    expect(routes(flow, free(flow), 0, [2], 0, 0).size).toBe(1);  // up the ramp, then to the top road
    expect(routes(flow, free(flow), 2, [0], 0, 0).size).toBe(0);  // not back down it
    const street = flowOf(rows, [tall('skyway'), { ...ramp, kind: 'road', oneway: false }]);
    expect(street.net.pieces.filter((p) => p.key === 'n1')).toHaveLength(1);
    expect(street.net.warnings.join()).toContain('not joined');
  });
  test('blocking one spot stops cars there but leaves both sides usable', () => {
    const { net, flow } = flowOf(rows, [{ id: 1, type: 'block', at: { p: at(100, 0), on: '1:0' } }]);
    expect(net.pieces.filter((p) => p.closed)).toHaveLength(1);
    expect(net.links.filter((l) => net.pieces[l.piece].way === 1)).toHaveLength(4);
    expect(routes(flow, free(flow), 0, [1], 0, 0).size).toBe(0);
  });
  test('turn ban, speed, and adding or removing a traffic light', () => {
    const banned = flowOf(cross, [{ id: 1, type: 'ban', from: '1:0', to: '2:1' }]).flow;
    expect(routes(banned, free(banned), 0, [4], 0, 0).get(4)?.path.length ?? 9).toBeGreaterThan(2);
    expect(buildNetwork(cross, [{ id: 1, type: 'speed', target: '1:0', speed: 20 }]).pieces.find((p) => p.key === '1:0')!.speed).toBe(20);
    const lit = buildNetwork(cross, [{ id: 1, type: 'light', on: true, at: { p: at(5, 0), on: '1:1' } }]);
    expect([...lit.signal]).toEqual([1]);
    expect(buildNetwork({ ...cross, signals: [1] }, [{ id: 1, type: 'light', on: false, at: { p: at(5, 0) } }]).signal.size).toBe(0);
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
  test('a big junction stops a driver once, not at every light inside it', () => {
    const m = fakeMap([{ id: 1, name: 'A', cls: 'primary', lanes: 4, oneway: 1, pts: [[-900, 0], [0, 0], [20, 0], [900, 0]] }, { id: 2, name: 'B', cls: 'primary', lanes: 4, oneway: 1, pts: [[0, -900], [0, 0], [0, 900]] }, { id: 3, name: 'B', cls: 'primary', lanes: 4, oneway: 1, pts: [[20, 900], [20, 0], [20, -900]] }]);
    const net0 = buildNetwork(m); for (const at of [[0, 0], [20, 0]]) m.signals.push(m.nodes.findIndex((n) => { const p = net0.proj.to(n); return Math.hypot(p[0] - at[0], p[1] - at[1]) < 1; })); const { net, flow } = flowOf(m), short = flow.links.findIndex((l) => l.len < 25), first = flow.links.findIndex((l) => l.to === flow.links[short].from && net.pieces[l.piece].name === 'A');
    expect(flow.delay[first]).toBeGreaterThan(5); expect(flow.delay[short]).toBe(0); expect(flow.capacity[short]).toBeGreaterThan(flow.capacity[first] * 1.5);
  });
  test('demand includes through and local trips', () => {
    const big = fakeMap([{ id: 1, pts: [[-2000, 0], [-700, 0], [0, 0], [700, 0], [2000, 0]] }, { id: 2, pts: [[-700, 0], [-700, 600], [0, 600], [0, 0]], cls: 'residential' }, { id: 3, pts: [[0, 600], [700, 600], [700, 0]], cls: 'residential' }]);
    const { net, flow } = flowOf(big), d = makeDemand(big, net, flow, { seed: 1, busy: 1, maxTrips: 1000, hours: 1 });
    expect(d.trips.some((t) => t.through)).toBe(true);
    expect(d.trips.some((t) => !t.through)).toBe(true);
  });
});

describe('realistic building', () => {
  const divided = fakeMap([{ id: 1, name: 'C5', oneway: 1, pts: [[-900, 0], [900, 0]] }, { id: 2, name: 'C5', oneway: 1, pts: [[900, 20], [-900, 20]] }, { id: 3, pts: [[-900, 800], [900, 800]] }]);
  test('a new bridge joins both sides of a divided road', () => {
    const { flow } = flowOf(divided, [{ id: 1, type: 'add', kind: 'bridge', lanes: 2, speed: 50, pts: [{ p: at(0, 800), on: '3:0' }, { p: at(0, 0), on: '1:0' }] }]);
    expect(routes(flow, free(flow), 4, [1, 3], 0, 0).size).toBe(2);
  });
  test('curved roads keep their ends and joints', () => {
    const { net } = flowOf(divided, [{ id: 1, type: 'add', kind: 'skyway', curve: true, lanes: 4, speed: 60, pts: [{ p: at(-400, 800), on: '3:0' }, { p: at(0, 500) }, { p: at(300, 0), on: '1:0' }] }]);
    const n = net.pieces.filter((p) => p.key === 'n1'); expect(n).toHaveLength(1); expect(n[0].line.length).toBeGreaterThan(20);
  });
});

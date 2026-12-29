import { describe, expect, test } from 'vitest';
import { buildNetwork } from '../src/sim/network';
import { buildFlow } from '../src/sim/junctions';
import { compare } from '../src/sim/compare';
import { makeDemand } from '../src/sim/demand';
import { modeShift } from '../src/sim/active';
import { projects } from '../src/project';
import { across } from '../src/turns';
import { at, fakeMap } from './helpers';
import type { Edit } from '../src/sim/types';

// Two banks of a river, joined only by a far bridge.
const banks = fakeMap([{ id: 1, name: 'South Street', cls: 'secondary', lanes: 4, pts: [[-1500, 0], [-500, 0], [500, 0], [1500, 0]] }, { id: 2, name: 'North Street', cls: 'secondary', lanes: 4, pts: [[-1500, 400], [-500, 400], [500, 400], [1500, 400]] }, { id: 3, name: 'Far Bridge', cls: 'secondary', pts: [[1500, 0], [1500, 400]] }, { id: 4, name: 'Bank Lane', cls: 'residential', pts: [[-500, 0], [-500, -200]] }, { id: 6, name: 'Hill Lane', cls: 'residential', pts: [[-500, 400], [-500, 600]] }]);
const bridge: Edit = { id: 5, type: 'add', kind: 'bridge', lanes: 2, speed: 50, pts: [{ p: at(-500, 0), on: '1:0' }, { p: at(-500, 400), on: '2:0' }] };

describe('a report about one project', () => {
  const r = compare(banks, [bridge], { busy: 0.3, maxTrips: 600 }), was = buildNetwork(banks), now = buildNetwork(banks, [bridge]);
  test('says what the bridge joins and who uses it', () => {
    const [p] = projects([bridge], { net: was, scene: r.before }, { net: now, scene: r.after }, buildFlow(now).capacity); expect(p.joins).toEqual(['South Street', 'North Street']); expect(p.metres).toBeGreaterThan(380); expect(p.cars).toBeGreaterThan(0); expect(p.kmh).toBeGreaterThan(5);
    const u = r.report.mine[5]; expect(u.count).toBeCloseTo(r.report.users!.count, -1); expect(u.after).toBeLessThan(u.before); expect(u.by.reduce((a, b) => a + b, 0)).toBeCloseTo(u.count, 3); expect(p.near.every((q) => q.name !== 'New bridge')).toBe(true);
  });
  test('a changed road is held against itself, and changes to the whole map have no project of their own', () => {
    const e: Edit = { id: 6, type: 'lanes', target: 'road:South Street', lanes: 2 }, q = compare(banks, [e], { busy: 0.3, maxTrips: 600, tests: 1 }), net = buildNetwork(banks, [e]);
    const [p] = projects([e], { net: was, scene: q.before }, { net, scene: q.after }, buildFlow(net).capacity); expect(p.road!.name).toBe('South Street'); expect(p.road!.before).toBeGreaterThan(0); expect(projects([{ id: 1, type: 'coding', rule: 'none' }], { net: was, scene: q.before }, { net, scene: q.after }, [])).toEqual([]);
  });
});

describe('easy U-turns', () => {
  const n = buildNetwork(fakeMap([{ id: 1, name: 'E', oneway: 1, pts: [[-500, 0], [500, 0]] }, { id: 2, name: 'E', oneway: 1, pts: [[500, 20], [-500, 20]] }, { id: 3, name: 'Alone', oneway: 1, pts: [[-500, 300], [500, 300]] }, { id: 4, name: 'Both', pts: [[-500, 600], [500, 600]] }])), on = (name: string) => n.pieces.find((p) => p.name === name)!;
  const here = (x: number, y: number) => n.proj.to(at(x, y));
  test('finds the other side of a divided road, and passes over a one-way street', () => {
    const to = across(n, on('E'), here(100, 0))!; expect(Math.hypot(to[0] - here(100, 20)[0], to[1] - here(100, 20)[1])).toBeLessThan(1); expect(across(n, on('Alone'), here(0, 300))).toBeNull(); expect(across(n, on('Both'), here(0, 600))).not.toBeNull();
  });
  test('every place it offers really makes a U-turn', () => { const p = on('E'); expect(buildNetwork(fakeMap([{ id: 1, name: 'E', oneway: 1, pts: [[-500, 0], [500, 0]] }, { id: 2, name: 'E', oneway: 1, pts: [[500, 20], [-500, 20]] }]), [{ id: 9, type: 'uturn', at: { p: at(100, 0), on: p.key } }]).warnings).toEqual([]); });
});

describe('roads that only cut a corner of the map', () => {
  test('their cars drive on and do not flood the streets', () => {
    const m = fakeMap([{ id: 1, name: 'Corner Road', cls: 'primary', lanes: 6, pts: [[-2000, 1500], [-1500, 2000]] }, { id: 2, name: 'Main', cls: 'primary', lanes: 4, pts: [[-2000, 0], [0, 0], [2000, 0]] }, { id: 3, name: 'Cross', cls: 'primary', pts: [[0, -2000], [0, 0], [0, 2000]] }]), net = buildNetwork(m), flow = buildFlow(net);
    const { trips } = makeDemand(m, net, flow, { seed: 1, busy: 0.7, maxTrips: 2000, hours: 1 }), ends = net.pieces.filter((p) => p.name === 'Corner Road').flatMap((p) => [p.a, p.b]), from = trips.filter((t) => ends.includes(t.from));
    expect(from.length).toBeGreaterThan(100); expect(from.filter((t) => ends.includes(t.to)).length / from.length).toBeGreaterThan(0.8);
  });
});

test('people switch to walking only when a new link makes it quicker', () => {
  const path: Edit = { id: 5, type: 'add', kind: 'path', lanes: 1, speed: 20, pts: [{ p: at(-500, 0), on: '1:0' }, { p: at(-500, 400), on: '2:0' }] }, a = buildNetwork(banks), b = buildNetwork(banks, [path]), node = (x: number, y: number) => { const q = a.proj.to(at(x, y)); return a.xy.findIndex((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1); };
  const trip = (from: number, to: number, u: number) => ({ from, to, depart: 0, vehicle: 0, through: false, u }), trips = [trip(node(-500, 0), node(-500, 400), 0.01), trip(node(-500, 0), node(1500, 0), 0.01), trip(node(-500, 0), node(-500, 400), 0.99)];
  expect([...modeShift(a, b, trips, new Float64Array([900, 900, 900])).keys()]).toEqual([0]);
});

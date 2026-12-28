import { describe, expect, test } from 'vitest';
import { buildNetwork } from '../src/sim/network';
import { openings, sameSide, turnsOff } from '../src/turns';
import { PLACES, inside } from '../src/places';
import { at, fakeMap } from './helpers';
import { bit, type Edit } from '../src/sim/types';
import { decodeIdea, encodeIdea } from '../src/share';

describe('turns', () => {
  const cross = buildNetwork(fakeMap([{ id: 1, name: 'Main', oneway: 1, pts: [[-500, 0], [0, 0], [500, 0]] }, { id: 2, name: 'Side', pts: [[0, -500], [0, 0], [0, 500]] }]));
  test('right is right and left is left', () => {
    const from = cross.pieces.filter((p) => p.name === 'Main'); expect(turnsOff(cross, from, 'right')).toEqual([['1:0', '2:0']]); expect(turnsOff(cross, from, 'left')).toEqual([['1:0', '2:1']]);
    expect(turnsOff(cross, from, 'right', (p) => p.name === 'Elsewhere')).toEqual([]);
  });
  test('a turn by a slip road counts too', () => {
    const n = buildNetwork(fakeMap([{ id: 1, name: 'Main', oneway: 1, pts: [[-500, 0], [-60, 0], [500, 0]] }, { id: 2, cls: 'primary_link', oneway: 1, pts: [[-60, 0], [0, -60]] }, { id: 3, name: 'Side', oneway: 1, pts: [[0, 300], [0, -60], [0, -500]] }]));
    expect(turnsOff(n, n.pieces.filter((p) => p.name === 'Main'), 'right', (p) => p.name === 'Side')).toEqual([['1:0', '2:0']]);
  });
  test('finds openings where drivers turn back on a divided road, and nothing else', () => {
    const n = buildNetwork(fakeMap([{ id: 1, name: 'E', oneway: 1, pts: [[-500, 0], [0, 0], [500, 0]] }, { id: 2, name: 'E', oneway: 1, pts: [[500, 20], [0, 20], [-500, 20]] }, { id: 3, cls: 'trunk_link', oneway: 1, pts: [[0, 0], [0, 20]] }, { id: 4, name: 'Side', pts: [[500, 0], [500, -300]] }]));
    expect(openings(n).map((o) => [o.piece.key, o.road])).toEqual([['3:0', 'E']]);
  });
  test('San Juan has an outline', () => { const p = PLACES.find((q) => q.name === 'San Juan')!; expect(inside(p.rings, [121.0355, 14.6019])).toBe(true); expect(inside(p.rings, [121.0244, 14.5547])).toBe(false); });
});

describe('more building tools', () => {
  const cross = fakeMap([{ id: 1, name: 'East', cls: 'primary', lanes: 4, pts: [[-900, 0], [0, 0], [900, 0]] }, { id: 2, name: 'North', cls: 'secondary', lanes: 4, pts: [[0, -900], [0, 0], [0, 900]] }]), O = { p: at(0, 0) };
  test('a roundabout is a one-way ring that every arm can still cross', () => {
    const net = buildNetwork(cross, [{ id: 7, type: 'roundabout', at: O, size: 20 }]); expect(net.warnings).toEqual([]); expect(net.rounds).toHaveLength(1);
    const ring = net.pieces.filter((p) => p.key === 'r7'); expect(ring).toHaveLength(4); expect(ring.every((p) => p.dir === 1)).toBe(true); for (const p of ring) expect(ring.filter((q) => q.a === p.b)).toHaveLength(1);
    const next = new Map<number, number[]>(); for (const l of net.links) (next.get(l.from) ?? next.set(l.from, []).get(l.from)!).push(l.to);
    for (const from of [0, 2, 3]) { const seen = new Set([from]), todo = [from]; while (todo.length) for (const n of next.get(todo.pop()!) ?? []) if (!seen.has(n)) { seen.add(n); todo.push(n); } expect(seen.size).toBe(new Set(net.links.flatMap((l) => [l.from, l.to])).size); }
    // Traffic keeps to the right, so the ring turns to the left all the way round.
    const [a, b] = [net.xy[ring[0].a], net.xy[ring[0].b]], c = net.rounds[0].at; expect((a[0] - c[0]) * (b[1] - c[1]) - (a[1] - c[1]) * (b[0] - c[0])).toBeGreaterThan(0);
  });
  test('a roundabout away from a junction is refused', () => { const net = buildNetwork(cross, [{ id: 7, type: 'roundabout', at: { p: at(500, 0) }, size: 20 }]); expect(net.rounds).toHaveLength(0); expect(net.warnings).toHaveLength(1); });
  test('a bus lane takes one lane each way from everyone else', () => {
    const net = buildNetwork(cross, [{ id: 8, type: 'buslane', target: 'road:East' }]), lane = net.pieces.filter((p) => p.bus), rest = net.pieces.filter((p) => p.name === 'East' && !p.bus); expect(lane.length).toBe(rest.length);
    expect(lane.every((p) => p.lanes === 2 && p.mask === (bit('bus') | bit('jeepney')))).toBe(true); expect(rest.every((p) => p.lanes === 2 && !(p.mask & bit('bus')) && !!(p.mask & bit('car')))).toBe(true);
    expect(buildNetwork(fakeMap([{ id: 1, name: 'Thin', lanes: 2, pts: [[-900, 0], [900, 0]] }]), [{ id: 8, type: 'buslane', target: 'road:Thin' }]).warnings).toHaveLength(1);
  });
  test('they survive a share link', () => { const edits: Edit[] = [{ id: 1, type: 'roundabout', at: { p: [121.04, 14.55] }, size: 20 }, { id: 2, type: 'buslane', target: 'road:EDSA' }, { id: 3, type: 'add', kind: 'tunnel', as: 'underpass', lanes: 2, speed: 40, pts: [{ p: [121.04, 14.55] }, { p: [121.041, 14.55] }], oneway: false }]; expect(decodeIdea(encodeIdea({ area: 'mckinley', edits }))?.edits).toEqual(edits); });
});

describe('a road drawn along one side of a divided road', () => {
  const m = fakeMap([{ id: 1, name: 'EDSA', cls: 'trunk', oneway: 1, lanes: 4, pts: [[-900, 0], [0, 0], [900, 0]] }, { id: 2, name: 'EDSA', cls: 'trunk', oneway: 1, lanes: 4, pts: [[900, 25], [0, 25], [-900, 25]] }, { id: 3, name: 'Cross', cls: 'primary', lanes: 4, pts: [[0, -900], [0, 0], [0, 25], [0, 900]] }]), net = buildNetwork(m);
  const on = (x: number, y: number) => ({ p: at(x, y), on: net.pieces.find((p) => p.name === 'EDSA' && Math.abs(p.line[0][1] - net.proj.to(at(x, y))[1]) < 3 && (p.line[0][0] - net.proj.to(at(x, y))[0]) * (p.line[p.line.length - 1][0] - net.proj.to(at(x, y))[0]) < 0)!.key });
  test('it follows that side, whichever way it was drawn', () => { expect(sameSide(net, [on(-300, 0), on(300, 0)])).toBe(1); expect(sameSide(net, [on(300, 0), on(-300, 0)])).toBe(-1); expect(sameSide(net, [on(300, 25), on(-300, 25)])).toBe(1); expect(sameSide(net, [on(-300, 0), on(300, 25)])).toBe(0); });
  test('it never touches the other side', () => {
    const e: Edit = { id: 5, type: 'add', kind: 'tunnel', as: 'underpass', lanes: 2, speed: 40, oneway: true, pts: [on(-300, 0), on(300, 0)] }, after = buildNetwork(m, [e]); expect(after.pieces.some((p) => p.key === 'j5')).toBe(false); const u = after.pieces.filter((p) => p.key === 'n5'); expect(u).toHaveLength(1); expect(u[0].dir).toBe(1);
    expect(buildNetwork(m, [{ ...e, oneway: false }]).pieces.some((p) => p.key === 'j5')).toBe(true);
  });
  test('drivers can turn back beyond the edge of the map', () => { const edge = buildNetwork(fakeMap([{ id: 1, name: 'EDSA', cls: 'trunk', oneway: 1, lanes: 4, pts: [[-900, 0], [900, 0]] }, { id: 2, name: 'EDSA', cls: 'trunk', oneway: 1, lanes: 4, pts: [[900, 25], [-900, 25]] }], 900)); expect(edge.pieces.filter((p) => p.far)).toHaveLength(2); expect(edge.links.filter((l) => l.uturn).every((l) => l.len === 2400)).toBe(true); });
});

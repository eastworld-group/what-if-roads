import { describe, expect, test } from 'vitest';
import { fakeMap } from './helpers';
import { buildNetwork } from '../src/sim/network';
import { buildFlow } from '../src/sim/junctions';
import { compare } from '../src/sim/compare';
import { decodeIdea, encodeIdea } from '../src/share';
import type { Edit } from '../src/sim/types';

const grid = () => fakeMap([...[-600, 0, 600].map((y, i) => ({ id: (i + 1) * 1000, name: `Row ${i}`, lanes: 4, pts: [-1980, -600, 0, 600, 1980].map((x): [number, number] => [x, y]) })), ...[-600, 0, 600].map((x, i) => ({ id: (i + 4) * 1000, name: `Column ${i}`, lanes: 4, pts: [-1980, -600, 0, 600, 1980].map((y): [number, number] => [x, y]) }))]);
const room = (m: ReturnType<typeof grid>, name: string, edits: Edit[] = []) => { const n = buildNetwork(m, edits), f = buildFlow(n); return Math.max(...f.links.flatMap((l, i) => (n.pieces[l.piece].name === name ? [f.capacity[i]] : []))); };

describe('jeepneys, lights and number coding', () => {
  test('stopping jeepneys take room, and loading bays give it back', () => {
    const plain = grid(), busy = { ...plain, jeeps: new Map([['2', 12]]) }, bays: Edit[] = [{ id: 1, type: 'bays', target: 'road:Row 1' }];
    expect(room(busy, 'Row 1')).toBeLessThan(room(plain, 'Row 1')); expect(room(busy, 'Row 1', bays)).toBe(room(plain, 'Row 1')); expect(room(busy, 'Row 2')).toBe(room(plain, 'Row 2'));
    expect(buildNetwork(plain, bays).warnings.join()).toContain('No jeepney route');
  });
  test('more green for one road leaves less for the roads that cross it', () => {
    const m = { ...grid(), signals: [grid().nodes.findIndex((_, i) => i === 7)] }, n = buildNetwork(m), at = [...n.signal][0], names = [...new Set(n.pieces.filter((p) => p.a === at || p.b === at).map((p) => p.name!))]; expect(names).toHaveLength(2);
    const into = (edits: Edit[], name: string) => { const k = buildNetwork(m, edits), f = buildFlow(k); return Math.max(...f.links.flatMap((l, i) => (l.to === at && k.pieces[l.piece].name === name ? [f.capacity[i]] : []))); }, more: Edit[] = [{ id: 1, type: 'green', target: `road:${names[0]}` }];
    expect(into(more, names[0])).toBeGreaterThan(into([], names[0])); expect(into(more, names[1])).toBeLessThan(into([], names[1]));
  });
  test('a light timer moves green time from one road to the other, and long rounds mean longer waits', () => {
    const m = { ...grid(), signals: [7] }, n = buildNetwork(m), at = [...n.signal][0], names = [...new Set(n.pieces.filter((p) => p.a === at || p.b === at).map((p) => p.name!))], spot = { p: n.proj.from(n.xy[at]) };
    const look = (main: number, side: number) => { const k = buildNetwork(m, [{ id: 1, type: 'timer', at: spot, main, side, road: names[0] }]), f = buildFlow(k); return names.map((name) => { const i = f.links.findIndex((l) => l.to === at && k.pieces[l.piece].name === name); return { room: f.capacity[i], wait: f.delay[i] }; }); };
    const [a, b] = look(60, 20), [c, d] = look(20, 60), [e] = look(120, 120), [g] = look(40, 40); expect(a.room).toBeGreaterThan(c.room); expect(b.room).toBeLessThan(d.room); expect(e.wait).toBeGreaterThan(g.wait); expect(e.room).toBeGreaterThan(g.room);
    expect(buildNetwork(grid(), [{ id: 1, type: 'timer', at: spot, main: 60, side: 20, road: null }]).warnings.join()).toContain('no traffic light');
  });
  test('odd-even coding takes cars off the road, and lifting coding adds some', () => {
    const o = { busy: 0.5, tests: 1, maxTrips: 1500 }, strict = compare(grid(), [{ id: 1, type: 'coding', rule: 'strict' }], o).report, none = compare(grid(), [{ id: 1, type: 'coding', rule: 'none' }], o).report;
    expect(strict.coded).toBeGreaterThan(0); expect(none.coded).toBeLessThan(0); expect(strict.blocked).toBe(0); expect(none.blocked).toBe(0); expect(strict.after).toBeLessThanOrEqual(none.after);
  });
  test('they survive a share link', () => { const edits: Edit[] = [{ id: 1, type: 'coding', rule: 'none' }, { id: 2, type: 'bays', target: 'road:X' }, { id: 3, type: 'green', target: 'road:X' }, { id: 4, type: 'timer', at: { p: [121.02, 14.55] }, main: 60, side: 25, road: 'X' }]; expect(decodeIdea(encodeIdea({ area: 'makati', edits }))!.edits).toEqual(edits); });
});

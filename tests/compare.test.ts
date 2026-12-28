import { expect, test } from 'vitest';
import type { Edit } from '../src/sim/types';
import { compare } from '../src/sim/compare';
import { decodeIdea, encodeIdea } from '../src/share';
import { at, fakeMap } from './helpers';

// Two towns either side of a river, with one road bridge far to the west. Made-up shapes.
const rows = (id: number, y: number) => ({ id, name: `Row ${y}`, cls: 'tertiary', pts: [-2000, -1000, 0, 1000, 2000].map((x) => [x, y] as [number, number]) });
const cols = (id: number, x: number, ys: number[]) => ({ id, cls: 'residential', pts: ys.map((y) => [x, y] as [number, number]) });
const town = fakeMap([rows(1, 300), rows(2, 900), rows(3, -300), rows(4, -900), cols(5, 0, [300, 900]), cols(6, 1000, [300, 900]), cols(7, 0, [-300, -900]), cols(8, 1000, [-300, -900]),
  { id: 9, name: 'Old Bridge', cls: 'tertiary', bridge: true, pts: [[-1000, 300], [-1000, -300]] }]);
const bridge = (kind: 'path' | 'bridge'): Edit[] => [{ id: 1, type: 'add', kind, lanes: 4, speed: 40, pts: [{ p: at(1000, 300), on: '1:3' }, { p: at(1000, -300), on: '3:3' }] }];

test('no change means no difference', () => {
  const { report } = compare(town, [], { busy: 1, tests: 1, maxTrips: 1500 });
  expect(report.change).toBe(0); expect(report.faster + report.slower + report.blocked).toBe(0);
});
test('a second road bridge shortens trips', () => {
  const { report, after } = compare(town, bridge('bridge'), { busy: 1, tests: 2, maxTrips: 1500 });
  expect(report.change).toBeLessThan(-2);
  expect(after.moving.length).toBeGreaterThan(0);
});
test('a walking bridge moves some short trips off the road and never carries cars', () => {
  const { report, after } = compare(town, bridge('path'), { busy: 1, tests: 1, maxTrips: 3000 });
  expect(report.walk[0].before!).toBeGreaterThan(report.walk[0].after * 3);
  expect(report.walk[0].near === undefined || report.walk[0].near.walk[1] >= report.walk[0].near.walk[0]).toBe(true);
  expect(report.switched).toBeGreaterThan(0);
  expect(after.links.length).toBeGreaterThan(0);
});
test('closing the only bridge is reported as cutting people off', () => {
  const { report } = compare(town, [{ id: 1, type: 'close', target: '9:0' }], { busy: 1, tests: 1, maxTrips: 1500 });
  expect(report.verdict).toBe('blocked'); expect(report.cutOff.length).toBeGreaterThan(0);
});
test('share links survive a round trip and reject rubbish', () => {
  const edits: Edit[] = [...bridge('path'), { id: 2, type: 'oneway', target: 'road:Peñafrancia St', dir: -1 }];
  const back = decodeIdea(encodeIdea({ area: 'made-up', edits }))!;
  expect(back.edits[1]).toEqual(edits[1]); expect(back.edits[0]).toMatchObject({ kind: 'path' });
  expect(decodeIdea('nonsense')).toBeNull();
  expect(decodeIdea(btoa(JSON.stringify([1, 'x', null, [{ id: 1, type: 'evil' }]])))).toBeNull();
});

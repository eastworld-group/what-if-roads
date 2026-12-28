import { describe, expect, test } from 'vitest';
import { buildNetwork } from '../src/sim/network';
import { openings, turnsOff } from '../src/turns';
import { PLACES, inside } from '../src/places';
import { fakeMap } from './helpers';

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

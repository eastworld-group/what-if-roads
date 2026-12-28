import { describe, expect, test } from 'vitest';
import { buildNetwork } from '../src/sim/network';
import { heightOf, lifts } from '../src/ui/lift';
import { fakeMap } from './helpers';

describe('heights of existing bridges', () => {
  const m = fakeMap([
    { id: 1, pts: [[-900, 0], [-300, 0]] }, { id: 2, bridge: true, pts: [[-300, 0], [0, 0]] }, { id: 3, bridge: true, pts: [[0, 0], [300, 0]] }, { id: 4, pts: [[300, 0], [900, 0]] },
    { id: 5, bridge: true, pts: [[0, 0], [0, 200]] }, { id: 6, pts: [[0, 200], [0, 500]] }, { id: 7, bridge: true, pts: [[700, 400], [712, 400]] }]);
  const up = lifts(buildNetwork(m).pieces);
  test('a bridge starts and ends at street level and is high enough to drive under in the middle', () => {
    expect(up.get('2:0')!.up(0)).toBeLessThan(0.5); expect(up.get('3:0')!.up(300)).toBeLessThan(0.5); expect(up.get('5:0')!.up(200)).toBeLessThan(0.5); expect(up.get('2:0')!.up(280)).toBeGreaterThan(5);
  });
  test('parts that join meet at the same height, without a step', () => {
    const [a, b, c] = [up.get('2:0')!.up(300), up.get('3:0')!.up(0), up.get('5:0')!.up(0)]; expect(a).toBeCloseTo(b, 5); expect(a).toBeCloseTo(c, 5);
    for (const l of up.values()) for (let s = 0; s < l.total; s += 1) expect(Math.abs(l.up(s + 1) - l.up(s))).toBeLessThan(0.45);
  });
  test('a very short bridge stays low, and roads on the ground have no height', () => { expect(up.get('7:0')!.up(6)).toBeLessThan(3); expect(up.has('1:0')).toBe(false); });
  test('a new bridge joined to a raised road starts at its height', () => { expect(heightOf('bridge', 400, [6, 0])(0)).toBeCloseTo(6); expect(heightOf('ramp', 200, [0, 9])(200)).toBeCloseTo(9); });
});

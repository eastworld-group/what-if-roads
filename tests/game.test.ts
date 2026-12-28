import { describe, expect, test } from 'vitest';
import { fakeMap } from './helpers';
import { buildNetwork } from '../src/sim/network';
import { START, INCOME, busier, goals, mark, money, newGame, price, support } from '../src/game';
import type { Edit } from '../src/sim/types';

const net = buildNetwork(fakeMap([{ id: 1, name: 'Main', lanes: 2, pts: [[-1000, 0], [0, 0], [1000, 0]] }, { id: 2, name: 'Side', pts: [[0, -500], [0, 0]] }]));
const wider: Edit = { id: 1, type: 'lanes', target: 'road:Main', lanes: 4 };
describe('the city game', () => {
  test('longer and higher roads cost more', () => {
    expect(price(wider, net)).toBeCloseTo(2 * 2 * 120, 0); const road = (kind: 'road' | 'tunnel', x: number): Edit => ({ id: 2, type: 'add', kind, lanes: 2, speed: 40, pts: [{ p: net.proj.from([0, 0]) }, { p: net.proj.from([x, 0]) }] });
    expect(price(road('road', 1000), net)).toBeCloseTo(120, 0); expect(price(road('tunnel', 1000), net)).toBeGreaterThan(price(road('road', 1000), net) * 5);
  });
  test('money goes down once, and comes in every year', () => {
    const g = newGame('makati'), left = money(g, [wider], net, 10, 0); expect(left).toBeCloseTo(START - 480 - 60, 0);
    const next = { ...g, year: g.year + 1, paid: START - left, built: [wider] }; expect(money(next, [wider], net, 10, 10)).toBeCloseTo(left + INCOME, 0); expect(money(next, [], net, 10, 10)).toBeCloseTo(left + INCOME, 0); // no refund for what was built in an earlier year
  });
  test('people like shorter trips and dislike losing homes', () => {
    expect(support([], net, 0, 0).score).toBe(70); expect(support([], net, 0, -10).score).toBe(85); expect(support([], net, 200, -10).score).toBeLessThan(60); expect(support([{ id: 3, type: 'coding', rule: 'strict' }], net, 0, -24).score).toBeLessThan(60);
  });
  test('marks follow the goals', () => { expect(goals(-9, 80, 10).every((q) => q.done)).toBe(true); expect(mark(-13, 80, 10)).toBe('A+'); expect(mark(-9, 80, 10)).toBe('A'); expect(mark(-5, 80, 10)).toBe('B'); expect(mark(0, 70, 0)).toBe('C'); expect(mark(6, 60, 0)).toBe('F'); expect(busier(null)).toBe(1); });
});

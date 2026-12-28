import { describe, expect, it } from 'vitest';
import { Land, boxOf } from '../src/land';
import { buildNetwork } from '../src/sim/network';
import { decodeIdea, encodeIdea } from '../src/share';
import type { Edit, Pt } from '../src/sim/types';
import { fakeMap } from './helpers';
const house = (x: number, y: number, s = 12): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const net = buildNetwork(fakeMap([{ id: 1, pts: [[-300, -500], [-300, 500]] }, { id: 2, pts: [[300, -500], [300, 500]] }])), A: Pt = [-300, 0], B: Pt = [300, 0];
const land = (shapes: Pt[][], water: Pt[][] = []) => { const l = new Land(boxOf([[-900, -900], [900, 900]]), net, water); l.add(shapes); return l; };
const row = (from: number, to: number) => Array.from({ length: Math.floor((to - from) / 16) }, (_, i) => house(-6, from + i * 16, 14));
describe('building like a city game', () => {
  it('goes around houses when there is a way', () => { const l = land(row(-150, 150)); expect(l.route('road', A, B, 2, true).hits.length).toBeGreaterThan(0); for (const lanes of [2, 4]) { const r = l.route('road', A, B, lanes); expect(r.hits).toEqual([]); expect(r.length).toBeLessThan(900); } });
  it('goes straight when nothing is in the way', () => { const r = land([house(0, 200)]).route('road', A, B, 2); expect(r.length).toBeLessThan(612); expect(r.pts.length).toBeLessThan(5); });
  it('reports the houses when there is no way, and is clear once they are gone', () => {
    const l = land(row(-880, 880)), r = l.route('bridge', A, B, 2); expect(r.hits.length).toBeGreaterThan(0); expect(r.hits.length).toBeLessThan(5);
    l.setGone(l.within([-20, -40, 20, 40])); expect(l.route('bridge', A, B, 2).hits).toEqual([]); l.setGone([]); expect(l.route('bridge', A, B, 2).hits.length).toBeGreaterThan(0);
  });
  it('counts one large building in the middle of a long straight road', () => { expect(land([house(-50, -200, 400)]).hits('road', [A, B], 2)).toHaveLength(1); expect(land([house(-50, -200, 400)]).hits('tunnel', [A, B], 2)).toHaveLength(1); });
  it('lets a tunnel pass under buildings, but not start its ramp inside one', () => { expect(land([house(-150, -150, 300)]).hits('tunnel', [A, B], 2)).toEqual([]); expect(land([house(-280, -6)]).hits('tunnel', [A, B], 2)).toEqual([0]); });
  it('keeps streets out of water but lets bridges cross', () => { const river: Pt[] = [[-30, -900], [30, -900], [30, 900], [-30, 900]], l = land([], [river]); expect(l.route('road', A, B, 2).wet).toBe(true); expect(l.route('road', A, B, 2, true).wet).toBe(true); expect(l.route('bridge', A, B, 2).wet).toBe(false); });
  it('shares cleared blocks in the link and refuses broken ones', () => { const e: Edit = { id: 1, type: 'clear', box: [121, 14, 121.01, 14.01] }; expect(decodeIdea(encodeIdea({ area: 'x', edits: [e] }))!.edits).toEqual([e]); expect(decodeIdea(encodeIdea({ area: 'x', edits: [{ ...e, box: ['a', 1, 2, 3] as any }] }))).toBeNull(); });
});

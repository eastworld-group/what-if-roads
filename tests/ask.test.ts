// @ts-expect-error Node types are not part of this project.
import { readFileSync } from 'node:fs';
import areas from '../scripts/areas.json';
import { describe, expect, it } from 'vitest';
import { ask, bestMap, brief } from '../src/ask';
import { buildNetwork } from '../src/sim/network';
import { buildFlow, cutOff } from '../src/sim/junctions';
import { openMap, bit, ALL_VEHICLES } from '../src/sim/types';
import { decodeIdea, encodeIdea } from '../src/share';
const map = openMap(JSON.parse(readFileSync(new URL('../public/data/makati.json', import.meta.url), 'utf8'))), net = buildNetwork(map);
const say = (t: string) => ask(t, net, 1), one = (t: string) => { const r = say(t); expect(r.missed, t).toEqual([]); return r.edits.map(({ id, ...e }) => e); };
describe('plain sentences', () => {
  it('makes a whole city one-way', () => { for (const t of ['I want everything one way in Makati', 'oh, make all streets in Makati one-way', 'Gawing one way ang lahat sa Makati', 'everything one-way in makati, do it for me']) expect(one(t)).toEqual([{ type: 'oneway', target: 'in:Makati', dir: 1 }]); });
  it('finds roads by full, short and everyday names', () => {
    expect(one('close Pasong Tamo')).toEqual([{ type: 'close', target: 'road:Chino Roces Avenue' }]);
    expect(one('Close McKinley Road')).toEqual([{ type: 'close', target: 'road:McKinley Road' }]); expect(one('no trucks on Buendia')).toEqual([{ type: 'limit', target: 'road:Senator Gil J. Puyat Avenue', mask: ALL_VEHICLES & ~bit('truck') }]);
    expect(one('bawal trak sa EDSA')).toEqual([{ type: 'limit', target: 'road:EDSA', mask: ALL_VEHICLES & ~bit('truck') }]); expect(one('EDSA one lane')).toEqual([{ type: 'lanes', target: 'road:EDSA', lanes: 1 }]); expect(one('Set Ayala Ave to 30 kph')).toEqual([{ type: 'speed', target: 'road:Ayala Avenue', speed: 30 }]);
  });
  it('points one-way traffic at the place named', () => {
    const a: any = one('make McKinley Road one-way to Ayala Avenue')[0], b: any = one('make McKinley Road one-way to BGC')[0]; expect([a.target, b.target]).toEqual(['road:McKinley Road', 'road:McKinley Road']); expect(a.dir).toBe(-b.dir);
    const e: any = one('McKinley Road one way eastbound')[0], w: any = one('McKinley Road one way to the west')[0]; expect(e.dir).toBe(b.dir); expect(w.dir).toBe(a.dir);
  });
  it('takes several requests at once', () => { expect(one('Make McKinley Road one-way, close Pasay Road and ban trucks and buses on EDSA').map((e) => e.type)).toEqual(['oneway', 'close', 'limit']); expect(one('1. Close Pasay Road\n2. Set EDSA to 3 lanes').length).toBe(2); });
  it('says what it did not understand', () => { for (const t of ['Close Nowhere Street', 'fix the traffic please', 'build a bridge from Lawton to C-5', 'close everything in Makati']) { const r = say(t); expect(r.edits, t).toEqual([]); expect(r.missed.length, t).toBe(1); } });
  it('opens the map that holds the road or city', () => {
    const index = JSON.parse(readFileSync(new URL('../public/data/names.json', import.meta.url), 'utf8')), go = (t: string, here = 'metro-manila') => bestMap(t, index, areas, here);
    expect(go('everything one way in Makati')).toBe('makati'); expect(go('McKinley Road one-way')).toBe('mckinley'); expect(go('EDSA one lane')).toBeNull(); expect(go('EDSA one lane', 'mckinley')).toBe('metro-manila'); expect(go('everything one way in Quezon City', 'makati')).toBe('metro-manila'); expect(go('everything one way in Makati', 'makati')).toBeNull(); expect(go('hello')).toBeNull();
  });
  it('gives an AI only forms it understands', () => { const t = brief(net, 'Makati', ''); expect(t).toContain('McKinley Road'); expect(t.length).toBeLessThan(6000); });
});
describe('everything one-way', () => {
  it('leaves nobody trapped, and turns most street length one-way', () => { const after = buildNetwork(map, [{ id: 1, type: 'oneway', target: 'in:Makati', dir: 1 }]); expect(cutOff(buildFlow(net), buildFlow(after)).length).toBe(0); expect(after.plan.made).toBeGreaterThan(after.plan.kept * 2); });
  it('travels in a share link', () => { const edits = say('everything one way in Makati').edits; expect(decodeIdea(encodeIdea({ area: 'makati', edits }))?.edits).toEqual(edits); });
});
describe('hostile links', () => {
  const code = (v: unknown) => btoa(JSON.stringify(v)); const add = (p: number[], n = 2) => ({ id: 1, type: 'add', kind: 'road', lanes: 2, speed: 40, pts: Array.from({ length: n }, () => ({ p })) });
  it('refuses links that are huge, far away or malformed', () => {
    expect(decodeIdea(code([1, 'makati', null, Array.from({ length: 150 }, () => add([121.02, 14.55], 150))]))).toBeNull(); expect(decodeIdea('A'.repeat(200000))).toBeNull(); expect(decodeIdea(code([1, 'makati', null, [add([10, 10])]]))).toBeNull(); expect(decodeIdea(code([1, 'makati', null, [{ id: 1, type: 'oneway', target: { a: 1 }, dir: 1 }]]))).toBeNull(); expect(decodeIdea(code([1, 'makati', 'x'.repeat(9000), []]))?.map).toBeNull();
    expect(decodeIdea(code([1, 'makati', null, [add([121.02, 14.55])]]))?.edits.length).toBe(1);
  });
  it('treats code in a road name as plain text', () => { const t = '<img src=x onerror=alert(1)>', r = decodeIdea(code([1, 'makati', null, [{ id: 1, type: 'close', target: `road:${t}` }]])); expect(buildNetwork(map, r!.edits).warnings.join()).not.toContain('<'); });
});

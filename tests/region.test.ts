// @ts-expect-error Node types are not part of this project.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { join, spotAt, spotBox, townAt } from '../src/region';
import { buildNetwork } from '../src/sim/network';
import { buildFlow } from '../src/sim/junctions';
import { decodeIdea, encodeIdea } from '../src/share';
const json = (f: string) => JSON.parse(readFileSync(new URL(`../public/streets/${f}.json`, import.meta.url), 'utf8')), ix = json('index');
const open = (id: string, turn = false) => { const [s, w, n, e] = spotBox(id)!, out = []; for (let i = Math.floor((w - 120.905) / 0.02); i <= Math.floor((e - 120.905) / 0.02); i++) for (let j = Math.floor((s - 14.345) / 0.02); j <= Math.floor((n - 14.345) / 0.02); j++) if (ix.have.includes(`${i}-${j}`)) out.push(json(`${i}-${j}`)); return join(id, ix, turn ? out.reverse() : out); };

describe('a map of every street around any spot', () => {
  const id = spotAt([121.0355, 14.6019]), map = open(id);
  test('San Juan opens with its small streets, joined into one network', () => {
    expect(townAt([121.0355, 14.6019])).toBe('San Juan'); expect(map.roads.length).toBeGreaterThan(5000); expect(new Set(map.roads.map((r) => r.id)).size).toBe(map.roads.length); expect(map.roads.some((r) => r.class === 'residential' && r.name)).toBe(true);
    expect(map.roads.every((r) => r.nodes.every((n) => map.nodes[n]))).toBe(true); expect(map.zones.reduce((s, z) => s + z[2], 0)).toBeGreaterThan(100000);
    const flow = buildFlow(buildNetwork(map)), next = new Map<number, number[]>(); for (const l of flow.links) (next.get(l.from) ?? next.set(l.from, []).get(l.from)!).push(l.to);
    const seen = new Set([flow.links.find((l) => l.rank >= 5)!.from]), todo = [...seen]; while (todo.length) for (const n of next.get(todo.pop()!) ?? []) if (!seen.has(n)) { seen.add(n); todo.push(n); } expect(seen.size / new Set(flow.links.flatMap((l) => [l.from, l.to])).size).toBeGreaterThan(0.85);
  });
  test('main roads carry the lane counts people mapped, and the rest say they are estimates', () => {
    const big = map.roads.filter((r) => ['trunk', 'primary', 'secondary'].includes(r.class)), known = big.filter((r) => r.lanes); expect(known.length / big.length).toBeGreaterThan(0.8); expect(known.every((r) => Number.isInteger(r.lanes) && r.lanes! > 0 && r.lanes! <= 16)).toBe(true);
    const p = buildNetwork(map).pieces; expect(p.find((q) => q.way === known[0].id)!.guess).toBe(false); const none = map.roads.find((r) => r.class === 'residential' && !r.lanes)!; expect(p.find((q) => q.way === none.id)!.guess).toBe(true);
  });
  test('the Skyway near Circuit does not stop where it leaves the map for a moment', () => {
    const net = buildNetwork(open('near:121.0225,14.576')), sky = net.pieces.filter((p) => p.name === 'Skyway' && p.dir), starts = new Set(sky.map((p) => p.a)); expect(sky.length).toBeGreaterThan(20); expect(sky.filter((p) => !starts.has(p.b))).toHaveLength(2);
  });
  test('squares give the same map in any order', () => { const back = open(id, true); expect(back.roads.map((r) => r.id)).toEqual(map.roads.map((r) => r.id)); });
  test('spots stay inside Metro Manila, and links to them are checked', () => {
    expect(spotBox(spotAt([100, 5]))).not.toBeNull(); for (const bad of ['near:121.03,20.1', 'near:0,0', 'near:abc', 'near:121.0355,14.6019/../x', 'makati']) expect(spotBox(bad)).toBeNull();
    const edits = [{ id: 1, type: 'uturn' as const, at: { p: [121.0355, 14.6019] as [number, number] } }]; expect(decodeIdea(encodeIdea({ area: id, edits }))?.area).toBe(id); expect(decodeIdea(encodeIdea({ area: id, edits: [{ ...edits[0], at: { p: [121.12, 14.4] } }] }))).toBeNull();
  });
});

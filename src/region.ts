import type { MapData, MapRoad, Pt } from './sim/types';
import { PLACES, inside } from './places';

/** Every street of Metro Manila is stored in small squares. A "spot" is a full map put together from the squares around one point, about 5 km across. */
const BOX = [14.345, 120.905, 14.785, 121.14], CELL = 0.02, HALF = 0.024, ALLOW = [null, 'no', 'private', 'yes'];
const ID = /^near:(1[12]\d\.\d{1,4}),(1[45]\.\d{1,4})$/, trim = (v: number) => +v.toFixed(4);
export const spotAt = ([x, y]: Pt) => `near:${trim(Math.min(BOX[3] - HALF, Math.max(BOX[1] + HALF, x)))},${trim(Math.min(BOX[2] - HALF, Math.max(BOX[0] + HALF, y)))}`;
/** South, west, north, east of a spot, or null when the text is not one. Links come from strangers, so the numbers are checked. */
export function spotBox(id: string): number[] | null { const m = ID.exec(id); if (!m) return null; const x = +m[1], y = +m[2]; return y - HALF < BOX[0] - 1e-6 || y + HALF > BOX[2] + 1e-6 || x - HALF < BOX[1] - 1e-6 || x + HALF > BOX[3] + 1e-6 ? null : [y - HALF, x - HALF, y + HALF, x + HALF]; }
export const inMetro = ([x, y]: Pt) => y > BOX[0] && y < BOX[2] && x > BOX[1] && x < BOX[3];
export const townAt = (p: Pt) => PLACES.find((t) => t.name !== 'BGC' && inside(t.rings, p))?.name ?? 'Metro Manila';
export const spotName = (id: string) => { const b = spotBox(id)!; return `Every street near ${townAt([(b[1] + b[3]) / 2, (b[0] + b[2]) / 2])}`; };

interface Index { names: string[]; kinds: string[]; have: string[]; water: Pt[][]; release: string }
/** id, name, kind, one-way, speed, bridge and tunnel, layer, who may drive, who may walk, points as steps, lanes when OpenStreetMap has them */
type Row = [number, number, number, number, number, number, number, number, number, number[], number?];
interface Square { n: number[]; r: Row[]; s: number[]; b: [number, number, number, number?][]; z: [number, number, number, number][]; w: [number, Pt[]][]; v: [number, Pt[]][] }
let index: Promise<Index> | null = null; const squares = new Map<string, Promise<Square>>();
const read = async (name: string) => { const r = await fetch(`./streets/${name}.json`); if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.json(); };
const keep = <T>(p: Promise<T>, lost: () => void) => { p.catch(lost); return p; };

/** Puts squares together into one map. Kept apart from loading so it can be tested. */
export function join(id: string, ix: Index, parts: Square[]): MapData {
  const [s, w, n, e] = spotBox(id)!, at = new Map<number, Pt>(), local = new Map<number, number>(), nodes: Pt[] = [], roads: MapRoad[] = [], seen = new Set<number>(), on = (p: Pt) => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n;
  for (const q of parts) for (let i = 0, k = 0, x = 0, y = 0; i < q.n.length; i += 3) at.set((k += q.n[i]), [(x += q.n[i + 1]) / 1e6, (y += q.n[i + 2]) / 1e6]);
  // Big roads that leave the map and come back a little further on keep the part outside, or their cars would be stuck at a false end.
  const big = /^(motorway|trunk|primary)$/, whole = new Set<number>(), all = [...new Map(parts.flatMap((q) => q.r).map((r) => [r[0], { r, ids: ((k) => r[9].map((d) => (k += d)))(0) }])).values()].filter((q) => big.test(ix.kinds[q.r[2]]) && q.r[1] >= 0 && q.ids.every((i) => at.has(i))), out = (p: Pt) => Math.max(w - p[0], p[0] - e, s - p[1], p[1] - n) < 0.006;
  const touch = new Set(all.flatMap((q) => (q.ids.some((i) => on(at.get(i)!)) ? [`${q.r[1]}|${q.ids[0]}`, `${q.r[1]}|${q.ids.at(-1)}`] : [])));
  const beyond = all.filter((q) => !q.ids.some((i) => on(at.get(i)!)) && q.ids.every((i) => out(at.get(i)!))), ends = new Map<string, typeof beyond>(); for (const q of beyond) for (const i of [q.ids[0], q.ids.at(-1)!]) { const k = `${q.r[1]}|${i}`; (ends.get(k) ?? ends.set(k, []).get(k)!).push(q); }
  const seenOut = new Set<number>(); for (const q of beyond) { if (seenOut.has(q.r[0])) continue; const group = [q], back = new Set<string>(); seenOut.add(q.r[0]); for (const g of group) for (const i of [g.ids[0], g.ids.at(-1)!]) { const k = `${g.r[1]}|${i}`; if (touch.has(k)) back.add(k); for (const o of ends.get(k)!) if (!seenOut.has(o.r[0])) { seenOut.add(o.r[0]); group.push(o); } } if (back.size > 1) for (const g of group) whole.add(g.r[0]); }
  const num = (k: number) => { let v = local.get(k); if (v === undefined) { v = nodes.push(at.get(k)!) - 1; local.set(k, v); } return v; };
  for (const q of parts) for (const r of q.r) {
    if (seen.has(r[0])) continue; let k = 0; const ids = r[9].map((d) => (k += d)); if (!(whole.has(r[0]) || ids.some((i) => { const p = at.get(i); return p && on(p); })) || ids.some((i) => !at.has(i))) continue; seen.add(r[0]);
    roads.push({ id: r[0], name: r[1] < 0 ? null : ix.names[r[1]], ref: null, class: ix.kinds[r[2]], oneway: r[3], lanes: r[10] ?? null, speed: r[4] || null, bridge: !!(r[5] & 1), tunnel: !!(r[5] & 2), layer: r[6], access: ALLOW[r[7]], foot: ALLOW[r[8]], bicycle: null, nodes: ids.map(num) });
  }
  roads.sort((a, b) => a.id - b.id); // the same map however the squares arrived, so tests repeat exactly
  const once = (list: [number, Pt[]][][]) => [...new Map(list.flat()).values()], near = (l: Pt[]) => { let a = 999, b = 999, c = -999, d = -999; for (const [x, y] of l) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return a <= e && c >= w && b <= n && d >= s; };
  return { version: 1, id, name: spotName(id), bbox: [s, w, n, e], detail: 'full', attribution: '© OpenStreetMap contributors, Overture Maps Foundation', osmTimestamp: ix.release, nodes, signals: [...new Set(parts.flatMap((q) => q.s))].flatMap((k) => (local.has(k) ? [local.get(k)!] : [])),
    roads, restrictions: parts.flatMap((q) => q.b).filter(([f, v, t]) => seen.has(f) && seen.has(t) && local.has(v)).map(([from, via, to, only]) => ({ from, via: local.get(via)!, to, rule: only ? 'only_turn' : 'no_turn' })), buildings: [],
    water: [...ix.water, ...once(parts.map((q) => q.w))].filter(near), rivers: once(parts.map((q) => q.v)).filter(near), zones: parts.flatMap((q) => q.z).filter((z) => on([z[0], z[1]])) };
}
export async function loadSpot(id: string): Promise<MapData> {
  const box = spotBox(id); if (!box) throw new Error('not a spot'); index ??= keep(read('index') as Promise<Index>, () => { index = null; }); const ix = await index, have = new Set(ix.have), jobs: Promise<Square>[] = [], cell = (v: number, o: number) => Math.floor((v - o) / CELL + 1e-9);
  for (let i = cell(box[1], BOX[1]); i <= cell(box[3], BOX[1]); i++) for (let j = cell(box[0], BOX[0]); j <= cell(box[2], BOX[0]); j++) { const k = `${i}-${j}`; if (!have.has(k)) continue; if (!squares.has(k)) squares.set(k, keep(read(k) as Promise<Square>, () => squares.delete(k))); jobs.push(squares.get(k)!); }
  return join(id, ix, await Promise.all(jobs));
}

/** The search box: every named street and city. */
export interface Found { name: string; town: string; at: Pt }
let list: Promise<(Found & { key: string; size: number })[]> | null = null;
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
export const middle = (name: string): Pt => { const r = PLACES.find((p) => p.name === name)!.rings[0], x = r.map((p) => p[0]), y = r.map((p) => p[1]); return [(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2]; };
export async function find(words: string): Promise<Found[]> {
  list ??= keep(read('find').then((d: { towns: string[]; streets: [string, number, number, number, number][] }) => [...d.towns.map((t) => ({ name: t, town: 'whole city', at: middle(t), key: plain(t), size: 1e9 })), ...d.streets.map(([name, t, x, y, m]) => ({ name, town: d.towns[t], at: [x, y] as Pt, key: plain(`${name} ${d.towns[t]}`), size: m }))]), () => { list = null; });
  const parts = plain(words).split(/\s+/).filter(Boolean); if (!parts.length) return []; const all = await list, first = parts.join(' ');
  return all.filter((f) => parts.every((p) => f.key.includes(p))).sort((a, b) => +b.key.startsWith(first) - +a.key.startsWith(first) || b.size - a.size).slice(0, 8);
}

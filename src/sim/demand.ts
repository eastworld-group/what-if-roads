import type { MapData, Trip } from './types';
import { CLIP_M, CLIP_STAY, EXPRESS, GREAT, GREAT_USE, MAIN_ONLY, STAY, OUTSIDE, MIX_LOCAL, MIX_THROUGH, CAR_SPACE, EDGE_USE, TRIP_REACH_M, TRIPS_PER_PERSON } from './assumptions';
import { core, reach, type Flow } from './junctions';
import { ONWARD, type Network } from './network';
import { dist, rng } from './geo';

export interface DemandOptions { seed: number; busy: number; maxTrips: number; hours: number; /** Share of local trips going from homes to jobs. */ out?: number }
export interface Demand { trips: Trip[]; weight: number }
interface Place { node: number; w: number; /** The great road it lies on, if any. */ road?: string; /** Where the same road leaves the map again after only cutting a corner of it. */ clip?: number }
const space = (mix: number[]) => mix.reduce((s, m, v) => s + m * CAR_SPACE[v], 0) / mix.reduce((a, b) => a + b, 0);
/**
 * Estimated trips for one busy hour. There is no open table of who travels where, so this is a standard "gravity" guess:
 * trips start where people live, end where businesses are, and nearer places are more likely.
 * Through trips go between main roads at the map edge. Built from the unedited map, so Before and After share it.
 */
export function makeDemand(map: MapData, net: Network, flow: Flow, o: DemandOptions): Demand {
  const rand = rng(o.seed), [s, w, n, e] = map.bbox, [x0, y0] = net.proj.to([w, s]), [x1, y1] = net.proj.to([e, n]);
  const nodes = [...new Set([...flow.outOf.keys(), ...flow.into.keys()])];
  const edge = (i: number) => { const [x, y] = net.xy[i]; return x < x0 + 60 || x > x1 - 60 || y < y0 + 60 || y > y1 - 60; };
  // Only places joined to the main network, so every trip has a way to be made.
  const main = core(flow), canEnter = reach(flow, main, true), canLeave = reach(flow, main), large = Math.min(x1 - x0, y1 - y0) > 12000;
  const inside = nodes.filter((i) => !edge(i) && main.has(i) && flow.outOf.get(i)?.some((k) => flow.links[k].rank < 5 && !flow.links[k].uturn && flow.links[k].mask & 1));
  // Cars arriving at the edge cannot be much more than the same road can carry over the next stretch, or they would only wait where nobody sees them. Some turn off on the way, so a little more is allowed.
  const ahead = (k: number) => { let c = flow.capacity[k], far = flow.links[k].len, at = k; const name = net.pieces[flow.links[k].piece].name; while (name && far < 800) { const on = flow.next[at].filter((j) => net.pieces[flow.links[j].piece].name === name && flow.links[j].piece !== flow.links[at].piece); if (!on.length) break; at = on.reduce((a, b) => (flow.capacity[b] > flow.capacity[a] ? b : a)); c = Math.min(c, flow.capacity[at] * 1.4); far += flow.links[at].len; } return c; };
  const great = (k?: number) => (k === undefined ? undefined : GREAT[net.pieces[flow.links[k].piece].name ?? '']);
  const entries: Place[] = [], exits: Place[] = [];
  for (const i of nodes) {
    if (!edge(i) || [...(flow.outOf.get(i) ?? []), ...(flow.into.get(i) ?? [])].some((k) => net.pieces[flow.links[k].piece].way === ONWARD)) continue;
    const here = (k: number) => !net.pieces[flow.links[k].piece].far, outs = (flow.outOf.get(i) ?? []).filter(here), ins = (flow.into.get(i) ?? []).filter(here), sum = (l: number[]) => l.filter((k) => flow.links[k].rank >= 3).reduce((t, k) => t + ahead(k) * (great(k) && flow.links[k].rank < 6.5 ? GREAT_USE : EDGE_USE(flow.links[k].rank)), 0);
    if (new Set([...outs.map((k) => flow.links[k].to), ...ins.map((k) => flow.links[k].from)]).size > 1) continue; // only where the road leaves the map
    const road = great(outs[0] ?? ins[0]); if (sum(outs)) entries.push({ node: i, w: sum(outs), road }); if (sum(ins)) exits.push({ node: i, w: sum(ins), road });
  }
  // A big road often cuts only a corner of the map, weaves along its edge, or passes over it with no way on or off. Nearly all its cars drive straight on, so they must not be sent into the streets of this map.
  const span = Math.min(x1 - x0, y1 - y0), called = (k: number) => { const name = net.pieces[flow.links[k].piece].name; return name ? GREAT[name] ?? name : ''; }, ends = new Map(exits.map((q) => [q.node, q]));
  for (const p of entries) {
    const start = (flow.outOf.get(p.node) ?? []).find((k) => !net.pieces[flow.links[k].piece].far && flow.links[k].rank >= 5 && called(k)); if (start === undefined) continue; const name = called(start), away = new Map([[p.node, 0]]), todo = [p.node]; let best = Infinity;
    while (todo.length) { const at = todo.shift()!, d = away.get(at)!; if (at !== p.node && ends.has(at)) { if (d < best && (d < CLIP_M * span || !canLeave.has(at) || !canEnter.has(p.node))) { best = d; p.clip = at; } continue; } for (const k of flow.outOf.get(at) ?? []) { const l = flow.links[k], e = d + l.len; if ((l.uturn && net.pieces[l.piece].way !== ONWARD) || called(k) !== name || e >= best || e >= (away.get(l.to) ?? Infinity)) continue; away.set(l.to, e); todo.push(l.to); } }
  }
  for (const p of entries) { const q = p.clip === undefined ? null : ends.get(p.clip)!; if (q && !q.clip) { q.w *= 1 - CLIP_STAY; q.clip = p.node; } }
  const joins = <T extends Place>(l: T[], ok: (p: T) => boolean) => l.splice(0, l.length, ...l.filter(ok)); joins(entries, (p) => canEnter.has(p.node) || p.clip !== undefined); joins(exits, (p) => canLeave.has(p.node));
  // Attach each populated square to up to four street corners in or near it.
  const G = 300, grid = new Map<string, number[]>(), cell = (v: number) => Math.floor(v / G);
  for (const i of inside) { const k = `${cell(net.xy[i][0])},${cell(net.xy[i][1])}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(i); }
  const homes: Place[] = [], work: Place[] = []; let people = 0;
  for (const [lon, lat, pop, shops] of map.zones) {
    const p = net.proj.to([lon, lat]), near: [number, number][] = [];
    for (let r = 0; r <= 4 && near.length < 4; r++) for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++)
      if (Math.max(Math.abs(x), Math.abs(y)) === r) for (const i of grid.get(`${cell(p[0]) + x},${cell(p[1]) + y}`) ?? []) near.push([dist(net.xy[i], p), i]);
    near.sort((a, b) => a[0] - b[0]); const use = near.slice(0, large ? 1 : 4); if (!use.length) continue;
    people += pop; for (const [, i] of use) { homes.push({ node: i, w: pop / use.length }); work.push({ node: i, w: (shops + pop * 0.01) / use.length }); }
  }
  // Small test maps have no population, so spread trips evenly over their corners.
  if (!homes.length) for (const i of inside) { homes.push({ node: i, w: 1 }); work.push({ node: i, w: 1 }); people += 1000; }
  const picker = (l: Place[]) => {
    const cum: number[] = []; let t = 0; for (const p of l) cum.push((t += p.w));
    return () => { const r = rand() * t; let a = 0, b = cum.length - 1; while (a < b) { const m = (a + b) >> 1; if (cum[m] < r) a = m + 1; else b = m; } return l[b]?.node ?? -1; };
  };
  const pick = (mix: number[]) => { let r = rand() * mix.reduce((a, b) => a + b, 0); for (let v = 0; v < mix.length; v++) if ((r -= mix[v]) <= 0) return v; return 0; };
  const enter = picker(entries), leave = picker(exits), home = picker(homes), job = picker(work);
  if (n < 14.34) o = { ...o, busy: o.busy * OUTSIDE };
  const along = new Map([...new Set(exits.flatMap((p) => (p.road ? [p.road] : [])))].map((r) => [r, picker(exits.filter((p) => p.road === r))])), roadAt = new Map(entries.map((p) => [p.node, p.road])), express = new Set(entries.flatMap((p) => ((flow.outOf.get(p.node) ?? []).some((k) => flow.links[k].rank >= 7) ? [p.node] : []))), clips = new Map(entries.flatMap((p) => (p.clip === undefined ? [] : [[p.node, p.clip] as const])));
  const gate = (entries.reduce((t, p) => t + p.w, 0) * o.busy) / space(MIX_THROUGH);   // vehicles an hour arriving at the edge
  const local = people * TRIPS_PER_PERSON * o.busy * (map.detail === 'major' ? MAIN_ONLY : 1);                                           // vehicles an hour starting inside
  const width = Math.min(x1 - x0, y1 - y0), passing = exits.length ? Math.max(0.15, Math.min(0.6, 6000 / width)) : 0; // small maps see more passing traffic
  const real = (gate + local) * o.hours, count = Math.min(o.maxTrips, Math.round(real)), pGate = gate / (gate + local), trips: Trip[] = [];
  const outside = Math.min(0.6, 5000 / width) * (exits.length ? 1 : 0); // share of local trips that end beyond the map
  for (let k = 0, guard = 0; k < count && guard < count * 40; guard++) {
    let from: number, to: number, through = false;
    if (rand() < pGate) {
      from = enter(); const cut = clips.get(from); if (cut !== undefined && (!canEnter.has(from) || rand() < CLIP_STAY)) { trips.push({ from, to: cut, depart: rand() * o.hours * 3600, vehicle: pick(MIX_THROUGH), through: true, u: rand() }); k++; continue; }
      const quick = express.has(from); through = rand() < (quick ? Math.max(passing, EXPRESS) : passing); const on = through ? along.get(roadAt.get(from) ?? '') : undefined; to = through ? (on && rand() < (quick ? EXPRESS : STAY) ? on() : leave()) : job();
      if (from < 0 || to < 0 || (through && dist(net.xy[from], net.xy[to]) < width * 0.25)) continue;
      if (!through && large && rand() > Math.exp(-dist(net.xy[from], net.xy[to]) / (TRIP_REACH_M * 2))) continue; // few people cross the whole city to work
    } else {
      const going = rand() < (o.out ?? 0.65); from = going ? home() : job(); // not everybody is heading to work
      to = rand() < outside ? leave() : going ? job() : home();
      if (from < 0 || to < 0 || rand() > Math.exp(-dist(net.xy[from], net.xy[to]) / TRIP_REACH_M)) continue;
    }
    if (from === to) continue;
    const vehicle = pick(through ? MIX_THROUGH : MIX_LOCAL);
    if (vehicle === 4 && dist(net.xy[from], net.xy[to]) > 3500) continue; // tricycles stay local
    trips.push({ from, to, depart: rand() * o.hours * 3600, vehicle, through, u: rand() }); k++;
  }
  trips.sort((a, b) => a.depart - b.depart);
  return { trips, weight: trips.length ? Math.max(1, real / trips.length) : 1 };
}

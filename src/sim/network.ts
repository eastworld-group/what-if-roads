import { ALL_VEHICLES, bit, type Edit, type MapData, type Pt, type Target } from './types';
import { PATH_CLASSES, classInfo, WIDE, STREET_PACE, TURN_BEYOND } from './assumptions';
import { inside, placeNamed } from '../places';
import { oneWayPlan } from './grid';
import { Projection, bearing, angleDiff, crossing, cutLine, dist, lineLength, project, smooth } from './geo';

/** A stretch of road between two junctions. Direction 1 follows the line, -1 is against it, 0 is two-way. */
/** Lights this close together, in metres, work as one. */
export const LIGHT_M = 45;
export interface Timer { main: number; side: number; road: string | null }
export interface Piece {
  key: string; way: number; a: number; b: number; line: Pt[]; name: string | null; cls: string; dir: number;
  lanes: number; speed: number; mask: number; walk: boolean; bridge: boolean; tunnel: boolean; layer: number;
  signals: number[]; isNew: boolean; uturn: boolean; closed: boolean; /** The map has no lane count here, so a typical one is used. */ guess?: boolean; /** Only for buses and jeepneys. */ bus?: boolean; /** Jeepney routes that stop along this road, in each direction. */ jeeps?: number; /** Gets more green time. */ green?: boolean; /** Green seconds at a light along it, away from a junction. */ timer?: Timer; /** A way back beyond the edge of the map, this many metres long. It is never drawn. */ far?: number;
}
/** The `way` of a stretch outside the map that joins two ends of the same road. */
export const ONWARD = -0.35;
export interface Link { piece: number; from: number; to: number; back: boolean; len: number; lanes: number; speed: number; mask: number; rank: number; uturn: boolean }
export interface Network {
  proj: Projection; xy: Pt[]; signal: Set<number>; /** Lights with their own green seconds. */ timers: Map<number, Timer>; uturnNodes: Set<number>; pieces: Piece[]; links: Link[];
  restrictions: MapData['restrictions']; warnings: string[];
  /** Metres of street made one-way by an "everything one-way" change, and metres that had to stay two-way. */
  plan: { made: number; kept: number };
  /** New roundabouts: middle and size in metres. */
  rounds: { id: number; at: Pt; size: number }[];
}

export function basePieces(map: MapData, proj: Projection): Piece[] {
  const use = new Int32Array(map.nodes.length);
  for (const r of map.roads) for (const n of r.nodes) use[n]++;
  const sig = new Set(map.signals), out: Piece[] = [];
  for (const r of map.roads) {
    const info = classInfo(r.class), isPath = PATH_CLASSES.has(r.class);
    const noCars = isPath || r.access === 'no' || r.access === 'private';
    let mask = noCars ? 0 : ALL_VEHICLES;
    if (r.class.startsWith('motorway') || r.class.startsWith('trunk')) mask &= ~bit('tricycle');
    const main = r.oneway && !r.class.endsWith('_link'), lanes = r.lanes ?? (main ? ((info.rank >= 5 && r.name && WIDE[r.name]) || (info.rank === 5 ? 3 : Math.ceil(info.lanes / 2))) : info.lanes);
    for (let s = 0, i = 1; i < r.nodes.length; i++) {
      if (use[r.nodes[i]] < 2 && i < r.nodes.length - 1) continue;
      const ids = r.nodes.slice(s, i + 1), line = ids.map((n) => proj.to(map.nodes[n]));
      const signals = ids.slice(1, -1).flatMap((n, k) => (sig.has(n) ? [lineLength(line.slice(0, k + 2))] : []));
      out.push({
        key: `${r.id}:${s}`, way: r.id, a: ids[0], b: ids[ids.length - 1], line, name: r.name, cls: r.class, dir: r.oneway,
        lanes: Math.max(1, lanes), speed: r.speed ?? info.speed, mask,
        walk: r.foot !== 'no' && !r.class.startsWith('motorway') && !(r.access === 'private' && !r.foot),
        bridge: r.bridge, tunnel: r.tunnel, layer: r.layer, signals, isNew: false, uturn: false, closed: false, guess: r.lanes === null, jeeps: (map.jeeps?.get(`o${r.id}`) ?? map.jeeps?.get(`${Math.floor(r.id / 1000)}`) ?? 0) / (r.oneway ? 1 : 2),
      });
      s = i;
    }
  }
  return out;
}

/** Distance along a whole named road from its south/west end, so "all of EDSA" has one direction even where it bends. */
export function alongRoad(pieces: Piece[]): { value: Map<Piece, [number, number]>; start: Pt; end: Pt } {
  const pts: Pt[] = [], first = new Map<Piece, number>(), adj: [number, number][][] = [];
  const join = (i: number, j: number, d: number) => { adj[i].push([j, d]); adj[j].push([i, d]); };
  for (const p of pieces) {
    first.set(p, pts.length);
    const len = lineLength(p.line), steps = Math.max(1, Math.ceil(len / 40));
    for (let k = 0; k <= steps; k++) {
      const at = k === 0 ? p.line[0] : k === steps ? p.line[p.line.length - 1] : cutLine(p.line, (len * k) / steps)[2];
      pts.push(at); adj.push([]);
      if (k) join(pts.length - 2, pts.length - 1, len / steps);
    }
  }
  // Join the two sides of a divided road, and small gaps.
  const R = 70, grid = new Map<string, number[]>();
  const cell = (v: number) => Math.floor(v / R);
  pts.forEach((p, i) => { const k = `${cell(p[0])},${cell(p[1])}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(i); });
  pts.forEach((p, i) => {
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++)
      for (const j of grid.get(`${cell(p[0]) + x},${cell(p[1]) + y}`) ?? []) {
        const d = dist(p, pts[j]);
        if (j > i && d < R) join(i, j, d);
      }
  });
  const walk = (s: number) => {
    const d = new Float64Array(pts.length).fill(Infinity), h = new Heap();
    d[s] = 0; h.push(0, s);
    while (h.size) { const [k, i] = h.pop(); if (k > d[i]) continue; for (const [j, w] of adj[i]) if (k + w < d[j]) { d[j] = k + w; h.push(d[j], j); } }
    return d;
  };
  const far = (d: Float64Array) => d.reduce((b, v, i) => (v < Infinity && v > d[b] ? i : b), 0);
  // Start in the biggest connected part.
  let seed = 0, most = 0; const seen = new Uint8Array(pts.length);
  for (let i = 0; i < pts.length; i++) {
    if (seen[i]) continue;
    const stack = [i]; let n = 0; seen[i] = 1;
    while (stack.length) { const q = stack.pop()!; n++; for (const [j] of adj[q]) if (!seen[j]) { seen[j] = 1; stack.push(j); } }
    if (n > most) { most = n; seed = i; }
  }
  const e1 = Array.from(walk(seed)).reduce((b, v, i, a) => (v < Infinity && (b < 0 || v > a[b]) ? i : b), -1);
  const e2 = far(walk(e1));
  const southFirst = pts[e1][1] - pts[e2][1] || pts[e1][0] - pts[e2][0];
  const s = southFirst <= 0 ? e1 : e2, e = s === e1 ? e2 : e1, d = walk(s), axis = bearing(pts[s], pts[e]);
  const value = new Map<Piece, [number, number]>();
  for (const p of pieces) {
    const i = first.get(p)!, j = i + Math.max(1, Math.ceil(lineLength(p.line) / 40));
    if (d[i] < Infinity && d[i] !== d[j]) value.set(p, [d[i], d[j]]);
    else value.set(p, Math.abs(angleDiff(axis, bearing(p.line[0], p.line[p.line.length - 1]))) < Math.PI / 2 ? [0, 1] : [1, 0]);
  }
  return { value, start: pts[s], end: pts[e] };
}

export class Heap {
  private k: number[] = []; private v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) {
    const { k, v } = this; let i = k.length; k.push(key); v.push(val);
    while (i) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop(): [number, number] {
    const { k, v } = this, rk = k[0], rv = v[0], key = k.pop()!, val = v.pop()!, n = k.length;
    if (n) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; }
      k[i] = key; v[i] = val;
    }
    return [rk, rv];
  }
}

export function buildNetwork(map: MapData, edits: Edit[] = []): Network {
  const proj = new Projection(map.bbox), xy = map.nodes.map(proj.to), warnings: string[] = [];
  const signal = new Set(map.signals), uturnNodes = new Set<number>();
  let pieces = basePieces(map, proj);
  const newNode = (p: Pt) => xy.push(p) - 1;
  /** Which way traffic faces on a one-way road, near a point. */
  const heading = (q: Piece, at: Pt) => {
    const l = q.line, len = lineLength(l), k = Math.max(0, Math.min(len, project(l, at).along)), a = cutLine(l, Math.max(0, k - 5))[2], b = cutLine(l, Math.min(len, k + 5))[2];
    return bearing(a, b) + (q.dir < 0 ? Math.PI : 0);
  };

  const split = (p: Piece, along: number): number => {
    const len = lineLength(p.line);
    if (along < 3) return p.a;
    if (along > len - 3) return p.b;
    const [l1, l2, at] = cutLine(p.line, along), n = newNode(at), end = p.b;
    pieces.push({ ...p, a: n, b: end, line: l2, signals: p.signals.filter((s) => s > along).map((s) => s - along) });
    p.b = n; p.line = l1; p.signals = p.signals.filter((s) => s <= along);
    return n;
  };
  const nearest = (p: Pt, ok: (q: Piece) => boolean) => {
    let best: { piece: Piece; along: number; away: number } | null = null;
    for (const q of pieces) { if (!ok(q)) continue; const r = project(q.line, p); if (!best || r.away < best.away) best = { piece: q, ...r }; }
    return best;
  };
  const snap = (d: { p: Pt; on?: string }, ground = false): number | null => {
    const hit = d.on ? nearest(proj.to(d.p), (q) => q.key === d.on) : null;
    if (!hit || hit.away > 30) return null;
    // Something at street level cannot join the middle of a bridge or tunnel, only its ends.
    const q = hit.piece, len = lineLength(q.line);
    if (ground && q.cls !== 'path' && (q.bridge || q.tunnel) && hit.along > 12 && hit.along < len - 12) return null;
    return split(q, hit.along);
  };

  for (const e of edits) {
    if (e.type !== 'add' || e.pts.length < 2) continue;
    const last = e.pts.length - 1, path = e.kind === 'path', elevated = e.kind !== 'road', ramp = e.kind === 'ramp', tunnel = e.kind === 'tunnel';
    const cls = path ? 'path' : ramp ? 'trunk_link' : e.kind === 'skyway' ? 'motorway' : 'secondary', mask = path ? 0 : e.mask ?? (e.kind === 'skyway' ? ALL_VEHICLES & ~bit('tricycle') : ALL_VEHICLES);
    // Bridges join only at their two ends. Points in between only shape the line.
    let stops: { p: Pt; node: number | null }[] = e.pts.map((d, i) => {
      const node = !elevated || i === 0 || i === last ? snap(d, e.kind === 'road' || path) : null;
      return { p: node === null ? proj.to(d.p) : xy[node], node };
    });
    if (e.curve && stops.length > 2) {
      const joined = new Map(stops.map((s) => [s.p, s.node])); stops = smooth(stops.map((s) => s.p)).map((p) => ({ p, node: joined.get(p) ?? null }));
    }
    const tail = stops.length - 1;
    if (stops[0].node === null && stops[tail].node === null) warnings.push('A new road is not joined to any road, so nobody can use it.');
    else if (stops[0].node === null || stops[tail].node === null) warnings.push('One end of a new road is not joined to a road.');
    let line: Pt[] = [stops[0].p], from = stops[0].node ?? newNode(stops[0].p);
    const add = (to: number) => {
      if (from !== to && lineLength(line) > 0.5) pieces.push({
        key: `n${e.id}`, way: -e.id, a: from, b: to, line, name: null, cls, dir: e.oneway ? 1 : 0,
        lanes: path ? 1 : e.lanes, speed: e.speed, mask, walk: !ramp && !tunnel && e.kind !== 'skyway', bridge: elevated && !tunnel, tunnel,
        layer: tunnel ? -1 : e.kind === 'skyway' ? 2 : elevated ? 1 : 0, signals: [], isNew: true, uturn: false, closed: false,
      });
      from = to; line = [xy[to]];
    };
    for (let i = 1; i <= tail; i++) {
      const a = stops[i - 1].p, b = stops[i].p;
      if (!elevated) {
        // A ground-level road makes a junction with each ground-level road it crosses.
        const hits: { t: number; at: Pt; q: Piece }[] = [];
        for (const q of pieces) {
          if (q.key === `n${e.id}` || q.bridge || q.tunnel || q.layer !== 0 || !q.mask) continue;
          for (let k = 1; k < q.line.length; k++) { const at = crossing(a, b, q.line[k - 1], q.line[k]); if (at) hits.push({ t: dist(a, at), at, q }); }
        }
        hits.sort((m, n) => m.t - n.t);
        for (const h of hits) {
          if (h.t < 3 || dist(h.at, b) < 3) continue;
          const now = nearest(h.at, (q) => q.key === h.q.key)!, n = split(now.piece, now.along);
          if (n !== from) { line.push(xy[n]); add(n); }
        }
      }
      line.push(b);
      if (i === tail || stops[i].node !== null) add(stops[i].node ?? newNode(b));
    }
  }

  // On a divided road the tapped point is on one side only. Join the other side too, or half the traffic could never use the new road.
  for (const e of edits) {
    if (e.type !== 'add' || e.kind === 'path' || e.kind === 'ramp' || e.oneway) continue; // a one-way road stays on the side it was drawn on
    for (const d of [e.pts[0], e.pts[e.pts.length - 1]]) {
      const at = proj.to(d.p), here = d.on ? nearest(at, (q) => q.key === d.on) : null;
      if (!here || here.away > 30 || !here.piece.dir) continue;
      const p = here.piece, other = nearest(at, (q) => q !== p && !q.isNew && q.mask > 0 && q.dir !== 0 && q.name === p.name && q.layer === p.layer && Math.abs(angleDiff(heading(p, at), heading(q, at))) > 2.4);
      if (!other || other.away > 60 || other.away < 1) continue;
      const n1 = split(p, here.along), n2 = split(other.piece, other.along); if (n1 === n2) continue;
      pieces.push({ ...p, key: `j${e.id}`, way: -e.id - 0.5, a: n1, b: n2, line: [xy[n1], xy[n2]], dir: 0, lanes: Math.max(2, e.lanes), speed: 30, cls: 'secondary_link', mask: p.mask | other.piece.mask, walk: false, signals: [], isNew: true, uturn: false, closed: false });
    }
  }

  const within = (t: Target) => {
    const name = t.slice(3), place = placeNamed(name); if (name && !place) return [];
    return pieces.filter((p) => p.mask > 0 && !p.isNew && (!place || inside(place.rings, proj.from(cutLine(p.line, lineLength(p.line) / 2)[2]))));
  };
  const plan = { made: 0, kept: 0 }, rounds: { id: number; at: Pt; size: number }[] = [];
  const select = (t: Target) => (t.startsWith('in:') ? within(t) : pieces.filter((p) => (t.startsWith('road:') ? p.name === t.slice(5) && p.mask > 0 : p.key === t)));
  for (const e of edits) {
    if (e.type === 'add' || e.type === 'uturn' || e.type === 'block' || e.type === 'light' || e.type === 'ban' || e.type === 'clear' || e.type === 'roundabout' || e.type === 'buslane' || e.type === 'bays' || e.type === 'green' || e.type === 'coding' || e.type === 'timer') continue;
    const hit = select(e.target);
    if (!hit.length) { warnings.push('One change points to a road that is no longer on this map, so it was skipped.'); continue; }
    if (e.type === 'close') for (const p of hit) p.closed = true;
    else if (e.type === 'lanes') for (const p of hit) { p.lanes = Math.max(1, e.lanes); p.guess = false; }
    else if (e.type === 'limit') for (const p of hit) p.mask = e.target.startsWith('in:') ? p.mask & e.mask : e.mask;
    else if (e.type === 'speed') for (const p of hit) p.speed = Math.max(5, e.speed);
    else if (e.target.startsWith('in:')) { const r = oneWayPlan(xy.length, pieces, hit, e.dir); plan.made += r.made; plan.kept += r.kept; }
    else if (e.target.startsWith('road:')) {
      const { value } = alongRoad(hit);
      for (const p of hit) { const [a, b] = value.get(p)!; p.dir = (b >= a ? 1 : -1) * e.dir; }
    } else for (const p of hit) p.dir = e.dir;
  }

  for (const e of edits) {
    if (e.type !== 'uturn') continue;
    const at = proj.to(e.at.p), hit = nearest(at, (q) => q.key === e.at.on && !q.closed);
    if (!hit || hit.away > 30) { warnings.push('A U-turn slot is not on an open road, so it was skipped.'); continue; }
    const p = hit.piece;
    if (p.dir === 0) { uturnNodes.add(split(p, hit.along)); continue; }
    const here = heading(p, at);
    const other = nearest(at, (q) => q !== p && !q.closed && q.mask > 0 && q.dir !== 0 && q.name === p.name && Math.abs(angleDiff(here, heading(q, at))) > 2.4);
    if (!other || other.away > 60) { warnings.push('A U-turn slot has no opposite lanes beside it, so it does nothing. This happens when the whole road is one-way.'); continue; }
    const n1 = split(p, hit.along), n2 = split(other.piece, other.along);
    pieces.push({ ...p, key: `u${e.id}`, way: -e.id, a: n1, b: n2, line: [xy[n1], xy[n2]], dir: 0, lanes: 2, speed: 15, cls: 'service',
      mask: p.mask | other.piece.mask, walk: false, signals: [], isNew: true, uturn: true, closed: false });
  }

  // A roundabout: roads are cut where they cross its circle, and a one-way ring joins them. Traffic keeps the middle on its left.
  for (const e of edits) {
    if (e.type !== 'roundabout') continue;
    const flat = (q: Piece) => q.mask > 0 && !q.closed && !q.uturn && !q.bridge && !q.tunnel && q.layer === 0, at = proj.to(e.at.p), arms = new Map<number, Set<Piece>>();
    for (const q of pieces) if (flat(q)) for (const n of [q.a, q.b]) if (dist(xy[n], at) < 45) (arms.get(n) ?? arms.set(n, new Set()).get(n)!).add(q);
    const mid = [...arms].filter(([, s]) => s.size > 2).sort((a, b) => dist(xy[a[0]], at) - dist(xy[b[0]], at))[0]; if (!mid) { warnings.push('A roundabout needs a street-level junction, so it was skipped.'); continue; }
    // The middle of all close junction points, so a divided road gets one ring around both sides.
    const close = [...arms.keys()].filter((n) => arms.get(n)!.size > 2 && dist(xy[n], xy[mid[0]]) < e.size), c: Pt = [close.reduce((s, n) => s + xy[n][0], 0) / close.length, close.reduce((s, n) => s + xy[n][1], 0) / close.length], R = e.size;
    const ring = new Set<number>(), inside_ = (q: Piece) => dist(cutLine(q.line, lineLength(q.line) / 2)[2], c) < R && q.line.every((p) => dist(p, c) < R + 1);
    for (const q of pieces.filter((p) => flat(p) && project(p.line, c).away < R)) {
      let cur = q; const cuts: number[] = []; let run = 0;
      for (let k = 1; k < q.line.length; k++) {
        const [a, b] = [q.line[k - 1], q.line[k]], dx = b[0] - a[0], dy = b[1] - a[1], fx = a[0] - c[0], fy = a[1] - c[1], A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), D = B * B - 4 * A * (fx * fx + fy * fy - R * R);
        if (A > 0 && D > 0) for (const t of [(-B - Math.sqrt(D)) / (2 * A), (-B + Math.sqrt(D)) / (2 * A)]) if (t >= 0 && t <= 1) cuts.push(run + t * Math.sqrt(A)); run += Math.sqrt(A);
      }
      for (const s of cuts.sort((x, y) => y - x)) ring.add(split(cur, s)); // from the far end, so earlier places stay right
    }
    const ends = [...ring].filter((n) => Math.abs(dist(xy[n], c) - R) < 5).sort((m, n) => bearing(c, xy[m]) - bearing(c, xy[n])); if (ends.length < 3) { warnings.push('There is no room for a roundabout there, so it was skipped.'); continue; }
    const gone = pieces.filter((q) => flat(q) && inside_(q)), arm = pieces.filter((q) => flat(q) && !gone.includes(q) && (ring.has(q.a) || ring.has(q.b))), best = arm.reduce((m, q) => (classInfo(q.cls).rank > classInfo(m.cls).rank ? q : m), arm[0] ?? gone[0]);
    pieces = pieces.filter((q) => !gone.includes(q)); const round = { ...best, way: -e.id, name: null, speed: 25, lanes: R >= 18 ? 2 : 1, mask: arm.reduce((m, q) => m | q.mask, 0) || best.mask, signals: [], isNew: true, uturn: false, closed: false, guess: false, cls: best.cls.replace('_link', '') };
    ends.forEach((n, i) => {
      const m = ends[(i + 1) % ends.length], a = bearing(c, xy[n]); let turn = bearing(c, xy[m]) - a; while (turn <= 0) turn += Math.PI * 2; const steps = Math.max(2, Math.ceil(turn / 0.3)), line: Pt[] = [xy[n]];
      for (let k = 1; k < steps; k++) { const v = a + (turn * k) / steps; line.push([c[0] + Math.cos(v) * R, c[1] + Math.sin(v) * R]); } line.push(xy[m]); pieces.push({ ...round, key: `r${e.id}`, a: n, b: m, line, dir: 1 });
    });
    // Trips that start or end in the middle use the nearest arm instead.
    for (const n of new Set(gone.flatMap((q) => [q.a, q.b]))) { signal.delete(n); if (ring.has(n)) continue; const near = ends.reduce((m, k) => (dist(xy[k], xy[n]) < dist(xy[m], xy[n]) ? k : m), ends[0]); pieces.push({ ...round, key: `s${e.id}`, cls: 'service', a: near, b: n, line: [xy[near], xy[n]], dir: 0, lanes: 2 }); }
    for (const n of ends) signal.delete(n); rounds.push({ id: e.id, at: c, size: R });
  }

  for (const e of edits) {
    if (e.type !== 'buslane') continue; let made = 0, thin = 0; const own = bit('bus') | bit('jeepney');
    for (const p of select(e.target)) {
      const each = p.dir ? p.lanes : p.lanes / 2; if (p.closed || p.uturn || !(p.mask & own)) continue; if (each < 2) { thin++; continue; }
      pieces.push({ ...p, key: `b${e.id}`, lanes: p.dir ? 1 : 2, mask: p.mask & own, bus: true }); p.lanes -= p.dir ? 1 : 2; p.mask &= ~own; p.jeeps = 0; made++;
    }
    if (!made) warnings.push('A bus lane needs at least two lanes each way, so nothing changed there.'); else if (thin) warnings.push('Parts of that road have one lane each way, so the bus lane stops there.');
  }

  for (const e of edits) if (e.type === 'bays' || e.type === 'green') { let n = 0; for (const p of select(e.target)) { if (p.closed || p.uturn) continue; if (e.type === 'green') { p.green = true; n++; } else if (p.jeeps) { p.jeeps = 0; n++; } } if (!n) warnings.push(e.type === 'bays' ? 'No jeepney route is mapped on that road, so loading bays change nothing there.' : 'That road could not get more green time.'); }

  const bans: MapData['restrictions'] = [], timers = new Map<number, Timer>();
  for (const e of edits) {
    if (e.type === 'block') {
      const hit = nearest(proj.to(e.at.p), (q) => q.key === e.at.on);
      if (!hit || hit.away > 30) { warnings.push('A road block is not on a road, so it was skipped.'); continue; }
      const len = lineLength(hit.piece.line), at = Math.max(4, Math.min(len - 4, hit.along));
      if (len < 10) { hit.piece.closed = true; continue; }
      const a = split(hit.piece, at - 4), mid = nearest(cutLine(hit.piece.line, lineLength(hit.piece.line))[2], (q) => q.key === e.at.on && q.a === a)?.piece ?? hit.piece;
      const width = Math.min(8, lineLength(mid.line)); split(mid, width); mid.closed = true;
    } else if (e.type === 'light') {
      const at = proj.to(e.at.p);
      if (!e.on) {
        let n = 0; for (const s of [...signal]) if (dist(xy[s], at) < LIGHT_M) { signal.delete(s); n++; }
        for (const p of pieces) if (p.signals.length) { const keep = p.signals.filter((s) => dist(cutLine(p.line, s)[2], at) >= LIGHT_M); n += p.signals.length - keep.length; p.signals = keep; }
        if (!n) warnings.push('There is no traffic light mapped at that spot, so nothing was removed.');
        continue;
      }
      const hit = nearest(at, (q) => q.key === e.at.on);
      if (!hit || hit.away > 30) { warnings.push('A traffic light is not on a road, so it was skipped.'); continue; }
      const len = lineLength(hit.piece.line); signal.add(hit.along < 25 && hit.along <= len / 2 ? hit.piece.a : hit.along > len - 25 ? hit.piece.b : split(hit.piece, hit.along));
    } else if (e.type === 'ban') {
      const a = pieces.filter((p) => p.key === e.from), b = pieces.filter((p) => p.key === e.to); let n = 0;
      for (const p of a) for (const q of b) for (const via of [p.a, p.b]) if (p !== q && (via === q.a || via === q.b)) { bans.push({ from: p.way, via, to: q.way, rule: 'no_turn' }); n++; }
      if (!n) warnings.push('Those two roads do not meet, so the turn ban does nothing.');
    }
  }

  // After every light is in place or gone, so a new light can have its own seconds too.
  for (const e of edits) if (e.type === 'timer') {
    const at = proj.to(e.at.p), t: Timer = { main: e.main, side: e.side, road: e.road }; let n = 0; for (const s of signal) if (dist(xy[s], at) < LIGHT_M) { timers.set(s, t); n++; }
    for (const p of pieces) if (p.signals.some((s) => dist(cutLine(p.line, s)[2], at) < LIGHT_M)) { p.timer = t; n++; } if (!n) warnings.push('There is no traffic light at one of the spots with a timer, so it does nothing.');
  }

  pieces = pieces.filter((p) => p.a !== p.b || lineLength(p.line) > 1);
  // Where a divided road leaves the map, drivers can still turn back at a later U-turn we cannot see. Without this, closing the last U-turn on the map would seem to trap everyone.
  {
    const [x0, y0] = proj.to([map.bbox[1], map.bbox[0]]), [x1, y1] = proj.to([map.bbox[3], map.bbox[2]]), rim = (n: number) => { const [x, y] = xy[n]; return x < x0 + 60 || x > x1 - 60 || y < y0 + 60 || y > y1 - 60; }, outs = new Set<number>(), ins = new Set<number>(), road = pieces.filter((p) => p.mask > 0 && !p.closed);
    for (const p of road) { if (p.dir >= 0) { outs.add(p.a); ins.add(p.b); } if (p.dir <= 0) { outs.add(p.b); ins.add(p.a); } }
    const every = road.filter((p) => p.dir !== 0 && p.name && classInfo(p.cls).rank >= 3), ends = every.flatMap((p) => { const n = p.dir > 0 ? p.b : p.a; return rim(n) && !outs.has(n) ? [{ p, n }] : []; }), starts = every.flatMap((p) => { const n = p.dir > 0 ? p.a : p.b; return rim(n) && !ins.has(n) ? [{ p, n }] : []; }), taken = new Set<number>();
    // A big road that leaves the map and comes back a little further on is one road. Joining it keeps its cars from being pushed off at a false end.
    ends.forEach(({ p, n }, i) => {
      if (classInfo(p.cls).rank < 5) return; const go = heading(p, xy[n]), on = starts.filter((c) => { const d = dist(xy[c.n], xy[n]); return c.p.name === p.name && !taken.has(c.n) && d > 1 && d < 900 && Math.abs(angleDiff(go, bearing(xy[n], xy[c.n]))) < 0.9 && Math.abs(angleDiff(go, heading(c.p, xy[c.n]))) < 1.4; }).sort((a, b) => dist(xy[a.n], xy[n]) - dist(xy[b.n], xy[n]))[0]; if (!on) return;
      taken.add(on.n); outs.add(n); ins.add(on.n); pieces.push({ ...p, key: `w${i}`, way: ONWARD, a: n, b: on.n, line: [xy[n], xy[on.n]], dir: 1, mask: p.mask & on.p.mask, walk: false, signals: [], isNew: false, uturn: true, far: dist(xy[n], xy[on.n]) * 1.1 });
    });
    const one = every.filter((p) => !p.cls.startsWith('motorway')) /* nobody turns back on an expressway */, leaves = one.flatMap((p) => { const n = p.dir > 0 ? p.b : p.a; return rim(n) && !outs.has(n) ? [{ p, n }] : []; }), comes = one.flatMap((p) => { const n = p.dir > 0 ? p.a : p.b; return rim(n) && !ins.has(n) ? [{ p, n }] : []; });
    leaves.forEach(({ p, n }, i) => { const back = comes.filter((c) => c.p.name === p.name && dist(xy[c.n], xy[n]) < 800).sort((a, b) => dist(xy[a.n], xy[n]) - dist(xy[b.n], xy[n]))[0]; if (back) pieces.push({ ...p, key: `o${i}`, way: -0.25, a: n, b: back.n, line: [xy[n], xy[back.n]], dir: 1, lanes: 1, speed: 25, cls: 'service', mask: p.mask & back.p.mask, walk: false, signals: [], isNew: false, uturn: true, guess: false, far: TURN_BEYOND }); });
  }
  const links: Link[] = [];
  pieces.forEach((p, i) => {
    if (p.closed || !p.mask) return;
    const len = p.far ?? Math.max(1, lineLength(p.line)), base = { piece: i, len, speed: p.cls.startsWith('motorway') ? p.speed : p.speed * STREET_PACE, mask: p.mask, rank: classInfo(p.cls).rank, uturn: p.uturn };
    const lanes = p.dir === 0 ? Math.max(1, p.lanes / 2) : p.lanes;
    if (p.dir >= 0) links.push({ ...base, from: p.a, to: p.b, back: false, lanes });
    if (p.dir <= 0) links.push({ ...base, from: p.b, to: p.a, back: true, lanes });
  });
  return { proj, xy, signal, timers, uturnNodes, pieces, links, restrictions: [...map.restrictions, ...bans], warnings, plan, rounds };
}

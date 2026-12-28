import type { Piece } from '../sim/network';
import type { Pt } from '../sim/types';
import { cutLine, lineLength, project } from '../sim/geo';

/** How far below the street a tunnel runs, how steep its way down may be at most, and the metres one ramp takes when there is room (about 7%, the most road guides want). The map does not say how deep real tunnels are, so this is only for looks. */
export const DEEP = 5.6, STEEP = 0.15, RAMP = 85;
/** One road that goes underground. `mouths` is where the roof starts and ends: outside it the way down lies open. An end with no room for a ramp has none. */
export interface Dive { key: string; line: Pt[]; total: number; half: number; lanes: number; oneway: boolean; start: [number, number]; mouths: [number, number]; pieces: string[]; isNew: boolean }

/** Metres below the street at a distance along the road. */
export function depthOf(d: Dive, s: number) {
  const one = (far: number, long: number) => { const t = Math.max(0, Math.min(1, far / (long || 1))), deep = Math.min(DEEP, long * STEEP); return far > long ? Math.min(DEEP, deep + (far - long) * STEEP) : deep * (0.35 * t + 0.65 * t * t * (3 - 2 * t)); };
  const [a, b] = d.start, [m, n] = d.mouths; return Math.min(m > a ? one(s - a, m - a) : DEEP, n < b ? one(b - s, b - n) : DEEP);
}
/** Whether a place on it is under its roof. */
export const roofed = (d: Dive, s: number) => s > d.mouths[0] && s < d.mouths[1];

/** The way down at each end of a new tunnel. It must be under before the first road it passes. `cross` lists where roads lie across it: metres along, and half their width. */
export function dig(line: Pt[], from: [number, number], cross: { s: number; half: number }[]): { start: [number, number]; mouths: [number, number] } {
  const total = lineLength(line), most = Math.min(RAMP, total * 0.4), a = from[0], b = total - from[1]; let m = a + most, n = b - most;
  for (const { s, half } of cross) { if (s > a + 6) m = Math.min(m, s - half - 1); if (s < b - 6) n = Math.max(n, s + half + 1); }
  return { start: [a, b], mouths: [m - a < 10 ? a : m, b - n < 10 ? b : n] };
}

/** Existing roads the map marks as running below the street. The roads leading to them slope down as far as they have no junction. */
export function dives(pieces: Piece[], half: (p: Piece) => number): Dive[] {
  const at = new Map<number, Piece[]>(); for (const p of pieces) if (p.mask && !p.uturn && !p.isNew) for (const n of [p.a, p.b]) (at.get(n) ?? at.set(n, []).get(n)!).push(p);
  const under = (p: Piece) => p.tunnel && p.layer < 0, used = new Set<Piece>(), out: Dive[] = [];
  for (const first of pieces) {
    if (!first.mask || first.isNew || !under(first) || used.has(first)) continue; used.add(first); let line = [...first.line], ends: [number, number] = [first.a, first.b]; const keys = [first.key], lanes = [first.lanes], halves = [half(first)];
    /** Adds the only other road at one end. */
    const grow = (end: 0 | 1, ok: (p: Piece) => boolean) => {
      const l = at.get(ends[end])!; if (l.length !== 2) return 0; const p = l.find((q) => !used.has(q)); if (!p || !ok(p)) return 0; used.add(p); const long = lineLength(p.line);
      const out_ = p.a === ends[end] ? p.line : [...p.line].reverse(); line = end ? [...line, ...out_.slice(1)] : [...[...out_].reverse(), ...line.slice(1)]; ends[end] = p.a === ends[end] ? p.b : p.a; keys.push(p.key); lanes.push(p.lanes); halves.push(half(p)); return long;
    };
    while (grow(0, under)); while (grow(1, under)); const covered = lineLength(line); const lead: [number, number] = [0, 0];
    for (const end of [0, 1] as const) for (let k = 0; k < 8 && lead[end] < RAMP; k++) { const g = grow(end, (p) => !p.tunnel && !p.bridge); if (!g) break; lead[end] += g; }
    // With a junction right at the mouth, the first metres inside the tunnel stay open instead when there are enough of them.
    const total = lineLength(line), m0 = lead[0], n0 = lead[0] + covered; if (covered < 8) continue;
    const start: [number, number] = [Math.max(0, m0 - RAMP), Math.min(total, n0 + RAMP)], mouths: [number, number] = [m0 - start[0] < 14 ? start[0] : m0, start[1] - n0 < 14 ? start[1] : n0];
    if (mouths[0] === start[0]) start[0] = mouths[0] = m0; if (mouths[1] === start[1]) start[1] = mouths[1] = n0;
    out.push({ key: first.key, line, total, half: Math.min(...halves), lanes: Math.min(...lanes), oneway: first.dir !== 0, start, mouths, pieces: keys, isNew: false });
  }
  return out;
}
/** Where a place on the road lies along it. */
export const alongOf = (d: Dive, p: Pt) => project(d.line, p).along;
/** The open way down at each end, from the street to the mouth. */
export function openings(d: Dive): Pt[][] {
  const part = (a: number, b: number) => { const [, rest] = cutLine(d.line, Math.max(0.01, a)); return cutLine(rest, Math.max(0.1, b - a))[0]; };
  return [...(d.mouths[0] > d.start[0] ? [part(d.start[0], d.mouths[0])] : []), ...(d.mouths[1] < d.start[1] ? [part(d.mouths[1], d.start[1]).reverse()] : [])];
}

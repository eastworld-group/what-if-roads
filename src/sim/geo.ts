import type { Pt } from './types';
export class Projection {
  private kx: number; private ky = 110574; private lon0: number; private lat0: number;
  constructor(bbox: number[]) {
    this.lat0 = (bbox[0] + bbox[2]) / 2; this.lon0 = (bbox[1] + bbox[3]) / 2;
    this.kx = 111320 * Math.cos((this.lat0 * Math.PI) / 180);
  }
  to = (p: Pt): Pt => [(p[0] - this.lon0) * this.kx, (p[1] - this.lat0) * this.ky];
  from = (p: Pt): Pt => [p[0] / this.kx + this.lon0, p[1] / this.ky + this.lat0];
}
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lineLength = (l: Pt[]) => l.reduce((s, p, i) => (i ? s + dist(l[i - 1], p) : 0), 0);
/** Closest place on a line: how far along it, and how far away. */
export function project(line: Pt[], p: Pt) {
  let best = { along: 0, away: Infinity, at: line[0] }, run = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], len = dist(a, b);
    const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len))) : 0;
    const at: Pt = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], away = dist(at, p);
    if (away < best.away) best = { along: run + t * len, away, at };
    run += len;
  }
  return best;
}
export function cutLine(line: Pt[], along: number): [Pt[], Pt[], Pt] {
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    const len = dist(line[i - 1], line[i]);
    if (run + len >= along || i === line.length - 1) {
      const t = len ? Math.min(1, (along - run) / len) : 0;
      const at: Pt = [line[i - 1][0] + t * (line[i][0] - line[i - 1][0]), line[i - 1][1] + t * (line[i][1] - line[i - 1][1])];
      return [[...line.slice(0, i), at], [at, ...line.slice(i)], at];
    }
    run += len;
  }
  throw new Error('empty line');
}
/** Where segments a-b and c-d cross, or null. */
export function crossing(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * rx, a[1] + t * ry] : null;
}
export const bearing = (a: Pt, b: Pt) => Math.atan2(b[1] - a[1], b[0] - a[0]);
export const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
/** A smooth line through the given points, as roads are built. Centripetal Catmull-Rom, a point about every `step` metres. */
export function smooth(pts: Pt[], step = 15): Pt[] {
  const p = pts.filter((q, i) => !i || dist(q, pts[i - 1]) > 0.5); if (p.length < 3) return p;
  const ends: Pt[] = [[2 * p[0][0] - p[1][0], 2 * p[0][1] - p[1][1]], ...p, [2 * p[p.length - 1][0] - p[p.length - 2][0], 2 * p[p.length - 1][1] - p[p.length - 2][1]]], out: Pt[] = [p[0]];
  for (let i = 1; i < ends.length - 2; i++) {
    const [a, b, c, d] = ends.slice(i - 1, i + 3), t0 = 0, t1 = t0 + Math.sqrt(dist(a, b)), t2 = t1 + Math.sqrt(dist(b, c)), t3 = t2 + Math.sqrt(dist(c, d)), n = Math.max(1, Math.round(dist(b, c) / step));
    const mix = (u: Pt, v: Pt, s: number, e: number, t: number): Pt => { const k = (t - s) / (e - s || 1); return [u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k]; };
    for (let k = 1; k <= n; k++) {
      if (k === n) { out.push(c); break; }
      const t = t1 + ((t2 - t1) * k) / n, A = mix(a, b, t0, t1, t), B = mix(b, c, t1, t2, t), C = mix(c, d, t2, t3, t); out.push(mix(mix(A, B, t0, t2, t), mix(B, C, t1, t3, t), t1, t2, t));
    }
  }
  return out;
}
/** Fewer points, keeping the shape within `tol` metres. */
export function simplify(l: Pt[], tol: number): Pt[] {
  if (l.length < 3) return l;
  let far = 0, at = 0; const ends: Pt[] = [l[0], l[l.length - 1]];
  for (let i = 1; i < l.length - 1; i++) { const d = project(ends, l[i]).away; if (d > far) { far = d; at = i; } }
  return far < tol ? ends : [...simplify(l.slice(0, at + 1), tol).slice(0, -1), ...simplify(l.slice(at), tol)];
}
/** Tightest bend on a line, in metres of radius, measured over stretches long enough to ignore tiny wobbles. */
export function tightest(l: Pt[], reach = 30): number {
  const len = lineLength(l); let r = Infinity;
  for (let s = reach; s < len - reach; s += 10) {
    const [a, b, c] = [s - reach, s, s + reach].map((q) => cutLine(l, q)[2]), x = dist(a, b), y = dist(b, c), z = dist(a, c), area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    if (area > 0.5) r = Math.min(r, (x * y * z) / (4 * area));
  }
  return r;
}
/** Small repeatable random numbers, so Before and After share the same luck. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

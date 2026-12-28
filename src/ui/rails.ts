import type { Pt } from '../sim/types';

/** One track of a real train line: places in metres, distance along it, and height above the street (below zero is underground). */
export interface Track { name: string; at: Pt[]; run: number[]; z: number[]; long: number; /** Whether trains carry passengers here now. */ open: boolean }
/** Rail height by level on the map. OpenStreetMap says what is raised, not how high, so this is only for looks. */
const HIGH = (level: number) => (level < 0 ? -9 : [0.1, 8.9, 11, 16, 21][Math.min(4, level)]);
/** MRT-7 is still being built, and the PNR lines are closed for works, so they get tracks without trains (checked December 2026). */
const OPEN = /^(LRT Line [12]|MRT Line 3)$/;

export function tracks(lines: { name: string; at: [number, number, number][] }[], to: (p: Pt) => Pt): Track[] {
  return lines.filter((l) => l.at.length > 1).map(({ name, at }) => {
    const pts: Pt[] = [], raw: number[] = [], run: number[] = []; let long = 0;
    at.forEach(([x, y, level], i) => {
      const p = to([x / 1e5, y / 1e5]); if (!i) { pts.push(p); raw.push(HIGH(level)); run.push(0); return; }
      const a = pts[pts.length - 1], d = Math.hypot(p[0] - a[0], p[1] - a[1]), n = Math.max(1, Math.ceil(d / 20)); if (d < 0.3) return;
      for (let k = 1; k <= n; k++) { pts.push([a[0] + ((p[0] - a[0]) * k) / n, a[1] + ((p[1] - a[1]) * k) / n]); raw.push(HIGH(level)); run.push(long + (d * k) / n); } long += d;
    });
    // Trains cannot climb steps, so each change of height is spread over a long slope.
    const z = raw.map((_, i) => { let sum = 0, w = 0; for (const way of [1, -1]) for (let j = way > 0 ? i : i - 1; j >= 0 && j < raw.length && Math.abs(run[j] - run[i]) < 150; j += way) { const k = 150 - Math.abs(run[j] - run[i]); sum += raw[j] * k; w += k; } return sum / w; });
    return { name, at: pts, run, z, long, open: OPEN.test(name) && long > 1500 };
  });
}
/** Place, height and direction at a distance along a track. */
export function onTrack(t: Track, s: number) {
  let lo = 0, hi = t.run.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t.run[m] <= s) lo = m; else hi = m; }
  const k = (s - t.run[lo]) / (t.run[hi] - t.run[lo] || 1), a = t.at[lo], b = t.at[hi]; return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, z: t.z[lo] + (t.z[hi] - t.z[lo]) * k, turn: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}
export interface Coach { x: number; y: number; z: number; turn: number; tilt: number; end: boolean }
const COACH = 20.3, COACHES = 4, SPEED = 13, APART = 1300;
/** Where each coach is after `t` seconds, near `mid`. Trains are only for looks: evenly spaced, at a steady speed, with no timetable. */
export function coaches(list: Track[], t: number, mid: Pt, reach: number): Coach[] {
  const out: Coach[] = []; list.forEach((k, line) => {
    if (!k.open) return; const n = Math.max(1, Math.round(k.long / APART)), gap = k.long / n;
    for (let i = 0; i < n; i++) { const front = (t * SPEED + i * gap + line * 431) % k.long, p = onTrack(k, front); if (Math.abs(p.x - mid[0]) > reach || Math.abs(p.y - mid[1]) > reach) continue;
      for (let c = 0; c < COACHES; c++) { const s = front - c * COACH - COACH / 2; if (s < 11 || s > k.long - 11) continue; const a = onTrack(k, s - 7), b = onTrack(k, s + 7), z = (a.z + b.z) / 2; if (z < -0.2) continue; const back = c === COACHES - 1; out.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z, turn: Math.atan2(b.y - a.y, b.x - a.x) + (back ? Math.PI : 0), tilt: Math.atan2(b.z - a.z, 14) * (back ? -1 : 1), end: back || !c }); } }
  }); return out;
}

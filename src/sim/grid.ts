import { bit, type Pt } from './types';
import { alongRoad, type Piece } from './network';
import { cutLine, lineLength } from './geo';

/** Which connected loop each junction is in: from any junction in a loop you can drive to every other and back. */
export function loops(n: number, pieces: Piece[], mask: number): Int32Array {
  const out: number[][] = Array.from({ length: n }, () => []); for (const p of pieces) if (!p.closed && p.mask & mask) { if (p.dir >= 0) out[p.a].push(p.b); if (p.dir <= 0) out[p.b].push(p.a); }
  const id = new Int32Array(n).fill(-1), low = new Int32Array(n), at = new Int32Array(n).fill(-1), next = new Int32Array(n), open: number[] = [], path: number[] = []; let count = 0, group = 0;
  for (let s = 0; s < n; s++) {
    if (at[s] >= 0) continue; path.push(s);
    while (path.length) {
      const v = path[path.length - 1]; if (at[v] < 0) { at[v] = low[v] = count++; open.push(v); }
      if (next[v] < out[v].length) { const w = out[v][next[v]++]; if (at[w] < 0) path.push(w); else if (id[w] < 0) low[v] = Math.min(low[v], at[w]); continue; }
      path.pop(); if (path.length) { const u = path[path.length - 1]; low[u] = Math.min(low[u], low[v]); }
      if (low[v] === at[v]) { let w; do { w = open.pop()!; id[w] = group; } while (w !== v); group++; }
    }
  }
  return id;
}

/**
 * Makes many two-way streets one-way at once. Neighbouring parallel streets run opposite ways, like a real one-way plan.
 * A street stays two-way where one-way would trap someone, such as a dead end or the only way out.
 */
export function oneWayPlan(n: number, all: Piece[], chosen: Piece[], first: 1 | -1): { made: number; kept: number } {
  const free = chosen.filter((p) => p.dir === 0 && p.mask && !p.closed && !p.uturn && p.a !== p.b), masks = [bit('car'), bit('tricycle')], before = masks.map((m) => loops(n, all, m));
  const streets = new Map<string, Piece[]>(); for (const p of free) { const k = p.name ?? `w${p.way}`; (streets.get(k) ?? streets.set(k, []).get(k)!).push(p); }
  const order = [...streets.values()].map((ps) => ({ ps, len: ps.reduce((s, p) => s + lineLength(p.line), 0) })).sort((a, b) => b.len - a.len);
  /** Points of streets already given a direction: place, and the way traffic runs there. */
  const seen = new Map<string, [number, number, number, number, number][]>(), R = 160, cell = (v: number) => Math.floor(v / R); let street = 0;
  for (const { ps } of order) {
    street++; const run = new Map<Piece, 1 | -1>(); if (ps.length === 1) run.set(ps[0], 1); else { const { value } = alongRoad(ps); for (const p of ps) { const [a, b] = value.get(p)!; run.set(p, b >= a ? 1 : -1); } }
    const marks: [Pt, number, number][] = []; for (const p of ps) { const len = lineLength(p.line), k = Math.max(1, Math.round(len / 60)), s = run.get(p)!; for (let i = 0; i < k; i++) { const m = (len * (i + 0.5)) / k, a = cutLine(p.line, Math.max(0, m - 4))[2], b = cutLine(p.line, Math.min(len, m + 4))[2], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; marks.push([[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ((b[0] - a[0]) / d) * s, ((b[1] - a[1]) / d) * s]); } }
    let vote = 0; for (const [[x, y], u, v] of marks) { let near = R, say = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [X, Y, U, V] of seen.get(`${cell(x) + i},${cell(y) + j}`) ?? []) { const d = Math.hypot(X - x, Y - y), same = u * U + v * V; if (d < near && Math.abs(same) > 0.85) { near = d; say = same; } } vote -= say; }
    const flip = (Math.abs(vote) > 1e-6 ? (vote > 0 ? 1 : -1) : first) as 1 | -1; for (const p of ps) p.dir = run.get(p)! * flip;
    for (const [[x, y], u, v] of marks) { const k = `${cell(x)},${cell(y)}`; (seen.get(k) ?? seen.set(k, []).get(k)!).push([x, y, u * flip, v * flip, street]); }
  }
  // Give back two-way traffic wherever a loop was broken, until everyone who could drive out and back still can.
  for (let again = true; again; ) {
    again = false;
    masks.forEach((m, i) => { const now = loops(n, all, m); for (const p of free) if (p.dir !== 0 && p.mask & m && before[i][p.a] === before[i][p.b] && now[p.a] !== now[p.b]) { p.dir = 0; again = true; } });
  }
  let made = 0, kept = 0; for (const p of free) { const l = lineLength(p.line); if (p.dir) made += l; else kept += l; } return { made, kept };
}

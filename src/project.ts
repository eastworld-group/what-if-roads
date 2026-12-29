import type { Edit, Pt } from './sim/types';
import type { Network, Piece } from './sim/network';
import type { Scene } from './sim/compare';
import { classInfo } from './sim/assumptions';
import { cutLine, lineLength, project } from './sim/geo';

/** What one change did, for the person who made it: what it joins, who uses it, and what happens on the streets beside it. */
export interface Street { name: string; before: number; after: number; was: number; now: number }
export interface Project {
  id: number; /** Names of the roads at its two ends. */ joins: [string, string] | null; metres: number;
  /** Vehicles an hour on its busiest part, both ways together, its speed, and how full it is. */ cars: number; kmh: number; full: number;
  /** The road that was changed, when the project is a change to a road that was there already. */ road: Street | null;
  /** Streets within `NEAR` metres whose traffic changed most, and all of them together. */ near: Street[]; around: { was: number; now: number } | null;
  /** The nearest street that is jammed after the change. */ jam: string | null;
}
export const NEAR = 500;
const middle = (p: Piece) => cutLine(p.line, lineLength(p.line) / 2)[2], apart = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

interface Sum { m: number; v: number; h: number }
/** Vehicles an hour and speed for each piece of road that is long enough to matter, added up under a name. */
function add(into: Map<string, Sum>, name: string, sc: Scene, i: number, len: number) {
  const L = sc.links.length; let s = 0, c = 0; for (let b = 3; b < 12; b++) { const v = sc.speed[b * L + i]; if (v) { s += v; c++; } }
  const q = into.get(name) ?? into.set(name, { m: 0, v: 0, h: 0 }).get(name)!; q.m += len; q.v += sc.cars[i] * len; q.h += (sc.cars[i] * len) / 1000 / Math.max(1, c ? s / c : 30);
}
const speed = (q?: Sum) => (q && q.h ? q.v / 1000 / q.h : 0), flow = (q?: Sum) => (q && q.m ? q.v / q.m : 0);

const pace = (sc: Scene, i: number) => { let s = 0, c = 0; for (let b = 3; b < 12; b++) { const v = sc.speed[b * sc.links.length + i]; if (v) { s += v; c++; } } return c ? s / c : 0; };
/** Speed on the same streets, before and after, giving each street the same weight both times. Otherwise cars moving to a small street would look like every street getting slower. */
function alike(was: { net: Network; scene: Scene }, now: { net: Network; scene: Scene }, close: (p: Piece) => boolean) {
  const old = new Map<string, { t: number; m: number; c: number }>(), key = (n: Network, l: Scene['links'][number]) => `${n.pieces[l.piece].key}|${l.back}`, ok = (p: Piece) => !p.far && !p.uturn && !p.isNew && close(p);
  was.scene.links.forEach((l, i) => { const p = was.net.pieces[l.piece], v = pace(was.scene, i); if (!v || !ok(p)) return; const m = lineLength(p.line), q = old.get(key(was.net, l)) ?? { t: 0, m: 0, c: 0 }; q.t += m / v; q.m += m; q.c += was.scene.cars[i] * m; old.set(key(was.net, l), q); });
  let road = 0, a = 0, b = 0; now.scene.links.forEach((l, i) => { const p = now.net.pieces[l.piece], v = pace(now.scene, i), q = old.get(key(now.net, l)); if (!v || !q || !ok(p)) return; const m = lineLength(p.line), w = (now.scene.cars[i] + q.c / q.m) * m; road += w; a += (w * q.t) / q.m; b += w / v; });
  return road ? { was: road / a, now: road / b } : null;
}

export function projects(edits: Edit[], was: { net: Network; scene: Scene }, now: { net: Network; scene: Scene }, capacity: ArrayLike<number>): Project[] {
  const { net, scene } = now, L = scene.links.length;
  return edits.flatMap((e): Project[] => {
    if (e.type === 'clear' || e.type === 'coding' || ('target' in e && e.target.startsWith('in:'))) return []; // these change the whole map
    const made = new Set(net.pieces.filter((p) => p.isNew && p.way === -e.id)), aim = 'target' in e ? e.target : null, mine = (p: Piece) => !!aim && (aim.startsWith('road:') ? p.name === aim.slice(5) && p.mask > 0 : p.key === aim);
    const spots: Pt[] = e.type === 'add' ? e.pts.map((d) => net.proj.to(d.p)) : 'at' in e ? [net.proj.to(e.at.p)] : [...made, ...was.net.pieces.filter(mine)].flatMap((p) => p.line);
    if (e.type === 'ban') spots.push(...net.pieces.filter((p) => p.key === e.from).map(middle)); if (!spots.length) return [];
    const box = [Math.min(...spots.map((p) => p[0])) - NEAR, Math.min(...spots.map((p) => p[1])) - NEAR, Math.max(...spots.map((p) => p[0])) + NEAR, Math.max(...spots.map((p) => p[1])) + NEAR], path = made.size ? [...made].flatMap((p) => p.line) : spots;
    const close = (p: Piece) => { const c = middle(p); return c[0] > box[0] && c[0] < box[2] && c[1] > box[1] && c[1] < box[3] && path.some((q) => apart(q, c) < NEAR); };
    // The new road itself: each piece may carry a different load, so the busiest one speaks for it.
    const each = new Map<Piece, number>(), own = new Map<string, Sum>(); let full = 0;
    scene.links.forEach((l, i) => { const p = net.pieces[l.piece]; if (!made.has(p)) return; each.set(p, (each.get(p) ?? 0) + scene.cars[i]); full = Math.max(full, scene.cars[i] / (capacity[i] || 1)); add(own, 'it', scene, i, lineLength(p.line)); });
    const sum = (n: Network, sc: Scene) => { const by = new Map<string, Sum>(), road = new Map<string, Sum>(); sc.links.forEach((l, i) => { const p = n.pieces[l.piece]; if (!p || p.far || p.uturn || p.isNew) return; const len = lineLength(p.line); if (mine(p)) add(road, 'it', sc, i, len); if (!close(p)) return; if (p.name && !mine(p) && classInfo(p.cls).rank >= 1 && !p.cls.endsWith('_link')) add(by, p.name, sc, i, len); }); return { by, road: road.get('it') }; };
    const a = sum(was.net, was.scene), b = sum(net, scene), street = (name: string, x?: Sum, y?: Sum): Street => ({ name, before: flow(x), after: flow(y), was: speed(x), now: speed(y) });
    const near = [...a.by].map(([name, q]) => ({ s: street(name, q, b.by.get(name)), m: q.m })).filter(({ s, m }) => m > 120 && Math.abs(s.after - s.before) >= Math.max(60, s.before * 0.1)).sort((x, y) => Math.abs(y.s.after - y.s.before) - Math.abs(x.s.after - x.s.before)).slice(0, 4).map((q) => q.s);
    let jam: string | null = null, least = NEAR; scene.links.forEach((l, i) => { const p = net.pieces[l.piece]; if (!p.name || p.far || !scene.cars[i] || !close(p)) return; let bad = 0; for (let k = 3; k < 12; k++) if (scene.level[k * L + i] === 3) bad++; const c = middle(p), d = Math.min(...path.map((q) => apart(q, c))); if (bad >= 5 && d < least) { least = d; jam = p.name; } });
    let joins: Project['joins'] = null; if (e.type === 'add') { const name = (d: { p: Pt; on?: string }) => { const at = net.proj.to(d.p), on = net.pieces.find((p) => p.key === d.on)?.name; if (on) return on; let best = '', far = 200; for (const p of net.pieces) if (p.name && !p.isNew && p.mask && !p.tunnel) { const r = project(p.line, at).away; if (r < far) { far = r; best = p.name; } } return best; }; const x = name(e.pts[0]), y = name(e.pts[e.pts.length - 1]); if (x && y && x !== y) joins = [x, y]; }
    return [{ id: e.id, joins, metres: [...made].reduce((s, p) => s + lineLength(p.line), 0), cars: Math.max(0, ...each.values()), kmh: speed(own.get('it')), full, road: aim ? street(aim.startsWith('road:') ? aim.slice(5) : was.net.pieces.find(mine)?.name ?? 'This road', a.road, b.road) : null, near, around: alike(was, now, close), jam }];
  });
}

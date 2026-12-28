import type { MapData, Pt } from '../sim/types';
import { PATH_CLASSES, classInfo } from '../sim/assumptions';
import { cutLine, dist, lineLength, project } from '../sim/geo';
import type { Network, Piece } from '../sim/network';
import type { Scene } from '../sim/compare';

const TRAFFIC = ['', '#2f9e5b', '#ef8e1b', '#d63b3b'];
const CAR_COLOURS = ['#33506b', '#7a4b94', '#1f7f86', '#54606b'];
const SIZE: Pt[] = [[4.4, 1.9], [7, 2.2], [11, 2.7], [9, 2.6], [2.8, 1.5], [2.1, 0.8]]; // length, width in metres
export interface Sketch { pts: Pt[]; kind: string }

/** Draws the map and handles drag, pinch and tap. World units are metres. */
export class MapView {
  private g: CanvasRenderingContext2D; private w = 0; private h = 0; private x = 0; private y = 0; scale = 0.2; private dirty = true;
  private tiles = new Map<string, Path2D>(); private water = new Path2D(); private box: Pt[] = [];
  private net!: Network; private shapes: { p: Piece; path: Path2D; box: number[]; len: number }[] = [];
  sketch: Sketch | null = null; picked = new Set<Piece>(); alerts: [number, number][] = [];
  scene: Scene | null = null; sceneNet: Network | null = null; time = 0; onTap: (p: Pt) => void = () => {};

  constructor(private canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.listen();
    const loop = () => { if (!canvas.isConnected && this.w) return; if (this.dirty) { this.dirty = false; this.draw(); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  redraw() { this.dirty = true; }
  private resize() {
    const r = this.canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    if (!r.width) return;
    const first = !this.w; this.w = r.width; this.h = r.height; this.canvas.width = r.width * d; this.canvas.height = r.height * d;
    if (first && this.box.length) this.fit(); this.redraw();
  }
  setMap(map: MapData, net: Network) {
    const poly = (path: Path2D, l: Pt[]) => { l.forEach((p, i) => (i ? path.lineTo(p[0], -p[1]) : path.moveTo(p[0], -p[1]))); path.closePath(); };
    for (const b of map.buildings) { const l = b.map(net.proj.to), k = `${Math.floor(l[0][0] / 500)},${Math.floor(-l[0][1] / 500)}`; let t = this.tiles.get(k); if (!t) this.tiles.set(k, (t = new Path2D())); poly(t, l); }
    for (const w of map.water) poly(this.water, w.map(net.proj.to));
    this.box = [net.proj.to([map.bbox[1], map.bbox[0]]), net.proj.to([map.bbox[3], map.bbox[2]])];
    this.setNet(net); if (this.w) this.fit();
  }
  setNet(net: Network) {
    this.net = net;
    this.shapes = net.pieces.map((p) => { const path = new Path2D(), b = [Infinity, Infinity, -Infinity, -Infinity];
      p.line.forEach(([x, y], i) => { if (i) path.lineTo(x, -y); else path.moveTo(x, -y); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], -y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], -y); });
      return { p, path, box: b, len: lineLength(p.line) }; }).sort((a, b) => a.p.layer - b.p.layer || classInfo(a.p.cls).rank - classInfo(b.p.cls).rank);
    this.redraw();
  }
  fit() { const [a, b] = this.box; this.scale = Math.max(this.w / (b[0] - a[0]), this.h / (b[1] - a[1])) * 1.15; this.x = (a[0] + b[0]) / 2; this.y = -(a[1] + b[1]) / 2; this.redraw(); }
  focus(pts: Pt[]) {
    if (!pts.length) return;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => -p[1]), w = Math.max(...xs) - Math.min(...xs) + 500, h = Math.max(...ys) - Math.min(...ys) + 500;
    this.x = (Math.max(...xs) + Math.min(...xs)) / 2; this.y = (Math.max(...ys) + Math.min(...ys)) / 2; this.scale = Math.min(3, this.w / w, this.h / h); this.redraw();
  }
  world(sx: number, sy: number): Pt { return [(sx - this.w / 2) / this.scale + this.x, -((sy - this.h / 2) / this.scale + this.y)]; }
  screen(p: Pt): Pt { return [(p[0] - this.x) * this.scale + this.w / 2, (-p[1] - this.y) * this.scale + this.h / 2]; }
  /** Closest road to a tap, within a finger's width. */
  hit(at: Pt, ok: (p: Piece) => boolean) {
    const reach = 24 / this.scale; let best: { piece: Piece; at: Pt; score: number } | null = null;
    for (const s of this.shapes) {
      if (at[0] < s.box[0] - reach || at[0] > s.box[2] + reach || -at[1] < s.box[1] - reach || -at[1] > s.box[3] + reach || !ok(s.p)) continue;
      const r = project(s.p.line, at); if (r.away > reach) continue;
      const score = r.away - classInfo(s.p.cls).rank * reach * 0.06; if (!best || score < best.score) best = { piece: s.p, at: r.at, score };
    }
    return best;
  }
  private zoom(f: number, sx: number, sy: number) {
    const a = this.world(sx, sy); this.scale = Math.min(12, Math.max(0.02, this.scale * f)); const b = this.world(sx, sy);
    this.x += a[0] - b[0]; this.y -= a[1] - b[1]; this.redraw();
  }
  private listen() {
    const c = this.canvas, on = new Map<number, Pt>(); let moved = 0;
    const local = (e: PointerEvent | WheelEvent): Pt => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); if (!on.size) moved = 0; else moved = 99; on.set(e.pointerId, local(e)); });
    c.addEventListener('pointermove', (e) => {
      const was = on.get(e.pointerId); if (!was) return; const now = local(e);
      if (on.size === 1) { moved += dist(was, now); if (moved > 8) { this.x -= (now[0] - was[0]) / this.scale; this.y -= (now[1] - was[1]) / this.scale; this.redraw(); } }
      else { const other = [...on].find(([id]) => id !== e.pointerId)![1], mid: Pt = [(now[0] + other[0]) / 2, (now[1] + other[1]) / 2];
        this.x -= (now[0] - was[0]) / 2 / this.scale; this.y -= (now[1] - was[1]) / 2 / this.scale; this.zoom(dist(now, other) / Math.max(1, dist(was, other)), ...mid); }
      on.set(e.pointerId, now);
    });
    const up = (e: PointerEvent) => { const p = on.get(e.pointerId); on.delete(e.pointerId); if (p && e.type === 'pointerup' && !on.size && moved <= 8) this.onTap(this.world(...p)); };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0015), ...local(e)); }, { passive: false });
  }

  private draw() {
    if (!this.net || !this.w) return;
    const g = this.g, d = this.canvas.width / this.w, s = this.scale, px = 1 / s;
    const x0 = this.x - this.w / 2 / s, x1 = this.x + this.w / 2 / s, y0 = this.y - this.h / 2 / s, y1 = this.y + this.h / 2 / s;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#f6efdf'; g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(d * s, 0, 0, d * s, d * (this.w / 2 - this.x * s), d * (this.h / 2 - this.y * s)); g.lineJoin = g.lineCap = 'round';
    g.fillStyle = '#cfe3e6'; g.fill(this.water);
    if (s > 0.12) { g.fillStyle = '#fff'; g.strokeStyle = '#e6dcc8'; g.lineWidth = px;
      for (const [k, t] of this.tiles) { const [cx, cy] = k.split(',').map((v) => +v * 500); if (cx < x1 + 200 && cx + 700 > x0 && cy < y1 + 200 && cy + 700 > y0) { g.fill(t); if (s > 0.5) g.stroke(t); } } }
    const seen = this.shapes.filter((q) => q.box[0] < x1 && q.box[2] > x0 && q.box[1] < y1 && q.box[3] > y0);
    const width = (p: Piece) => Math.max(PATH_CLASSES.has(p.cls) ? 2 : p.lanes * 3.2, (p.isNew ? 5 : 1 + classInfo(p.cls).rank * 0.75) * px);
    const show = (p: Piece) => p.isNew || s > 0.25 || (classInfo(p.cls).rank >= 2 && !PATH_CLASSES.has(p.cls)) || (s > 0.1 && classInfo(p.cls).rank >= 1 && !PATH_CLASSES.has(p.cls));
    const drawn = seen.filter((q) => show(q.p) && !q.p.tunnel);
    for (const bridges of [false, true]) {
      const set = drawn.filter((q) => q.p.bridge === bridges);
      for (const q of set) if (bridges || s > 0.5) { g.strokeStyle = bridges ? '#7e857f' : '#c9c3b6'; g.lineWidth = width(q.p) + 2.5 * px; g.stroke(q.path); }
      for (const q of set) {
        const p = q.p, path = PATH_CLASSES.has(p.cls); g.lineWidth = width(p);
        g.strokeStyle = p.isNew ? '#1769ff' : path ? '#d9ccb0' : p.closed ? '#8b8b8b' : classInfo(p.cls).rank >= 3 ? '#a9aeab' : '#c6c8c2';
        g.setLineDash(path ? [5 * px, 5 * px] : p.closed ? [3 * px, 6 * px] : []); g.stroke(q.path);
      }
    }
    g.setLineDash([]);
    if (this.scene) this.traffic(px, new Set(seen.map((q) => q.p)));
    if (this.picked.size) { g.strokeStyle = '#0c47b8'; g.globalAlpha = 0.45; for (const q of seen) if (this.picked.has(q.p)) { g.lineWidth = width(q.p) + 8 * px; g.stroke(q.path); } g.globalAlpha = 1; }
    if (s > 0.45) this.arrows(drawn, px);
    if (this.sketch) {
      const l = this.sketch.pts; g.strokeStyle = '#1769ff'; g.lineWidth = 6 * px; g.setLineDash(this.sketch.kind === 'path' ? [8 * px, 8 * px] : []); g.beginPath();
      l.forEach((p, i) => (i ? g.lineTo(p[0], -p[1]) : g.moveTo(p[0], -p[1]))); g.stroke(); g.setLineDash([]);
      for (const p of l) { g.beginPath(); g.arc(p[0], -p[1], 7 * px, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3 * px; g.stroke(); }
    }
    g.fillStyle = '#c22f2f'; for (const a of this.alerts) { g.beginPath(); g.arc(a[0], -a[1], 4 * px, 0, 7); g.fill(); }
    this.names(drawn, d);
  }
  private place(p: Piece, len: number, share: number, back: boolean, side: number) {
    const k = Math.max(0, Math.min(1, back ? 1 - share : share)) * len, a = cutLine(p.line, Math.max(0, k - 1))[2], b = cutLine(p.line, Math.min(len, k + 1))[2];
    const ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]) + (back ? Math.PI : 0), x = (a[0] + b[0]) / 2, y = -(a[1] + b[1]) / 2;
    return [x - Math.sin(ang) * side, y + Math.cos(ang) * side, ang];
  }
  private traffic(px: number, seen: Set<Piece>) {
    const g = this.g, sc = this.scene!, net = this.sceneNet!, L = sc.links.length, bin = Math.min(sc.bins - 1, Math.floor(this.time / 300));
    // Slow is dashed and jammed is thick, so colour is never the only sign.
    for (const want of [1, 2, 3]) {
      g.strokeStyle = TRAFFIC[want]; g.lineWidth = (want === 3 ? 6 : want === 2 ? 4.5 : 2.5) * px; g.setLineDash(want === 2 ? [9 * px, 6 * px] : []); g.lineCap = 'butt'; g.beginPath();
      for (let i = 0; i < L; i++) {
        if (sc.level[bin * L + i] !== want) continue; const l = sc.links[i], p = net.pieces[l.piece];
        if (!seen.has(p)) continue; const off = p.dir === 0 ? Math.max(2.5 * px, p.lanes * 0.8) * (l.back ? -1 : 1) : 0;
        p.line.forEach((q, k) => { const a = p.line[Math.max(0, k - 1)], b = p.line[Math.min(p.line.length - 1, k + 1)], n = dist(a, b) || 1, x = q[0] + ((b[1] - a[1]) / n) * off, y = -(q[1] - ((b[0] - a[0]) / n) * off); if (k) g.lineTo(x, y); else g.moveTo(x, y); });
      }
      g.stroke();
    }
    g.setLineDash([]); g.lineCap = 'round';
    const near = this.scale > 1.2;
    sc.moving.forEach((m, i) => {
      const at = m.at; if (this.time < at[0] || this.time >= at[at.length - 1] || !at[at.length - 1]) return;
      let lo = 0, hi = at.length - 1; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (at[c] <= this.time) lo = c; else hi = c; }
      const l = sc.links[m.path[lo]], p = net.pieces[l.piece]; if (!seen.has(p)) return;
      const lanes = p.dir ? p.lanes : p.lanes / 2, side = p.dir ? ((i % Math.ceil(lanes)) - (lanes - 1) / 2) * 3 : 1.6 + (i % Math.ceil(lanes)) * 3;
      const [x, y, a] = this.place(p, lineLength(p.line), (this.time - at[lo]) / Math.max(1, at[lo + 1] - at[lo]), l.back, near ? side : 0);
      if (!near) { g.fillStyle = m.v === 1 ? '#d99a00' : '#26302e'; g.beginPath(); g.arc(x, y, 2.3 * px, 0, 7); g.fill(); return; }
      g.save(); g.translate(x, y); g.rotate(a); this.vehicle(m.v, i); g.restore();
    });
  }
  /** Simple top-down vehicles, facing right, in metres. */
  private vehicle(v: number, i: number) {
    const g = this.g, [l, w] = SIZE[v], box = (x: number, y: number, a: number, b: number, c: string, r = 0.4) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, a, b, r); g.fill(); };
    if (v === 5) { box(-l / 2, -0.25, l, 0.5, '#26302e'); box(-0.4, -0.4, 0.8, 0.8, '#d63b3b'); return; }
    if (v === 4) { box(-l / 2, -w / 2, l * 0.9, w * 0.62, '#2f7fb8'); box(-l / 2 + 0.3, w * 0.2, l * 0.9, 0.35, '#26302e'); return; }
    box(-l / 2, -w / 2, l, w, v === 0 ? CAR_COLOURS[i % 4] : v === 1 ? '#e2b01c' : v === 2 ? '#fff' : '#8a6a4a', 0.5);
    if (v === 0) { box(l * 0.08, -w * 0.4, 0.7, w * 0.8, '#d7e8ee', 0.2); box(-l * 0.36, -w * 0.38, 0.45, w * 0.76, '#d7e8ee', 0.2); }
    if (v === 1) { box(-l * 0.42, -w * 0.32, l * 0.62, w * 0.64, '#c63d2f', 0.2); box(l * 0.24, -w * 0.4, 0.5, w * 0.8, '#d7e8ee', 0.1); }
    if (v === 2) { box(-l * 0.44, -w * 0.36, l * 0.8, w * 0.72, '#1f7f86', 0.3); box(l * 0.41, -w * 0.4, 0.6, w * 0.8, '#26302e', 0.1); }
    if (v === 3) box(l * 0.24, -w / 2, l * 0.26, w, '#54606b', 0.4);
  }
  private arrows(drawn: typeof this.shapes, px: number) {
    const g = this.g; g.strokeStyle = '#fff'; g.lineWidth = 1.6 * px;
    for (const q of drawn) { if (!q.p.dir || q.len < 40 || !q.p.mask) continue; const n = Math.max(1, Math.floor((q.len * this.scale) / 110));
      for (let k = 0; k < n; k++) { const [x, y, a] = this.place(q.p, q.len, (k + 0.5) / n, q.p.dir < 0, 0), z = 4 * px; g.beginPath();
        g.moveTo(x - Math.cos(a - 0.6) * z, y - Math.sin(a - 0.6) * z); g.lineTo(x, y); g.lineTo(x - Math.cos(a + 0.6) * z, y - Math.sin(a + 0.6) * z); g.stroke(); } }
  }
  private names(drawn: typeof this.shapes, d: number) {
    const g = this.g, used: number[][] = [], count = new Map<string, number>(); g.setTransform(d, 0, 0, d, 0, 0); g.font = '600 11px -apple-system,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const q of [...drawn].sort((a, b) => classInfo(b.p.cls).rank - classInfo(a.p.cls).rank || b.len - a.len)) {
      const n = q.p.name; if (!n || (count.get(n) ?? 0) >= 2) continue; if (this.scale < 0.6 && classInfo(q.p.cls).rank < 3) break;
      const [wx, wy, a] = this.place(q.p, q.len, 0.5, false, 0), [x, y] = this.screen([wx, -wy]), w = g.measureText(n).width;
      if (x < 30 || x > this.w - 30 || y < 20 || y > this.h - 20 || used.some((u) => Math.abs(u[0] - x) < (u[2] + w) / 2 + 12 && Math.abs(u[1] - y) < 26)) continue;
      used.push([x, y, w]); count.set(n, (count.get(n) ?? 0) + 1); let r = a; while (r > Math.PI / 2) r -= Math.PI; while (r < -Math.PI / 2) r += Math.PI;
      g.save(); g.translate(x, y); g.rotate(r); g.strokeStyle = '#fffdf8'; g.lineWidth = 3.5; g.strokeText(n, 0, 0); g.fillStyle = '#3c4744'; g.fillText(n, 0, 0); g.restore(); if (used.length > 28) break;
    }
  }
}

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as gl from 'maplibre-gl';
import type { Kind, Pt } from '../sim/types';
import { cutLine, lineLength } from '../sim/geo';
import { heightOf, type Lift } from './lift';
import type { Home } from './homes';

/** One new raised road, in metres. `ends` are the heights of what it joins. `wet` says where it is above water, so a bridge gets its arch there. */
export interface Deck { id: number; kind: Kind; line: Pt[]; lanes: number; ends: [number, number]; wet: (p: Pt) => boolean; colour: string }
/** One existing bridge or flyover to draw. `clear` says whether a pier may stand at a spot. */
export interface Span { lift: Lift; half: number; colour: string; walk: boolean; clear: (p: Pt) => boolean }
/** A big building: outline, height, and a number that varies its colour and lit windows. */
export interface Block { id: number; ring: Pt[]; high: number; seed: number }
export type Hour = 'day' | 'sunset' | 'night'; export type Quality = 'low' | 'medium' | 'high';
export interface Mood { hour: Hour; quality: Quality; rain: boolean }
const STEP = 5;
type V = [number, number, number];
/** Sun, sky and ground colours for each time of day. `glow` is how strongly lamps and windows shine. */
const SKY: Record<Hour, { sun: string; power: number; from: V; sky: string; ground: string; fill: number; shade: number; glow: number }> = {
  day: { sun: '#fff1d6', power: 2.5, from: [-0.6, -0.5, 1], sky: '#e6f1ff', ground: '#c9c0ae', fill: 1.75, shade: 0.3, glow: 0 },
  sunset: { sun: '#ffb36b', power: 2.9, from: [-1, -0.25, 0.5], sky: '#cdc6e0', ground: '#bfa08c', fill: 1.45, shade: 0.4, glow: 0.45 },
  night: { sun: '#9db4ff', power: 0.7, from: [0.5, -0.45, 1], sky: '#56689f', ground: '#33385a', fill: 0.8, shade: 0.28, glow: 1 },
};
/** Shared by every material, so one change turns on all lamps and windows. */
const shine = { value: 0 }, lit = { value: 1 };
/** Plain drawn look with real light: `glow` marks lamps and windows, and `pane` (metres along, metres up, seed) draws windows on tall walls. */
function matter(panes = false) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.shine = shine; s.uniforms.lit = lit;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float glow; varying float vGlow; ${panes ? 'attribute vec3 pane; varying vec3 vPane;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvGlow = glow; ${panes ? 'vPane = pane;' : ''}\n#ifdef USE_INSTANCING\nvGlow *= step(0.35, fract(sin(dot(instanceMatrix[3].xy, vec2(12.9898, 78.233))) * 43758.5453)) ;\n#endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float shine, lit; varying float vGlow; ${panes ? 'varying vec3 vPane;' : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 lamp = vec3(1.0, 0.78, 0.45) * max(0.0, vGlow) + diffuseColor.rgb * max(0.0, -vGlow) * 0.55; // below zero: shines in its own colour\n${panes ? `if (vPane.y > 0.0) {
        vec2 at = vec2(vPane.x / 3.4, (vPane.y - 1.0) / 3.3), cell = floor(at), f = fract(at), w = fwidth(at); float soft = 1.0 - smoothstep(0.18, 0.55, max(w.x, w.y));
        float open = smoothstep(0.16 - w.x, 0.16 + w.x, f.x) * (1.0 - smoothstep(0.84 - w.x, 0.84 + w.x, f.x)) * smoothstep(0.22 - w.y, 0.22 + w.y, f.y) * (1.0 - smoothstep(0.82 - w.y, 0.82 + w.y, f.y)) * step(0.0, at.y);
        float luck = fract(sin(dot(cell + vPane.z * 17.0, vec2(12.9898, 78.233))) * 43758.5453); open = mix(0.4, open, soft);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.20, 0.32, 0.42), vec3(0.34, 0.48, 0.58), luck), open * 0.6);
        lamp += mix(vec3(1.0, 0.72, 0.38), vec3(0.78, 0.88, 1.0), step(0.86, luck)) * open * mix(0.2, step(0.66, luck) * (0.25 + luck * 0.45), soft);
      }
      diffuseColor.rgb *= vPane.y > 0.0 ? 0.80 + 0.20 * smoothstep(0.0, 9.0, vPane.y) : 1.0;` : ''}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lamp * shine * lit;');
  };
  m.customProgramCacheKey = () => (panes ? 'panes' : 'plain'); return m;
}
const PLAIN = matter(), PANES = matter(true);
/** Collects flat-coloured quads. */
class Shape {
  at: number[] = []; tint: number[] = []; glow: number[] = []; /** How much the next quads shine at night. */ lamp = 0;
  quad(a: V, b: V, c: V, d: V, colour: string, shade = 1) { const k = new THREE.Color(colour).multiplyScalar(shade); for (const p of [a, b, c, a, c, d]) { this.at.push(...p); this.tint.push(k.r, k.g, k.b); this.glow.push(this.lamp); } }
  /** A post or beam between two points, `w` metres thick. */
  beam(a: V, b: V, w: number, colour: string, deep = w) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], flat = Math.hypot(d[0], d[1]), n = Math.hypot(flat, d[2]) || 1, side: V = flat > 0.01 ? [-d[1] / flat, d[0] / flat, 0] : [1, 0, 0];
    const f = d.map((v) => v / n), up: V = [f[1] * side[2] - f[2] * side[1], f[2] * side[0] - f[0] * side[2], f[0] * side[1] - f[1] * side[0]];
    const c = (p: V, i: number, j: number): V => [0, 1, 2].map((q) => p[q] + (side[q] * i * w + up[q] * j * deep) / 2) as V, ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    ring.forEach(([i, j], q) => { const [k, l] = ring[(q + 1) % 4]; this.quad(c(a, i, j), c(a, k, l), c(b, k, l), c(b, i, j), colour); });
    this.quad(c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1), colour);
  }
  mesh() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.tint, 3)); g.setAttribute('glow', new THREE.Float32BufferAttribute(this.glow, 1)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, PLAIN); m.castShadow = m.receiveShadow = true; return m;
  }
}
/** One vehicle to draw: which model, where in metres, height, direction and size. */
export interface Car { model: number; x: number; y: number; z: number; turn: number; size: number }
const CARS = ['sedan', 'hatchback', 'stationwagon', 'taxi'], MOST = 900;
/** Vehicles the free model pack does not have, built from boxes, facing along x: jeepney, bus, truck, tricycle, motorcycle. */
function boxes(): THREE.Mesh[] {
  const make = (list: [number, number, number, number, number, number, string][]) => { const s = new Shape(); for (const [x0, x1, y, w, z0, z1, c] of list) s.beam([x0, y, (z0 + z1) / 2], [x1, y, (z0 + z1) / 2], w, c, z1 - z0); return s.mesh(); }, wheels = (l: number, w: number): [number, number, number, number, number, number, string][] => [-1, 1].flatMap((i) => [-1, 1].map((j): [number, number, number, number, number, number, string] => [i * l * 0.32 - 0.45, i * l * 0.32 + 0.45, j * (w / 2 - 0.1), 0.3, 0, 0.9, '#26302e']));
  return [
    make([...wheels(7, 2.1), [-3.4, 1.7, 0, 2.1, 0.5, 1.25, '#c8ced2'], [-3.4, 1.7, 0, 2.12, 1.25, 1.45, '#d3322d'], [-3.3, 1.6, 0, 1.95, 1.45, 2.05, '#33434d'], [-3.5, 2, 0, 2.2, 2.05, 2.35, '#f0b51f'], [1.7, 3.4, 0, 1.7, 0.5, 1.35, '#c8ced2'], [3.4, 3.55, 0, 1.4, 0.6, 1.2, '#f0b51f']]),
    make([...wheels(11, 2.7), [-5.5, 5.5, 0, 2.6, 0.5, 1.5, '#f4f6f6'], [-5.5, 5.5, 0, 2.62, 1.5, 2.5, '#2f4650'], [-5.5, 5.5, 0, 2.6, 2.5, 3.1, '#1f8a90']]),
    make([...wheels(9, 2.5), [2.2, 4.4, 0, 2.3, 0.6, 1.6, '#e8853a'], [2.3, 4.3, 0, 2.2, 1.6, 2.4, '#33434d'], [-4.5, 2, 0, 2.5, 0.8, 3.1, '#e9e6df']]),
    make([[-1.3, 1.2, 0.45, 0.4, 0.2, 0.9, '#26302e'], [-0.6, 0, 0.45, 0.5, 0.9, 1.6, '#d6493b'], [-1.1, 1.1, -0.5, 1.1, 0.3, 1.1, '#2f7fb8'], [-1.1, 0.8, -0.5, 1.1, 1.6, 1.75, '#f0b51f'], [-1.1, -0.9, -0.5, 1.1, 1.1, 1.6, '#2f7fb8']]),
    make([[-1, 1, 0, 0.35, 0.15, 0.85, '#26302e'], [-0.45, 0.1, 0, 0.5, 0.85, 1.5, '#3d6fb5'], [-0.3, 0, 0, 0.32, 1.5, 1.8, '#f4f6f6']]),
  ];
}
/** Reads each corner's colour from the pack's palette picture once, with soft shading, so cars draw like the rest of the map. */
function paint(g: THREE.BufferGeometry, skin: THREE.Texture | null) {
  const uv = g.getAttribute('uv'), out = new Float32Array(uv.count * 3), c = new THREE.Color('#8899a6'), pic = skin?.image as (CanvasImageSource & { width: number; height: number }) | undefined; let px: Uint8ClampedArray | null = null; const W = pic?.width ?? 0, H = pic?.height ?? 0;
  if (pic) { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d', { willReadFrequently: true })!; x.drawImage(pic, 0, 0); px = x.getImageData(0, 0, W, H).data; }
  for (let i = 0; i < uv.count; i++) {
    if (px) { const x = Math.min(W - 1, Math.max(0, Math.floor(uv.getX(i) * W))), y = Math.min(H - 1, Math.max(0, Math.floor(uv.getY(i) * H))), k = (y * W + x) * 4; c.setRGB(px[k] / 255, px[k + 1] / 255, px[k + 2] / 255, THREE.SRGBColorSpace); }
    out.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3)); g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(uv.count), 1)); g.deleteAttribute('uv'); return g;
}
const ROOFS = ['#c98b6d', '#a9b0b3', '#c7a878'], WALLS = ['#f6efe4', '#efe3d3', '#e7ebe6'], SHOWN = 9000;
/** A plain house one metre long, wide and high: pale walls, a pitched roof, and a few windows that light up at night. */
function house(kind: number) {
  const s = new Shape(), wall = WALLS[kind], roof = ROOFS[kind], e = 0.6, o = 0.54, v = (x: number, y: number, z: number): V => [x, y, z];
  for (const y of [-0.5, 0.5]) { s.quad(v(-0.5, y, 0), v(0.5, y, 0), v(0.5, y, e), v(-0.5, y, e), wall); s.lamp = 0.8; for (const x of [-0.28, 0.28]) s.quad(v(x - 0.1, y * 1.01, 0.22), v(x + 0.1, y * 1.01, 0.22), v(x + 0.1, y * 1.01, 0.44), v(x - 0.1, y * 1.01, 0.44), '#5d7482'); s.lamp = 0; }
  for (const x of [-0.5, 0.5]) { s.quad(v(x, -0.5, 0), v(x, 0.5, 0), v(x, 0.5, e), v(x, -0.5, e), wall); s.quad(v(x, -0.5, e), v(x, 0.5, e), v(x, 0, 1), v(x, 0, 1), wall); }
  s.quad(v(-o, -o, e - 0.03), v(o, -o, e - 0.03), v(o, 0, 1), v(-o, 0, 1), roof); s.quad(v(-o, o, e - 0.03), v(o, o, e - 0.03), v(o, 0, 1), v(-o, 0, 1), roof); return s.mesh();
}
/** A tree two metres wide and one high unit, scaled when placed. */
function tree(palm: boolean) {
  const s = new Shape(); s.beam([0, 0, 0], [palm ? 0.25 : 0, 0, palm ? 0.86 : 0.45], palm ? 0.12 : 0.18, '#8a6b4c');
  if (palm) { for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283, x = Math.cos(a), y = Math.sin(a); s.quad([0.25, 0, 0.88], [0.25 + x * 0.6 - y * 0.2, y * 0.6 + x * 0.2, 0.98], [0.25 + x * 1.15, y * 1.15, 0.72], [0.25 + x * 0.6 + y * 0.2, y * 0.6 - x * 0.2, 0.98], i % 2 ? '#5f9e4f' : '#6fae58'); } return s.mesh().geometry; }
  const ball = new THREE.IcosahedronGeometry(0.62, 1), p = ball.getAttribute('position'), v = (i: number): V => { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.16 * Math.sin(x * 7 + y * 5) * Math.cos(z * 6); return [x * k, y * k, 0.68 + z * k * 0.62]; };
  for (let i = 0; i < p.count; i += 3) { const a = v(i), b = v(i + 1), c = v(i + 2); s.quad(a, b, c, c, (a[2] + b[2] + c[2]) / 3 > 0.75 ? '#7dbb62' : '#5c9a4c'); } return s.mesh().geometry;
}
interface Built { deck: Deck; group: THREE.Group; grow: (k: number) => void }

function make(d: Deck): Built {
  const total = lineLength(d.line), n = Math.max(4, Math.ceil(total / STEP)), up = heightOf(d.kind, total, d.ends), half = d.kind === 'path' ? 3 : 4 + d.lanes * 1.4 /* as wide as the map draws its roads, a little more than life */, o = d.line[0];
  const spots = Array.from({ length: n + 1 }, (_, i) => { const s = (total * i) / n, p = cutLine(d.line, Math.min(total - 0.01, Math.max(0.01, s)))[2]; return { s, x: p[0] - o[0], y: p[1] - o[1], z: up(s), wet: d.wet(p) }; });
  const across = spots.map((_, i) => { const a = spots[Math.max(0, i - 1)], b = spots[Math.min(n, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [-(b.y - a.y) / l, (b.x - a.x) / l]; });
  const at = (i: number, side: number, lift = 0): V => [spots[i].x + across[i][0] * side, spots[i].y + across[i][1] * side, Math.max(0.1, spots[i].z + lift)];
  const halves = [new Shape(), new Shape()], legs = new Shape(), arch = new Shape(), mid = Math.floor(n / 2);
  const slab = (s: Shape, i: number) => {
    const j = i + 1; s.quad(at(i, -half), at(j, -half), at(j, half), at(i, half), d.colour);
    for (const q of [-half, half]) { s.quad(at(i, q, 0.9), at(j, q, 0.9), at(j, q, -1.3), at(i, q, -1.3), '#b8b3aa'); s.quad(at(i, q, 0.9), at(j, q, 0.9), at(j, q * 0.95, 0.9), at(i, q * 0.95, 0.9), '#dedad3'); }
    if (d.kind !== 'path' && d.lanes > 1 && i % 2 === 0) s.quad(at(i, -0.15, 0.06), at(j, -0.15, 0.06), at(j, 0.15, 0.06), at(i, 0.15, 0.06), '#8a7a5c');
  };
  for (let i = 0; i < mid; i++) slab(halves[0], i); for (let i = n - 1; i >= mid; i--) slab(halves[1], i);
  for (let i = 3; i < n - 2; i += 7) {
    const p = spots[i]; if (p.z < 3) continue; const low = p.z - 1.3;
    if (d.kind === 'skyway') { legs.beam([p.x, p.y, 0], [p.x, p.y, low - 1], 2.4, '#b9b4ab'); legs.beam(at(i, -half * 0.85, -2), at(i, half * 0.85, -2), 2.2, '#c6c1b8', 1.6); }
    else for (const q of half > 5 ? [-half * 0.6, half * 0.6] : [0]) { const [x, y] = at(i, q); legs.beam([x, y, 0], [x, y, low], 1.5, '#b9b4ab'); }
  }
  // Over a river, a bridge gets an arch on each side with hangers down to the road.
  // A stretch that runs along the water, not across it, stays a plain viaduct.
  const spans: [number, number][] = []; if (d.kind === 'bridge' || d.kind === 'path') spots.forEach((p, i) => { if (!p.wet) return; const s = spans[spans.length - 1]; if (s && i - s[1] < 5) s[1] = i; else spans.push([i, i]); });
  for (const [first, last] of spans) {
    if ((last - first) * STEP > 260 || total < 60) continue; const pad = Math.max(2, Math.ceil((60 / STEP - (last - first)) / 2)), a = Math.max(2, first - pad), b = Math.min(n - 2, last + pad); if (b - a < 6) continue;
    const rise = Math.min(22, Math.max(6, (b - a) * STEP * 0.17)), thick = d.kind === 'path' ? 0.7 : 1.3, crown = (i: number) => rise * 4 * ((i - a) / (b - a)) * (1 - (i - a) / (b - a));
    for (let i = a; i < b; i++) for (const q of [-half - 0.4, half + 0.4]) { arch.beam(at(i, q, crown(i)), at(i + 1, q, crown(i + 1)), thick, '#47667a'); if (i > a && (i - a) % 2 === 0) arch.beam(at(i, q, 0), at(i, q, crown(i)), 0.35, '#7f97a5'); }
  }
  // A small yellow crane stands beside the works until the road is open.
  const crane = new Shape(), c = at(mid, half + 9), tall = up(total / 2) + 24, reach = across[mid]; crane.beam([c[0], c[1], 0], [c[0], c[1], tall], 1.6, '#f2b705'); crane.beam([c[0] + reach[0] * 9, c[1] + reach[1] * 9, tall], [c[0] - reach[0] * 24, c[1] - reach[1] * 24, tall], 1.3, '#f2b705'); crane.beam([c[0] - reach[0] * 14, c[1] - reach[1] * 14, tall], [c[0] - reach[0] * 14, c[1] - reach[1] * 14, tall * 0.55], 0.3, '#444');
  const group = new THREE.Group(), parts = [...halves, legs, arch, crane].map((s) => s.mesh()); parts.forEach((m) => group.add(m)); group.position.set(o[0], o[1], 0);
  const cut = (m: THREE.Mesh, k: number) => m.geometry.setDrawRange(0, Math.round((m.geometry.getAttribute('position').count / 6) * Math.max(0, Math.min(1, k))) * 6);
  const grow = (k: number) => { parts[2].scale.z = Math.max(0.01, Math.min(1, k / 0.35)); cut(parts[0], (k - 0.25) / 0.5); cut(parts[1], (k - 0.25) / 0.5); cut(parts[3], (k - 0.7) / 0.3); parts[4].visible = k < 1; };
  grow(1); return { deck: d, group, grow };
}

/** Existing bridges of one part of the map as one mesh. The road surface can be coloured by traffic afterwards. */
const BLANK = new THREE.Color('#ffffff'), TILE = 700;
interface Tile { mesh: THREE.Mesh; /** Where each bridge's surface sits in the colour list: first corner, and how many slices of three strips. */ top: Map<string, [number, number]>; spans: Span[]; x: number; y: number }
function tile(list: Span[], x: number, y: number, rich: boolean): Tile {
  const s = new Shape(), top = new Map<string, [number, number]>();
  for (const { lift, half, colour, walk, clear } of list) {
    const { piece, total, up, open } = lift, l = piece.line, n = Math.max(2, Math.ceil(total / (rich ? 6 : 10))), spots = Array.from({ length: n + 1 }, (_, i) => { const q = (total * i) / n, p = cutLine(l, q)[2]; return { q, x: p[0] - x, y: p[1] - y, z: up(q) }; });
    const side = spots.map((_, i) => { const a = spots[Math.max(0, i - 1)], b = spots[Math.min(n, i + 1)], w = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [-(b.y - a.y) / w, (b.x - a.x) / w]; });
    const at = (i: number, k: number, z = 0): V => [spots[i].x + side[i][0] * k, spots[i].y + side[i][1] * k, Math.max(0.12, spots[i].z + z)];
    top.set(piece.key, [s.at.length / 3, n]); const thick = walk ? 0.6 : 1.3, wall = walk ? 1.1 : 0.85, face = walk ? '#c9c4ba' : '#b8b3aa';
    for (let i = 0; i < n; i++) for (const [a, b] of [[-1, -0.24], [-0.24, 0.24], [0.24, 1]]) s.quad(at(i, half * a), at(i + 1, half * a), at(i + 1, half * b), at(i, half * b), colour);
    for (let i = 0; i < n; i++) {
      const bare = (open[0] && spots[i].q < 14) || (open[1] && total - spots[i + 1].q < 14), w = bare ? 0 : wall;
      for (const k of [-half, half]) { s.quad(at(i, k, w), at(i + 1, k, w), at(i + 1, k, -thick), at(i, k, -thick), face); if (!bare && rich) { const e = k > 0 ? -0.35 : 0.35; s.quad(at(i, k, w), at(i + 1, k, w), at(i + 1, k + e, w), at(i, k + e, w), '#dedad2'); s.quad(at(i, k + e, w), at(i + 1, k + e, w), at(i + 1, k + e, 0), at(i, k + e, 0), '#cfcac1'); } }
      if (spots[i].z > 2.5) s.quad(at(i, -half, -thick), at(i + 1, -half, -thick), at(i + 1, half, -thick), at(i, half, -thick), '#96918a');
    }
    if (!walk && rich) {
      const lanes = Math.max(1, Math.round(piece.lanes)), gap = (half * 2 - 1.2) / lanes; s.lamp = 0.12;
      for (let j = 1; j < lanes; j++) { const k = -half + 0.6 + gap * j, centre = !piece.dir && j * 2 === lanes; for (let i = 0; i < n; i += centre ? 1 : 2) s.quad(at(i, k - 0.09, 0.05), at(i + 1, k - 0.09, 0.05), at(i + 1, k + 0.09, 0.05), at(i, k + 0.09, 0.05), centre ? '#e8c34a' : '#ffffff'); }
      s.lamp = 0;
    }
    for (let q = Math.min(16, total / 2), last = -99; q < total; q += 4) {
      const z = up(q), p = cutLine(l, q)[2]; if (z < 3 || q - last < (walk ? 22 : 34)) continue; const i = Math.min(n, Math.round((q / total) * n)), [nx, ny] = side[i], foot = (k: number): Pt => [p[0] + nx * k, p[1] + ny * k];
      const stand = (k: number, w: number, high: number) => { const f = foot(k); s.beam([f[0] - x, f[1] - y, 0], [f[0] - x, f[1] - y, high], w, '#bdb8af'); };
      if (clear(p)) { stand(0, walk ? 0.8 : 1.9, z - thick); if (!walk && half > 3) { const a = foot(-half * 0.8), b = foot(half * 0.8); s.beam([a[0] - x, a[1] - y, z - thick - 0.6], [b[0] - x, b[1] - y, z - thick - 0.6], 1.9, '#c8c3ba', 1.2); } last = q; }
      else if (!walk && clear(foot(half + 1.5)) && clear(foot(-half - 1.5))) { for (const k of [-half - 1.5, half + 1.5]) stand(k, 1.5, z - thick); const a = foot(-half - 1.5), b = foot(half + 1.5); s.beam([a[0] - x, a[1] - y, z - thick - 0.7], [b[0] - x, b[1] - y, z - thick - 0.7], 1.7, '#c8c3ba', 1.4); last = q; }
    }
  }
  const mesh = s.mesh(); mesh.position.set(x, y, 0); return { mesh, top, spans: list, x, y };
}
/** Big buildings of one part of the map: walls with windows, and a flat roof with a low edge. */
const FACE = ['#e9e2d6', '#dfe3e6', '#d8cdbd', '#cfd8de', '#ece7df', '#c8bfb3', '#b9c7d0'];
function walls(list: Block[], x: number, y: number) {
  const at: number[] = [], tint: number[] = [], pane: number[] = [], nor: number[] = [], k = new THREE.Color(), put = (p: V, n: V, c: THREE.Color, w: V) => { at.push(...p); nor.push(...n); tint.push(c.r, c.g, c.b); pane.push(...w); };
  for (const { ring, high, seed } of list) {
    const r = ring.map(([a, b]) => new THREE.Vector2(a - x, b - y)); if (THREE.ShapeUtils.isClockWise(r)) r.reverse(); k.set(FACE[Math.floor(seed * FACE.length)]); const roof = k.clone().lerp(BLANK, 0.25); let run = 0;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], w = a.distanceTo(b); if (w < 0.05) continue; const n: V = [(b.y - a.y) / w, -(b.x - a.x) / w, 0], u = run, v = run + w; run = Math.ceil((run + w) / 3.4) * 3.4;
      for (const [p, z, d] of [[a, 0, u], [b, 0, v], [b, high, v], [a, 0, u], [b, high, v], [a, high, u]] as [THREE.Vector2, number, number][]) put([p.x, p.y, z], n, k, [d, z + 0.01, seed]);
    }
    for (const t of THREE.ShapeUtils.triangulateShape(r, [])) for (const i of t) put([r[i].x, r[i].y, high], [0, 0, 1], roof, [0, -1, seed]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3)); g.setAttribute('pane', new THREE.Float32BufferAttribute(pane, 3)); g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(at.length / 3), 1));
  const m = new THREE.Mesh(g, PANES); m.position.set(x, y, 0); m.castShadow = m.receiveShadow = true; return m;
}
/** A soft round light on the ground, drawn once and reused. */
function pool() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,170,80,.8)'); g.addColorStop(0.4, 'rgba(255,150,62,.34)'); g.addColorStop(1, 'rgba(255,190,110,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide });
}
export interface Plant { x: number; y: number; size: number; palm: boolean; seed: number }
export interface Lamp { x: number; y: number; z: number; turn: number }
const TREES = 7000, LAMPS = 1600;

/** Everything in 3D inside the map, sharing its depth, so buildings and bridges hide each other correctly. All places are in metres on the map's own grid. */
export class DeckLayer implements gl.CustomLayerInterface {
  readonly id = 'decks'; readonly type = 'custom' as const; readonly renderingMode = '3d' as const;
  private built: Built[] = []; private pen: THREE.WebGLRenderer | null = null; private eye = new THREE.Camera(); private map: gl.Map | null = null; private from: (p: Pt) => Pt = (p) => p;
  private scene = new THREE.Scene(); private world = new THREE.Group(); private hub: Pt = [0, 0]; private stale = true; private turn = 0;
  private sun = new THREE.DirectionalLight(); private fill = new THREE.HemisphereLight();
  /** Lets shadows fall on the flat map below. */
  private shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ depthWrite: false }));
  mood: Mood = { hour: 'day', quality: 'medium', rain: false };
  constructor() {
    this.scene.add(this.world, this.sun, this.sun.target, this.fill, this.shade); this.fill.position.set(0, 0, 1); this.shade.renderOrder = 2; this.shade.receiveShadow = true; this.shade.position.z = 0.06; this.shade.scale.set(60000, 60000, 1); this.shade.frustumCulled = false;
    this.sun.castShadow = true; this.sun.shadow.normalBias = 0.35; this.sun.shadow.bias = -0.0006;
  }
  onAdd(map: gl.Map, context: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map; this.pen = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: context as WebGL2RenderingContext, antialias: true }); this.pen.autoClear = false; this.pen.shadowMap.type = THREE.PCFShadowMap; this.pen.shadowMap.autoUpdate = false;
    // The map draws 3D things in a slightly squeezed depth range. Shadows need the full range, or everything ends up in its own shade.
    const draw = this.pen.shadowMap.render, book = this.pen.shadowMap; book.render = (...a) => { const [n, f] = context.getParameter(context.DEPTH_RANGE); context.depthRange(0, 1); draw.apply(book, a); context.depthRange(n, f); }; this.setMood(this.mood);
  }
  setMood(m: Mood) {
    this.mood = { ...m }; const s = SKY[m.hour], wet = m.rain ? 0.72 : 1, soft = m.quality !== 'low'; this.sun.color.set(s.sun); this.sun.intensity = s.power * (m.rain ? 0.45 : 1); this.fill.color.set(s.sky); this.fill.groundColor.set(s.ground); this.fill.intensity = s.fill * (m.rain ? 1.05 : 1) + (soft ? 0 : 0.2);
    const cast = this.shade.material as THREE.ShadowMaterial; cast.opacity = s.shade * wet * (m.rain ? 0.5 : 1); cast.color.set(m.hour === 'night' ? '#05081c' : m.hour === 'sunset' ? '#3b2350' : '#1c2a44'); this.shade.visible = soft;
    shine.value = Math.max(s.glow, m.rain ? 0.35 : 0) * 1.5; const size = m.quality === 'high' ? 4096 : 2048; if (this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    if (this.pen && this.pen.shadowMap.enabled !== soft) { this.pen.shadowMap.enabled = soft; this.sun.castShadow = soft; PLAIN.needsUpdate = PANES.needsUpdate = true; }
    for (const g of this.night) { g.visible = shine.value > 0; const k = ((g as THREE.Mesh).material as THREE.MeshBasicMaterial); if (k.blending === THREE.AdditiveBlending) k.opacity = m.hour === 'night' ? 0.8 : 0.25; } this.touch();
  }
  private touch() { this.stale = true; this.map?.triggerRepaint(); }
  /** Vehicle models: four cars from the KayKit pack, then the box-built ones. */
  private fleet: THREE.InstancedMesh[] = []; private beams: THREE.InstancedMesh | null = null; private tails: THREE.InstancedMesh | null = null; private night: THREE.Object3D[] = []; private busy = false;
  private many(g: THREE.BufferGeometry, m: THREE.Material, n: number) { const f = new THREE.InstancedMesh(g, m, n); f.count = 0; f.frustumCulled = false; this.world.add(f); return f; }
  async load(base: string) {
    const load = new GLTFLoader(), sets = await Promise.all(CARS.map(async (n) => {
      const { scene } = await load.loadAsync(`${base}models/car_${n}.gltf`), parts: THREE.BufferGeometry[] = []; let skin: THREE.Texture | null = null; scene.updateMatrixWorld(true);
      scene.traverse((o) => { if (o instanceof THREE.Mesh) { const g = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); parts.push(g); skin ??= (o.material as THREE.MeshStandardMaterial).map; } });
      const g = mergeGeometries(parts); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 2); g.computeBoundingBox(); const b = g.boundingBox!, k = 4.5 / (b.max.x - b.min.x); g.translate(0, 0, -b.min.z); g.scale(k, k, k); return paint(g, skin);
    }));
    this.fleet = [...sets, ...boxes().map((m) => m.geometry)].map((g) => { const f = this.many(g, PLAIN, MOST); f.castShadow = true; f.receiveShadow = true; return f; });
    // Headlights fall on the road ahead at night, and two red lamps show behind.
    const flat = new THREE.PlaneGeometry(9, 4.6); flat.translate(6.6, 0, 0.12); this.beams = this.many(flat, pool(), MOST * 2); this.beams.renderOrder = 4;
    const red = new Shape(); red.lamp = 1.6; for (const y of [-0.6, 0.6]) red.quad([-2.3, y - 0.18, 0.6], [-2.3, y + 0.18, 0.6], [-2.3, y + 0.18, 0.9], [-2.3, y - 0.18, 0.9], '#ff2a1a'); this.tails = this.many(red.mesh().geometry, new THREE.MeshBasicMaterial({ color: '#ff3a26', side: THREE.DoubleSide }), MOST * 2);
    this.night.push(this.beams, this.tails); this.setMood(this.mood);
  }
  /** Places vehicles. An empty list hides them all. */
  cars(list: Car[]) {
    if (!list.length && !this.busy) return; this.busy = list.length > 0; const at = new THREE.Matrix4(), turn = new THREE.Matrix4(), size = new THREE.Vector3(), dark = shine.value > 0.4; for (const f of this.fleet) f.count = 0; let n = 0;
    for (const c of list) { const f = this.fleet[c.model]; if (!f || f.count >= MOST) continue; at.makeTranslation(c.x, c.y, c.z + 0.15).multiply(turn.makeRotationZ(c.turn)).scale(size.set(c.size, c.size, c.size)); f.setMatrixAt(f.count++, at); if (dark && n < MOST * 2) { this.beams?.setMatrixAt(n, at); this.tails?.setMatrixAt(n++, at); } }
    for (const f of this.fleet) f.instanceMatrix.needsUpdate = true; for (const f of [this.beams, this.tails]) if (f) { f.count = n; f.instanceMatrix.needsUpdate = true; }
  }
  private streets: THREE.InstancedMesh[] = [];
  /** Shows small houses; `list` holds the nearest ones. */
  homes(list: Home[]) {
    if (!this.streets.length) { if (!list.length) return; this.streets = ROOFS.map((_, i) => { const f = this.many(house(i).geometry, PLAIN, SHOWN); f.castShadow = f.receiveShadow = true; return f; }); }
    const at = new THREE.Matrix4(), turn = new THREE.Matrix4(), size = new THREE.Vector3(); for (const f of this.streets) f.count = 0;
    for (const h of list) { const f = this.streets[(h.id * 7) % 10 < 5 ? 0 : (h.id * 7) % 10 < 8 ? 1 : 2]; if (f.count >= SHOWN) continue; at.makeTranslation(h.x, h.y, 0).multiply(turn.makeRotationZ(h.turn)).scale(size.set(h.long, h.wide, h.high ?? 6.4 + ((h.id * 13) % 7) * 0.35)); f.setMatrixAt(f.count++, at); }
    for (const f of this.streets) f.instanceMatrix.needsUpdate = true; this.touch();
  }
  private greens: THREE.InstancedMesh[] = []; private posts: THREE.InstancedMesh[] = [];
  trees(list: Plant[]) {
    if (!this.greens.length) { if (!list.length) return; this.greens = [false, true].map((p) => { const f = this.many(tree(p), PLAIN, TREES); f.castShadow = true; f.receiveShadow = true; return f; }); }
    const at = new THREE.Matrix4(), turn = new THREE.Matrix4(), size = new THREE.Vector3(), c = new THREE.Color(); for (const f of this.greens) f.count = 0;
    for (const t of list) { const f = this.greens[+t.palm]; if (f.count >= TREES) continue; at.makeTranslation(t.x, t.y, 0).multiply(turn.makeRotationZ(t.seed * 6.28)).scale(size.set(t.size * 0.8, t.size * 0.8, t.size)); f.setColorAt(f.count, c.setHSL(0.27, 0.25, 0.84 + t.seed * 0.12)); f.setMatrixAt(f.count++, at); }
    for (const f of this.greens) { f.instanceMatrix.needsUpdate = true; if (f.instanceColor) f.instanceColor.needsUpdate = true; } this.touch();
  }
  /** Street lights, with a pool of light under each at night. */
  lamps(list: Lamp[]) {
    if (!this.posts.length) {
      if (!list.length) return; const s = new Shape(); s.beam([0, 0, 0], [0, 0, 8], 0.28, '#7b858d'); s.beam([0, 0, 8], [1.6, 0, 8.3], 0.2, '#7b858d'); s.lamp = 2; s.beam([1.2, 0, 8.2], [2, 0, 8.3], 0.45, '#fff3d6', 0.2);
      const ring = new THREE.PlaneGeometry(26, 26); ring.translate(1.5, 0, 0.14); this.posts = [this.many(s.mesh().geometry, PLAIN, LAMPS), this.many(ring, pool(), LAMPS)]; this.posts[1].renderOrder = 3; this.night.push(this.posts[1]); this.setMood(this.mood);
    }
    const at = new THREE.Matrix4(), turn = new THREE.Matrix4(); list.slice(0, LAMPS).forEach((l, i) => { at.makeTranslation(l.x, l.y, l.z).multiply(turn.makeRotationZ(l.turn)); this.posts[0].setMatrixAt(i, at); this.posts[1].setMatrixAt(i, at); });
    for (const f of this.posts) { f.count = Math.min(LAMPS, list.length); f.instanceMatrix.needsUpdate = true; } this.touch();
  }
  private solid = new Map<string, THREE.Mesh>();
  /** Big buildings, one mesh for each part of the map. A part is only rebuilt when its buildings change. */
  blocks(parts: Map<string, { list: Block[]; at: Pt }>) {
    for (const [k, m] of this.solid) if (!parts.has(k)) { this.world.remove(m); m.geometry.dispose(); this.solid.delete(k); }
    for (const [k, { list, at }] of parts) if (!this.solid.has(k)) { const m = walls(list, at[0], at[1]); this.solid.set(k, m); this.world.add(m); } this.touch();
  }
  private tiles = new Map<string, Tile>(); private paints = new Map<string, number>(); private paintKey = '';
  /** Existing bridges near `centre`. Far ones are made when someone moves there. */
  bridges(list: Span[], centre: Pt, reach: number, look: string) {
    const rich = this.mood.quality !== 'low', want = new Map<string, Span[]>();
    for (const s of list) { const l = s.lift.piece.line, m = l[l.length >> 1]; const i = Math.floor(m[0] / TILE), j = Math.floor(m[1] / TILE); if (Math.abs((i + 0.5) * TILE - centre[0]) > reach + TILE || Math.abs((j + 0.5) * TILE - centre[1]) > reach + TILE) continue; const k = `${i},${j},${look},${rich}`; (want.get(k) ?? want.set(k, []).get(k)!).push(s); }
    for (const [k, t] of this.tiles) if (!want.has(k)) { this.world.remove(t.mesh); t.mesh.geometry.dispose(); this.tiles.delete(k); }
    for (const [k, l] of want) if (!this.tiles.has(k)) { const [i, j] = k.split(',').map(Number), t = tile(l, i * TILE, j * TILE, rich); this.tiles.set(k, t); this.world.add(t.mesh); this.colour(t); } this.touch();
  }
  /** Traffic on existing bridges, 0 to 3. Free roads get a thin line, slow ones a broken band and jammed ones a full band, as on the flat map. */
  traffic(level: Map<string, number>) { const k = [...level].join(); if (k === this.paintKey) return; this.paintKey = k; this.paints = level; for (const t of this.tiles.values()) this.colour(t); this.map?.triggerRepaint(); }
  private colour(t: Tile) {
    const c = t.mesh.geometry.getAttribute('color') as THREE.BufferAttribute, g = t.mesh.geometry.getAttribute('glow') as THREE.BufferAttribute, base = new THREE.Color(), mark = new THREE.Color();
    for (const s of t.spans) {
      const [first, n] = t.top.get(s.lift.piece.key)!, v = this.paints.get(s.lift.piece.key) ?? 0; base.set(s.colour); if (v) mark.set(['', '#2f9e5b', '#f08c00', '#d02b2b'][v]);
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const on = v === 3 || (v === 2 && i % 3 < 2) || (v === 1 && j === 1), k = on ? mark : base; for (let q = 0; q < 6; q++) { const at = first + (i * 3 + j) * 6 + q; c.setXYZ(at, k.r, k.g, k.b); g.setX(at, on ? -1 : 0); } }
    }
    c.needsUpdate = g.needsUpdate = true;
  }
  onRemove() { this.clear(); this.world.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.pen?.dispose(); this.pen = null; }
  private clear() { for (const b of this.built) { this.world.remove(b.group); b.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); } this.built = []; }
  /** Where the camera looks, so numbers stay small and shadows are sharp there. */
  locate(from: (p: Pt) => Pt, hub?: Pt, reach = 900) { this.from = from; if (hub) this.hub = hub; this.world.position.set(-this.hub[0], -this.hub[1], 0); const c = this.sun.shadow.camera, r = Math.min(1500, Math.max(180, reach)); c.left = c.bottom = -r; c.right = c.top = r; c.near = 10; c.far = r * 6; c.updateProjectionMatrix(); this.far = r; this.touch(); }
  private far = 900;
  set(decks: Deck[], from: (p: Pt) => Pt) { this.clear(); this.from = from; this.built = decks.filter((d) => lineLength(d.line) > 12).map(make); for (const b of this.built) this.world.add(b.group); this.touch(); }
  grow(id: number, k: number) { this.built.find((b) => b.deck.id === id)?.grow(k); this.touch(); }
  render(_: unknown, o: gl.CustomRenderMethodInput) {
    if (!this.pen || !this.map || this.map.getZoom() < 14.6) return; const { from, hub, pen } = this;
    // One metre east and one metre north on the map's grid, measured at the place being looked at.
    const spot = (p: Pt) => { const [lon, lat] = from(p); return gl.MercatorCoordinate.fromLngLat([lon, lat], 0); }, m = spot(hub), e = spot([hub[0] + 100, hub[1]]), n = spot([hub[0], hub[1] + 100]), up = m.meterInMercatorCoordinateUnits();
    this.eye.projectionMatrix.fromArray(o.defaultProjectionData.mainMatrix as unknown as number[]).multiply(new THREE.Matrix4().makeTranslation(m.x, m.y, m.z)).multiply(new THREE.Matrix4().makeScale((e.x - m.x) / 100, (n.y - m.y) / 100, up)); this.eye.projectionMatrixInverse.copy(this.eye.projectionMatrix).invert();
    const s = SKY[this.mood.hour].from, d = this.far * 2.6 / Math.hypot(...s); this.sun.position.set(s[0] * d, s[1] * d, s[2] * d);
    pen.resetState(); const c = this.map.getCanvas(); pen.setViewport(0, 0, c.width, c.height); this.turn++; if (this.stale || (this.busy && (this.mood.quality === 'high' || this.turn % 3 === 0))) { pen.shadowMap.needsUpdate = true; this.stale = false; }
    pen.render(this.scene, this.eye); pen.resetState();
  }
}

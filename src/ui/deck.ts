import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as gl from 'maplibre-gl';
import { getPosition } from 'suncalc';
import type { Kind, Pt } from '../sim/types';
import { cutLine, lineLength } from '../sim/geo';
import { depthOf, openings, type Dive } from './dive';
import { heightOf, type Lift } from './lift';
import type { Coach, Track } from './rails';
import type { Home } from './homes';

/** One new raised road, in metres. `ends` are the heights of what it joins. `wet` says where it is above water, so a bridge gets its arch there. */
export interface Deck { id: number; kind: Kind; line: Pt[]; half: number; lanes: number; ends: [number, number]; /** How far in from each end the road it joins reaches, so this one starts at that road's edge. */ from: [number, number]; /** Direction of the road it joins at each end, so the joint follows that road's edge. */ beside: [Pt | null, Pt | null]; oneway: boolean; level: [number, number]; wet: (p: Pt) => boolean; /** Whether a pillar may stand at a spot, clear of the streets. */ clear: (p: Pt) => boolean; colour: string }
/** One existing bridge or flyover to draw. `clear` says whether a pier may stand at a spot. */
export interface Span { lift: Lift; half: number; colour: string; walk: boolean; clear: (p: Pt) => boolean; /** Places where another road joins, so the side wall opens there. */ gaps: { p: Pt; r: number }[] }
/** A big building: outline, height, and a number that varies its colour and lit windows. */
export interface Block { id: number; ring: Pt[]; high: number; seed: number; /** Height of the underside, for something that stands over a road, such as a station. */ over?: number }
export type Hour = 'day' | 'sunset' | 'night'; export type Quality = 'low' | 'medium' | 'high';
/** `hide` lists the extras someone has switched off. */
export type Extra = 'trees' | 'trains' | 'people' | 'lights' | 'shadows' | 'names';
export interface Mood { hour: Hour; /** Clock hour in Manila, so shadows fall where they really do. */ clock?: number; quality: Quality; rain: boolean; hide: Extra[]; /** Looking straight down, with roofs in the colours seen from the air. */ top?: boolean; /** Dark ground, so arrows are drawn white. */ dark?: boolean }
/** One of our own models standing on the map: its file name, place, direction, and a stretch along, across and up. */
export interface Prop { model: string; x: number; y: number; z?: number; turn: number; size?: V }
/** A road that goes underground, with the colour of its surface and how busy it is (0 to 3). */
export interface Pit { dive: Dive; colour: string; level: number }
const STEP = 5;
type V = [number, number, number];
/** Sun, sky and ground colours for each time of day. `glow` is how strongly lamps and windows shine. */
const SKY: Record<Hour, { sun: string; power: number; from: V; sky: string; ground: string; fill: number; shade: number; glow: number }> = {
  day: { sun: '#fff6e8', power: 2.45, from: [-0.75, -0.55, 0.95], sky: '#eaf1fa', ground: '#d6d2ca', fill: 1.72, shade: 0.26, glow: 0 },
  sunset: { sun: '#ffc48a', power: 2.7, from: [-1, -0.25, 0.5], sky: '#e2daf0', ground: '#d6b8a4', fill: 1.95, shade: 0.4, glow: 0.45 },
  night: { sun: '#a9b8d8', power: 0.5, from: [0.5, -0.45, 1], sky: '#46526b', ground: '#2a303d', fill: 0.72, shade: 0.28, glow: 1 },
};
/** Direction to the sun over Manila at this hour today: east, north, up. By day it is kept fairly high, so the city stays white and shadows stay short. At night the light keeps its usual place. */
function sunAt(m: Mood): V {
  if (m.hour === 'night' || m.clock === undefined) return SKY[m.hour].from; const d = new Date(); d.setUTCHours(0, 0, 0, 0); const p = getPosition(new Date(d.getTime() + (m.clock - 8) * 3600e3), 14.58, 121.04), up = Math.max(m.hour === 'day' ? 0.72 : 0.42, (p.altitude * Math.PI) / 180), a = (p.azimuth * Math.PI) / 180; return [Math.sin(a) * Math.cos(up), Math.cos(a) * Math.cos(up), Math.sin(up)];
}
/** Shared by every material, so one change turns on all lamps and windows. */
const shine = { value: 0 }, lit = { value: 1 };
/** Drawn only where an opening in the ground was marked first. */
const HOLE = { stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 1 };
/** Plain drawn look with real light: `glow` marks lamps and windows, and `pane` (metres along, metres up, seed) draws windows on tall walls. */
function matter(panes = false, below = false) {
  // Things below the street only show through the openings cut for them (see `pits`), so each vehicle on a way down is drawn in two halves.
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, ...(below ? HOLE : {}) });
  m.onBeforeCompile = (s) => {
    s.uniforms.shine = shine; s.uniforms.lit = lit;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float glow; varying float vGlow, vUp; ${panes ? 'attribute vec3 pane; varying vec3 vPane;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvGlow = glow; ${panes ? 'vPane = pane;' : ''}\nvec4 spot = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nspot = instanceMatrix * spot; vGlow *= step(0.35, fract(sin(dot(instanceMatrix[3].xy, vec2(12.9898, 78.233))) * 43758.5453)) ;\n#endif\nvUp = (modelMatrix * spot).z;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float shine, lit; varying float vGlow, vUp; ${panes ? 'varying vec3 vPane;' : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nif (${below ? 'vUp > 0.0' : 'vUp < -0.02'}) discard;\nvec3 lamp = vec3(1.0, 0.78, 0.45) * max(0.0, vGlow) + diffuseColor.rgb * max(0.0, -vGlow) * 0.55; // below zero: shines in its own colour\n${panes ? `if (vPane.y > 0.0) {
        vec2 at = vec2(vPane.x / 3.4, (vPane.y - 1.0) / 3.3), cell = floor(at), f = fract(at), w = fwidth(at); float soft = 1.0 - smoothstep(0.18, 0.55, max(w.x, w.y));
        float open = smoothstep(0.16 - w.x, 0.16 + w.x, f.x) * (1.0 - smoothstep(0.84 - w.x, 0.84 + w.x, f.x)) * smoothstep(0.22 - w.y, 0.22 + w.y, f.y) * (1.0 - smoothstep(0.82 - w.y, 0.82 + w.y, f.y)) * step(0.0, at.y);
        float luck = fract(sin(dot(cell + vPane.z * 17.0, vec2(12.9898, 78.233))) * 43758.5453); open = mix(0.4, open, soft);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.50, 0.57, 0.63), vec3(0.62, 0.68, 0.73), luck), open * 0.5);
        lamp += mix(vec3(1.0, 0.72, 0.38), vec3(0.78, 0.88, 1.0), step(0.86, luck)) * open * mix(0.09, step(0.84, luck) * (0.2 + luck * 0.4), soft);
      }
      diffuseColor.rgb *= vPane.y > 0.0 ? 0.80 + 0.20 * smoothstep(0.0, 9.0, vPane.y) : 1.0;` : ''}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lamp * shine * lit;');
  };
  m.customProgramCacheKey = () => (panes ? 'panes' : below ? 'below' : 'plain'); return m;
}
const PLAIN = matter(), PANES = matter(true), BELOW = matter(false, true);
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
/** One vehicle to draw: its type in the test, a number that picks its look, where in metres, height, direction, size, and whether it is too small on screen for detail. */
export interface Car { v: number; seed: number; far: boolean; x: number; y: number; z: number; turn: number; size: number }
const MOST = 1600, LAMPLIT = 5200;
/** Our own models, made for this site (see art/): real size in metres, facing along x, colours stored in the corners. */
const LOOKS: [string, number][][] = [ // for each vehicle type in the test, the looks it can have and how common each is (our own guess, for looks only)
  [['sedan_compact', 18], ['sedan_midsize', 12], ['hatchback', 12], ['suv_compact', 14], ['suv_large', 9], ['minivan', 9], ['pickup', 8], ['van', 6], ['uv_express', 6], ['taxi', 7], ['delivery_van', 4], ['patrol_car', 0.5], ['ambulance', 0.5]],
  [['jeepney', 7], ['jeepney_modern', 3]], [['bus', 7], ['bus_provincial', 2], ['bus_double', 1]],
  [['truck', 8], ['container_truck', 4], ['dump_truck', 2], ['cement_mixer', 1.5], ['tanker', 1.5], ['garbage_truck', 1.5], ['fire_truck', 0.2]],
  [['tricycle', 8], ['etrike', 2]], [['motorcycle', 5], ['scooter', 3], ['delivery_rider', 2]],
];
const OWN = LOOKS.flatMap((l) => l.map((m) => m[0]));
/** The same vehicle always gets the same look. */
const looks = LOOKS.map((l) => { const all = l.reduce((t, m) => t + m[1], 0); let sum = 0; return l.map(([n, w]) => [OWN.indexOf(n), (sum += w / all)] as const); }), lookOf = (v: number, seed: number) => { const q = Math.sin(seed * 12.9898 + v * 4.1) * 43758.5453, u = q - Math.floor(q), l = looks[v] ?? looks[0]; return (l.find((m) => u < m[1]) ?? l[0])[0]; };
async function own(load: GLTFLoader, url: string) {
  const { scene } = await load.loadAsync(url); let g: THREE.BufferGeometry | null = null; scene.updateMatrixWorld(true); scene.traverse((o) => { if (o instanceof THREE.Mesh) g ??= (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld); }); if (!g) throw new Error(`${url} is empty`);
  const out = g as THREE.BufferGeometry, c = out.getAttribute('color'), rgb = new Float32Array(c.count * 3); for (let i = 0; i < c.count; i++) rgb.set([c.getX(i), c.getY(i), c.getZ(i)], i * 3); out.setAttribute('color', new THREE.BufferAttribute(rgb, 3)); out.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(c.count), 1)); return out.rotateX(Math.PI / 2);
}
const ROOFS = ['#e9e7e2', '#dfddd8', '#d5d3ce'], WALLS = ['#f7f6f3', '#f0eeea', '#e8e7e4'], SHOWN = 24000;
/** A small building one metre long, wide and high: plain walls, a flat roof set inside a low edge, and windows that only show at night. */
function house(kind: number) {
  const s = new Shape(), wall = WALLS[kind], roof = ROOFS[kind], h = 0.5, i = 0.45, top = 0.94, v = (x: number, y: number, z: number): V => [x, y, z];
  const ring: [number, number][] = [[-h, -h], [h, -h], [h, h], [-h, h]], inner = ring.map(([x, y]): [number, number] => [(x / h) * i, (y / h) * i]);
  ring.forEach(([x, y], k) => { const [p, q] = ring[(k + 1) % 4], [a, b] = inner[k], [c, d] = inner[(k + 1) % 4]; s.quad(v(x, y, 0), v(p, q, 0), v(p, q, 1), v(x, y, 1), wall); s.quad(v(x, y, 1), v(p, q, 1), v(c, d, 1), v(a, b, 1), wall); s.quad(v(a, b, 1), v(c, d, 1), v(c, d, top), v(a, b, top), roof); });
  s.quad(v(-i, -i, top), v(i, -i, top), v(i, i, top), v(-i, i, top), roof);
  s.lamp = 0.7; for (const y of [-0.504, 0.504]) for (const x of [-0.25, 0.2]) s.quad(v(x - 0.07, y, 0.32), v(x + 0.07, y, 0.32), v(x + 0.07, y, 0.6), v(x - 0.07, y, 0.6), '#c9d0d5'); s.lamp = 0; return s.mesh();
}
/** A tree two metres wide and one high unit, scaled when placed. */
function tree(palm: boolean) {
  const s = new Shape(); s.beam([0, 0, 0], [palm ? 0.25 : 0, 0, palm ? 0.86 : 0.45], palm ? 0.12 : 0.18, '#8a6b4c');
  if (palm) { for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283, x = Math.cos(a), y = Math.sin(a); s.quad([0.25, 0, 0.88], [0.25 + x * 0.6 - y * 0.2, y * 0.6 + x * 0.2, 0.98], [0.25 + x * 1.15, y * 1.15, 0.72], [0.25 + x * 0.6 + y * 0.2, y * 0.6 - x * 0.2, 0.98], i % 2 ? '#5f9e4f' : '#6fae58'); } return s.mesh().geometry; }
  const ball = new THREE.IcosahedronGeometry(0.62, 1), p = ball.getAttribute('position'), v = (i: number): V => { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.16 * Math.sin(x * 7 + y * 5) * Math.cos(z * 6); return [x * k, y * k, 0.68 + z * k * 0.62]; };
  for (let i = 0; i < p.count; i += 3) { const a = v(i), b = v(i + 1), c = v(i + 2); s.quad(a, b, c, c, (a[2] + b[2] + c[2]) / 3 > 0.75 ? '#7dbb62' : '#5c9a4c'); } return s.mesh().geometry;
}
/** Across a road there are six strips: three for each direction. Free roads get a thin band, slow ones a wider one, and jammed ones the full width. */
const STRIPS = [-1, -0.6, -0.36, 0, 0.36, 0.6, 1], LEVELS = ['', '#43ad72', '#f0a71f', '#d8392e'];
const marked = (level: number, strip: number) => level === 3 || (level === 2 && strip !== 0 && strip !== 5) || (level === 1 && (strip === 1 || strip === 4));
const WALK = ['s_walkbridge_span', 's_walkbridge_pillar', 's_walkbridge_ramp', 's_walkbridge_ramp_down'];
/** A walking and cycling bridge from ready-made pieces, about 10 metres each: ramps where it meets the ground, spans between, and pillars clear of water and streets. */
function walkway(d: Deck, kit: Map<string, THREE.BufferGeometry>, group: THREE.Group): [THREE.InstancedMesh, number, number][] {
  const total = lineLength(d.line), n = Math.max(2, Math.round(total / 10)), up = heightOf('path', total, d.ends), o = d.line[0], at = Array.from({ length: n + 1 }, (_, i) => { const s = (total * i) / n, p = cutLine(d.line, Math.min(total - 0.01, Math.max(0.01, s)))[2]; return { p, x: p[0] - o[0], y: p[1] - o[1], z: up(s) }; });
  const put = new Map<string, THREE.Matrix4[]>(WALK.map((w) => [w, []]));
  for (let i = 0; i < n; i++) {
    const a = at[i], b = at[i + 1], x = b.x - a.x, y = b.y - a.y, l = Math.hypot(x, y) || 1, first = i === 0 && d.ends[0] < 1, last = i === n - 1 && d.ends[1] < 1, tall = first || last ? Math.max(0.2, Math.max(a.z, b.z) / 0.83) : 1;
    put.get(first ? WALK[2] : last ? WALK[3] : WALK[0])!.push(new THREE.Matrix4().makeBasis(new THREE.Vector3(x / 10, y / 10, first || last ? 0 : (b.z - a.z) / 10), new THREE.Vector3(-y / l, x / l, 0), new THREE.Vector3(0, 0, tall)).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, first || last ? 0 : (a.z + b.z) / 2 - 0.5));
    if (i && a.z > 2 && !d.wet(a.p) && d.clear(a.p)) put.get(WALK[1])!.push(new THREE.Matrix4().makeBasis(new THREE.Vector3(x / l, y / l, 0), new THREE.Vector3(-y / l, x / l, 0), new THREE.Vector3(0, 0, (a.z - 0.5) / 5)).setPosition(a.x, a.y, 0));
  }
  return WALK.map((w, k) => { const l = put.get(w)!, m = new THREE.InstancedMesh(kit.get(w)!, PLAIN, Math.max(1, l.length)); l.forEach((q, i) => m.setMatrixAt(i, q)); m.count = l.length; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m); return [m, l.length, k === 1 ? 0 : 0.4]; });
}
/** The ways down to tunnels and underpasses. `lid` marks the opening in the ground, `inside` is the floor, walls and dark mouth seen through it, and `rim` is the low wall around it. */
const LID = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp }), INSIDE = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.FrontSide, ...HOLE }); // only faces that look into the opening, so the near wall stays hidden behind the ground
function pit({ dive: d, colour, level }: Pit): THREE.Group {
  const group = new THREE.Group(), lid = new Shape(), inside = new Shape(), rim = new Shape(), o = d.line[0], w = d.half + 0.4;
  openings(d).forEach((l, e) => {
    const total = lineLength(l), n = Math.max(3, Math.ceil(total / 4)), far = d.mouths[0] > d.start[0] && e === 0, spots = Array.from({ length: n + 1 }, (_, i) => { const s = (total * i) / n, p = cutLine(l, Math.min(total - 0.01, Math.max(0.01, s)))[2]; return { x: p[0] - o[0], y: p[1] - o[1], z: -depthOf(d, far ? d.start[0] + s : d.start[1] - s) }; });
    const side = spots.map((_, i) => { const a = spots[Math.max(0, i - 1)], b = spots[Math.min(n, i + 1)], k = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [-(b.y - a.y) / k, (b.x - a.x) / k]; }), at = (i: number, k: number, z: number): V => [spots[i].x + side[i][0] * k, spots[i].y + side[i][1] * k, z], dark = (z: number) => 1 - 0.34 * Math.min(1, -z / 5.6);
    for (let i = 0; i < n; i++) {
      const j = i + 1, a = spots[i].z, b = spots[j].z, k = dark((a + b) / 2);
      lid.quad(at(i, -w, 0.03), at(j, -w, 0.03), at(j, w, 0.03), at(i, w, 0.03), '#000');
      inside.quad(at(i, -w, a), at(j, -w, b), at(j, w, b), at(i, w, a), colour, k); if (level) for (const [p, q] of level === 3 ? [[-0.62, 0.62]] : level === 2 ? [[-0.66, -0.2], [0.2, 0.66]] : [[-0.6, -0.36], [0.36, 0.6]]) inside.quad(at(i, w * p, a + 0.04), at(j, w * p, b + 0.04), at(j, w * q, b + 0.04), at(i, w * q, a + 0.04), LEVELS[level]);
      const lanes = Math.max(1, Math.round(d.lanes)); if (i % 2 === 0) for (let q = 1; q < lanes; q++) { const c = -d.half + (2 * d.half * q) / lanes; inside.quad(at(i, c - 0.09, a + 0.07), at(j, c - 0.09, b + 0.07), at(j, c + 0.09, b + 0.07), at(i, c + 0.09, a + 0.07), '#f4f4f0', k); }
      inside.quad(at(i, -w, 0), at(j, -w, 0), at(j, -w, b), at(i, -w, a), '#d9d5cc', k * 0.8); inside.quad(at(i, w, a), at(j, w, b), at(j, w, 0), at(i, w, 0), '#d9d5cc', k * 0.95);
      for (const q of [-w, w]) { const out = q + Math.sign(q) * 0.45; rim.quad(at(i, q, 0), at(j, q, 0), at(j, q, 0.95), at(i, q, 0.95), '#cfcac1'); rim.quad(at(i, out, 0), at(j, out, 0), at(j, out, 0.95), at(i, out, 0.95), '#dedad3'); rim.quad(at(i, q, 0.95), at(j, q, 0.95), at(j, out, 0.95), at(i, out, 0.95), '#f2efe9'); }
    }
    const z = spots[n].z, roof = Math.max(z + 3.4, -1.1); // the mouth: concrete above, darkness below, with a strip of light under the roof
    inside.quad(at(n, w, z), at(n, -w, z), at(n, -w, roof), at(n, w, roof), '#1b222a'); inside.quad(at(n, w, roof), at(n, -w, roof), at(n, -w, 0), at(n, w, 0), '#c9c4ba', 0.92);
    inside.quad(at(n, w * 0.8, roof - 0.5), at(n, -w * 0.8, roof - 0.5), at(n, -w * 0.8, roof - 0.25), at(n, w * 0.8, roof - 0.25), '#ffe3a6');
    const a = at(n, -w - 0.45, 0.6), b = at(n, w + 0.45, 0.6); rim.beam(a, b, 0.5, '#f2efe9', 1.2);
  });
  if (!lid.at.length) return group; const l: THREE.Mesh = lid.mesh(), i: THREE.Mesh = inside.mesh(), r = rim.mesh(); l.material = LID; i.material = INSIDE; l.renderOrder = -10; i.renderOrder = -9; l.castShadow = l.receiveShadow = i.castShadow = i.receiveShadow = false; group.add(l, i, r); group.position.set(o[0], o[1], 0); return group;
}
/** Train tracks near a place: a slim viaduct on pillars where they are raised, and a gravel bed on the ground. */
function railway(list: Track[], mid: Pt, reach: number, clear: (p: Pt) => boolean): THREE.Mesh | null {
  const s = new Shape(), piers: Pt[] = [];
  for (const t of list) {
    let last = -99; for (let i = 1; i < t.at.length; i++) {
      const a = t.at[i - 1], b = t.at[i]; if (Math.abs(a[0] - mid[0]) > reach || Math.abs(a[1] - mid[1]) > reach || Math.max(t.z[i - 1], t.z[i]) < 0) continue;
      const side = (k: number) => { const p = t.at[Math.max(0, k - 1)], q = t.at[Math.min(t.at.length - 1, k + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; }, n = side(i - 1), m = side(i), up = t.z[i] > 1.6, at = (k: 0 | 1, w: number, h: number): V => { const p = k ? b : a, u = k ? m : n; return [p[0] - mid[0] + u[0] * w, p[1] - mid[1] + u[1] * w, Math.max(0.05, t.z[k ? i : i - 1] + h)]; };
      const w = up ? 2.15 : 1.7; s.quad(at(0, -w, 0), at(1, -w, 0), at(1, w, 0), at(0, w, 0), up ? '#dcd9d2' : '#c9c3b8');
      for (const r of [-0.72, 0.72]) s.quad(at(0, r - 0.09, 0.12), at(1, r - 0.09, 0.12), at(1, r + 0.09, 0.12), at(0, r + 0.09, 0.12), '#5d666e');
      if (!up) continue; for (const k of [-w, w]) s.quad(at(0, k, 0.55), at(1, k, 0.55), at(1, k, -1.3), at(0, k, -1.3), '#cbc7be'); s.quad(at(0, -w, -1.3), at(1, -w, -1.3), at(1, w, -1.3), at(0, w, -1.3), '#a5a19a');
      if (t.run[i] - last < 32 || !clear(b)) continue; last = t.run[i]; if (piers.some((p) => Math.hypot(p[0] - b[0], p[1] - b[1]) < 15)) continue; piers.push(b); s.beam([b[0] - mid[0], b[1] - mid[1], 0], [b[0] - mid[0], b[1] - mid[1], t.z[i] - 1.3], 1.5, '#c2beb5');
    }
  }
  if (!s.at.length) return null; const mesh = s.mesh(); mesh.position.set(mid[0], mid[1], 0); return mesh;
}
interface Built { deck: Deck; group: THREE.Group; grow: (k: number) => void }

function make(d: Deck, kit: Map<string, THREE.BufferGeometry>): Built {
  const walk = d.kind === 'path' && WALK.every((n) => kit.has(n));
  const whole = lineLength(d.line), start = d.from[0], total = Math.max(6, whole - start - d.from[1]), n = Math.max(4, Math.ceil(total / STEP)), rise = heightOf(d.kind, whole, d.ends), up = (s: number) => rise(s + start), { half } = d, o = d.line[0];
  // The road widens where it meets another one, like a real junction, and has no walls there.
  const flare = (s: number) => 1 + 0.75 * (Math.max(0, 1 - s / 14) ** 2 * +(start > 0) + Math.max(0, 1 - (total - s) / 14) ** 2 * +(d.from[1] > 0)), bare = (s: number) => (start > 0 && s < 9) || (d.from[1] > 0 && total - s < 9);
  const spots = Array.from({ length: n + 1 }, (_, i) => { const s = (total * i) / n, p = cutLine(d.line, Math.min(whole - 0.01, Math.max(0.01, s + start)))[2]; return { s, x: p[0] - o[0], y: p[1] - o[1], z: up(s), wet: d.wet(p) }; });
  const across = spots.map((_, i) => { const a = spots[Math.max(0, i - 1)], b = spots[Math.min(n, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [-(b.y - a.y) / l, (b.x - a.x) / l]; });
  // Where it joins at an angle, the end is cut along the other road instead of square, easing back to square over a few slices.
  d.beside.forEach((u, end) => {
    if (!u) return; const last = Math.min(3, n >> 1);
    for (let k = 0; k <= last; k++) { const i = end ? n - k : k, a = across[i], dot = u[0] * a[0] + u[1] * a[1], sign = dot < 0 ? -1 : 1, long = 1 / Math.max(0.45, Math.abs(dot)), t = 1 - k / (last + 1), v = [u[0] * sign * long, u[1] * sign * long]; across[i] = [a[0] + (v[0] - a[0]) * t, a[1] + (v[1] - a[1]) * t]; }
  });
  const wide = spots.map((p) => flare(p.s)), at = (i: number, side: number, lift = 0): V => [spots[i].x + across[i][0] * side * wide[i], spots[i].y + across[i][1] * side * wide[i], Math.max(0.1, spots[i].z + lift + (bare(spots[i].s) ? 0.07 : 0))];
  const halves = [new Shape(), new Shape()], legs = new Shape(), arch = new Shape(), mid = Math.floor(n / 2);
  const slab = (s: Shape, i: number) => {
    const j = i + 1, open = bare(spots[i].s) || bare(spots[j].s), w = open ? 0 : 0.9;
    for (let k = 0; k < 6; k++) { const v = d.oneway ? Math.max(...d.level) : d.level[k < 3 ? 0 : 1], on = marked(v, k); s.lamp = on ? -1 : 0; s.quad(at(i, half * STRIPS[k]), at(j, half * STRIPS[k]), at(j, half * STRIPS[k + 1]), at(i, half * STRIPS[k + 1]), on ? LEVELS[v] : d.colour); } s.lamp = 0;
    for (const q of [-half, half]) { s.quad(at(i, q, w), at(j, q, w), at(j, q, -1.3), at(i, q, -1.3), '#b8b3aa'); if (!open) { s.quad(at(i, q, 0.9), at(j, q, 0.9), at(j, q * 0.95, 0.9), at(i, q * 0.95, 0.9), '#dedad3'); s.quad(at(i, q * 0.95, 0.9), at(j, q * 0.95, 0.9), at(j, q * 0.95, 0), at(i, q * 0.95, 0), '#cfcac1'); } }
    if (d.kind !== 'path' && d.lanes > 1 && i % 2 === 0) s.quad(at(i, -0.15, 0.06), at(j, -0.15, 0.06), at(j, 0.15, 0.06), at(i, 0.15, 0.06), '#8a7a5c');
  };
  if (!walk) for (let i = 0; i < mid; i++) slab(halves[0], i); if (!walk) for (let i = n - 1; i >= mid; i--) slab(halves[1], i);
  for (let i = 3; i < n - 2; i += 7) {
    // A pillar moves a little along the bridge to stay off the street below.
    if (spots[i].z < 3) continue; const o_ = [0, 1, -1, 2, -2, 3, -3].find((k) => i + k > 2 && i + k < n - 2 && d.clear([spots[i + k].x + o[0], spots[i + k].y + o[1]])); if (o_ === undefined && d.kind !== 'skyway') continue; const q_ = i + (o_ ?? 0), p = spots[q_], low = p.z - 1.3; if (walk) break;
    if (d.kind === 'skyway') { legs.beam([p.x, p.y, 0], [p.x, p.y, low - 1], 2.4, '#b9b4ab'); legs.beam(at(q_, -half * 0.85, -2), at(q_, half * 0.85, -2), 2.2, '#c6c1b8', 1.6); }
    else for (const q of half > 5 ? [-half * 0.6, half * 0.6] : [0]) { const [x, y] = at(q_, q); legs.beam([x, y, 0], [x, y, low], 1.5, '#b9b4ab'); }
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
  const pieces = walk ? walkway(d, kit, group) : [];
  const cut = (m: THREE.Mesh, k: number) => m.geometry.setDrawRange(0, Math.round((m.geometry.getAttribute('position').count / 6) * Math.max(0, Math.min(1, k))) * 6);
  const grow = (k: number) => { parts[2].scale.z = Math.max(0.01, Math.min(1, k / 0.35)); cut(parts[0], (k - 0.25) / 0.5); cut(parts[1], (k - 0.25) / 0.5); cut(parts[3], (k - 0.7) / 0.3); parts[4].visible = k < 1; for (const [m, all, from] of pieces) m.count = Math.round(all * Math.max(0, Math.min(1, (k - from) / 0.5))); };
  grow(1); return { deck: d, group, grow };
}

/** Existing bridges of one part of the map as one mesh. The road surface can be coloured by traffic afterwards. */
const BLANK = new THREE.Color('#ffffff'), TILE = 700;
interface Tile { mesh: THREE.Mesh; /** Where each bridge's surface sits in the colour list: first corner, and how many slices of six strips. */ top: Map<string, [number, number]>; spans: Span[]; x: number; y: number }
function tile(list: Span[], x: number, y: number, rich: boolean): Tile {
  const s = new Shape(), top = new Map<string, [number, number]>();
  for (const { lift, half, colour, walk, clear, gaps } of list) {
    const { piece, total, up, open } = lift, l = piece.line, n = Math.max(2, Math.ceil(total / (rich ? 6 : 10))), spots = Array.from({ length: n + 1 }, (_, i) => { const q = (total * i) / n, p = cutLine(l, q)[2]; return { q, x: p[0] - x, y: p[1] - y, z: up(q) }; });
    const side = spots.map((_, i) => { const a = spots[Math.max(0, i - 1)], b = spots[Math.min(n, i + 1)], w = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [-(b.y - a.y) / w, (b.x - a.x) / w]; });
    const at = (i: number, k: number, z = 0): V => [spots[i].x + side[i][0] * k, spots[i].y + side[i][1] * k, Math.max(0.12, spots[i].z + z)];
    top.set(piece.key, [s.at.length / 3, n]); const thick = walk ? 0.6 : 1.3, wall = walk ? 1.1 : 0.85, face = walk ? '#c9c4ba' : '#b8b3aa';
    for (let i = 0; i < n; i++) for (let k = 0; k < 6; k++) s.quad(at(i, half * STRIPS[k]), at(i + 1, half * STRIPS[k]), at(i + 1, half * STRIPS[k + 1]), at(i, half * STRIPS[k + 1]), colour);
    for (let i = 0; i < n; i++) {
      const loose = (open[0] && spots[i].q < 14) || (open[1] && total - spots[i + 1].q < 14);
      for (const k of [-half, half]) { const edge = at(i, k), next = at(i + 1, k), mx = (edge[0] + next[0]) / 2 + x, my = (edge[1] + next[1]) / 2 + y, bare = loose || gaps.some((g) => Math.hypot(g.p[0] - mx, g.p[1] - my) < g.r), w = bare ? 0 : wall; s.quad(at(i, k, w), at(i + 1, k, w), at(i + 1, k, -thick), at(i, k, -thick), face); if (!bare && rich) { const e = k > 0 ? -0.35 : 0.35; s.quad(at(i, k, w), at(i + 1, k, w), at(i + 1, k + e, w), at(i, k + e, w), '#dedad2'); s.quad(at(i, k + e, w), at(i + 1, k + e, w), at(i + 1, k + e, 0), at(i, k + e, 0), '#cfcac1'); } }
      if (spots[i].z > 2.5) s.quad(at(i, -half, -thick), at(i + 1, -half, -thick), at(i + 1, half, -thick), at(i, half, -thick), '#96918a');
    }
    if (!walk && rich) {
      const lanes = Math.max(1, Math.round(piece.lanes)), gap = (half * 2 - 1.2) / lanes; s.lamp = 0.12;
      for (let j = 1; j < lanes; j++) { const k = -half + 0.6 + gap * j, centre = !piece.dir && j * 2 === lanes; for (let i = 0; i < n; i += centre ? 1 : 2) s.quad(at(i, k - 0.09, 0.05), at(i + 1, k - 0.09, 0.05), at(i + 1, k + 0.09, 0.05), at(i, k + 0.09, 0.05), centre ? '#c9a24a' : '#97a3af'); }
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
/** Roof colours seen from the air: painted steel, tiles and concrete. */
const ROOFTOP = ['#a8694f', '#b9bcbd', '#8c979f', '#c4bcab', '#78887c', '#8f5644', '#d5d1c7', '#6d8799', '#a39a8a', '#b07d62'];
const FACE = ['#f6f5f2', '#eeedea', '#e6e6e4', '#f2f0eb', '#e2e4e6', '#ebe8e2', '#dcdfe2'];
function walls(list: Block[], x: number, y: number, top: boolean) {
  const at: number[] = [], tint: number[] = [], pane: number[] = [], nor: number[] = [], k = new THREE.Color(), put = (p: V, n: V, c: THREE.Color, w: V) => { at.push(...p); nor.push(...n); tint.push(c.r, c.g, c.b); pane.push(...w); };
  // Taller buildings get a smaller top floor for lifts and tanks, as real ones have.
  const all = list.flatMap((b) => { if (b.over) return [{ ...b, base: b.over, high: b.over + 5 }]; if (b.high < 18) return [b]; const n = b.ring.length, cx = b.ring.reduce((t, p) => t + p[0], 0) / n, cy = b.ring.reduce((t, p) => t + p[1], 0) / n, k = 0.38 + b.seed * 0.16; return [b, { ...b, high: b.high + 3.2, ring: b.ring.map(([p, q]): Pt => [cx + (p - cx) * k, cy + (q - cy) * k]), base: b.high }]; }) as (Block & { base?: number })[];
  for (const { ring, high, seed, over, base = 0 } of all) {
    const r = ring.map(([a, b]) => new THREE.Vector2(a - x, b - y)); if (THREE.ShapeUtils.isClockWise(r)) r.reverse(); k.set(FACE[Math.floor(seed * FACE.length)]); const roof = top ? new THREE.Color(['#c9c6be', '#b4b5b3', '#d8d5cc', '#9fa5a8', '#bfb6a5', '#8f9a94'][Math.floor(seed * 97) % 6]) : k.clone().lerp(BLANK, 0.25); let run = 0;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], w = a.distanceTo(b); if (w < 0.05) continue; const n: V = [(b.y - a.y) / w, -(b.x - a.x) / w, 0], u = run, v = run + w; run = Math.ceil((run + w) / 3.4) * 3.4;
      for (const [p, z, d] of [[a, base, u], [b, base, v], [b, high, v], [a, base, u], [b, high, v], [a, high, u]] as [THREE.Vector2, number, number][]) put([p.x, p.y, z], n, k, [d, base ? -1 : z + 0.01, seed]);
    }
    const flat = THREE.ShapeUtils.triangulateShape(r, []); for (const t of flat) for (const i of t) put([r[i].x, r[i].y, high], [0, 0, 1], roof, [0, -1, seed]);
    if (over) { // its underside, and slim pillars along the edge, so the road below stays in sight
      for (const t of flat) for (const i of [...t].reverse()) put([r[i].x, r[i].y, base], [0, 0, -1], roof, [0, -1, seed]);
      for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], w = a.distanceTo(b), n = Math.floor(w / 18); for (let q = 1; q <= n; q++) { const c = a.clone().lerp(b, q / (n + 1)), s = 0.55, box: [number, number][] = [[-s, -s], [s, -s], [s, s], [-s, s]]; box.forEach(([p0, p1], e) => { const [q0, q1] = box[(e + 1) % 4], m: V = [(p1 + q1) === 0 ? Math.sign(p0) : 0, (p0 + q0) === 0 ? Math.sign(p1) : 0, 0]; for (const [u, v, z] of [[p0, p1, 0], [q0, q1, 0], [q0, q1, base], [p0, p1, 0], [q0, q1, base], [p0, p1, base]]) put([c.x + u, c.y + v, z], m, roof, [0, -1, seed]); }); } }
    }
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
  mood: Mood = { hour: 'day', quality: 'medium', rain: false, hide: [] };
  constructor() {
    this.scene.add(this.world, this.sun, this.sun.target, this.fill, this.shade); this.fill.position.set(0, 0, 1); this.shade.renderOrder = 2; this.shade.receiveShadow = true; this.shade.position.z = 0.06; this.shade.scale.set(60000, 60000, 1); this.shade.frustumCulled = false;
    this.sun.castShadow = true; this.sun.shadow.normalBias = 0.7; this.sun.shadow.bias = -0.0006;
  }
  onAdd(map: gl.Map, context: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map; this.pen = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: context as WebGL2RenderingContext, antialias: true }); this.pen.autoClear = false; this.pen.shadowMap.type = THREE.PCFShadowMap; this.pen.shadowMap.autoUpdate = false;
    // The map draws 3D things in a slightly squeezed depth range. Shadows need the full range, or everything ends up in its own shade.
    const draw = this.pen.shadowMap.render, book = this.pen.shadowMap; book.render = (...a) => { const [n, f] = context.getParameter(context.DEPTH_RANGE); context.depthRange(0, 1); draw.apply(book, a); context.depthRange(n, f); }; this.setMood(this.mood);
  }
  setMood(m: Mood) {
    this.mood = { ...m }; const s = SKY[m.hour], wet = m.rain ? 0.72 : 1, soft = m.quality !== 'low' && !m.hide.includes('shadows'); this.sun.color.set(s.sun); this.sun.intensity = s.power * (m.rain ? 0.45 : 1); this.fill.color.set(s.sky); this.fill.groundColor.set(s.ground); this.fill.intensity = s.fill * (m.rain ? 1.05 : 1) + (soft ? 0 : 0.2);
    const cast = this.shade.material as THREE.ShadowMaterial; cast.opacity = s.shade * wet * (m.rain ? 0.5 : 1); cast.color.set(m.hour === 'night' ? '#05081c' : m.hour === 'sunset' ? '#3b2350' : '#1c2a44'); this.shade.visible = soft;
    shine.value = Math.max(s.glow, m.rain ? 0.35 : 0) * 1.5; const size = m.quality === 'high' ? 4096 : 2048; if (this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    if (this.pen && this.pen.shadowMap.enabled !== soft) { this.pen.shadowMap.enabled = soft; this.sun.castShadow = soft; PLAIN.needsUpdate = PANES.needsUpdate = true; }
    
    INSIDE.color.set(m.hour === 'night' ? '#6a7284' : m.hour === 'sunset' ? '#e8c9b4' : '#ffffff');
    for (const g of this.night) { g.visible = shine.value > 0; const k = ((g as THREE.Mesh).material as THREE.MeshBasicMaterial); if (k.blending === THREE.AdditiveBlending) k.opacity = m.hour === 'night' ? 0.8 : 0.25; } this.touch();
  }
  private touch() { this.stale = true; this.map?.triggerRepaint(); }
  /** Vehicle models: light ones for far away, and detailed ones that arrive after them. */
  private light: THREE.InstancedMesh[] = []; private full: THREE.InstancedMesh[] = []; private build: [number, number][] = []; private beams: THREE.InstancedMesh | null = null; private tails: THREE.InstancedMesh | null = null; private night: THREE.Object3D[] = []; private busy = false;
  private many(g: THREE.BufferGeometry, m: THREE.Material, n: number) { const f = new THREE.InstancedMesh(g, m, n); f.count = 0; f.frustumCulled = false; this.world.add(f); return f; }
  /** Our own models, each fetched once, the first time it is needed. */
  private kit = new Map<string, THREE.BufferGeometry>(); private asked = new Map<string, Promise<void>>(); private base = ''; private fetcher = new GLTFLoader();
  private want(n: string) { let p = this.asked.get(n); if (!p) this.asked.set(n, p = own(this.fetcher, `${this.base}models/${n}.glb`).then((g) => { this.kit.set(n, g); }).catch((e) => console.warn(e))); return p; }
  private stands = new Map<string, THREE.InstancedMesh>(); private lists = new Map<string, Prop[]>();
  /** Places models. `group` names the set being replaced, so street furniture and building works do not disturb each other. */
  props(group: string, list: Prop[]) {
    this.lists.set(group, list); const need = [...new Set(list.map((p) => p.model))].filter((n) => !this.kit.has(n)); if (need.length) void Promise.all(need.map((n) => this.want(n))).then(() => { if (this.lists.get(group) === list) this.stand(group); }); this.stand(group);
  }
  private stand(group: string) {
    const by = new Map<string, Prop[]>(); for (const p of this.lists.get(group) ?? []) if (this.kit.has(p.model)) (by.get(p.model) ?? by.set(p.model, []).get(p.model)!).push(p); const at = new THREE.Matrix4(), turn = new THREE.Matrix4(), size = new THREE.Vector3();
    for (const [k, m] of this.stands) if (k.startsWith(`${group}/`) && !by.has(k.slice(group.length + 1))) m.count = 0;
    for (const [n, l] of by) {
      const k = `${group}/${n}`; let m = this.stands.get(k); if (!m || m.instanceMatrix.count < l.length) { if (m) { this.world.remove(m); m.dispose(); } m = this.many(this.kit.get(n)!, PLAIN, Math.ceil(l.length * 1.5) + 8); m.castShadow = m.receiveShadow = true; this.stands.set(k, m); }
      l.forEach((p, i) => m!.setMatrixAt(i, at.makeTranslation(p.x, p.y, p.z ?? 0).multiply(turn.makeRotationZ(p.turn)).scale(size.set(...(p.size ?? [1, 1, 1]))))); m.count = l.length; m.instanceMatrix.needsUpdate = true;
    }
    this.touch();
  }
  private holes = new Map<number | string, THREE.Group>(); private holeKey = '';
  /** Openings in the ground where roads go under. */
  pits(list: Pit[], key: string) {
    if (key === this.holeKey) return; this.holeKey = key; for (const g of this.holes.values()) { this.world.remove(g); g.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); } this.holes.clear();
    for (const p of list) { const g = pit(p); this.holes.set(p.dive.key, g); this.world.add(g); } this.touch();
  }
  private line: THREE.Mesh | null = null; private lineKey = '';
  /** Train tracks around a place, built again when someone moves far enough. */
  rails(list: Track[], mid: Pt, reach: number, clear: (p: Pt) => boolean) {
    const at: Pt = [Math.round(mid[0] / 400) * 400, Math.round(mid[1] / 400) * 400], key = `${list.length},${at},${Math.round(reach / 300)}`; if (key === this.lineKey) return; this.lineKey = key;
    if (this.line) { this.world.remove(this.line); this.line.geometry.dispose(); } this.line = railway(list, at, reach + 400, clear); if (this.line) this.world.add(this.line); this.touch();
  }
  private coaches: THREE.InstancedMesh[] = [];
  trains(list: Coach[]) {
    if (!list.length && !this.coaches.some((m) => m.count)) return; if (!this.coaches.length) { const names = ['train_car', 'train_end']; if (names.some((n) => !this.kit.has(n))) { for (const n of names) void this.want(n); return; } this.coaches = names.map((n) => { const m = this.many(this.kit.get(n)!, PLAIN, 120); m.castShadow = m.receiveShadow = true; return m; }); }
    const at = new THREE.Matrix4(), turn = new THREE.Matrix4(); for (const m of this.coaches) m.count = 0; for (const c of list) { const m = this.coaches[+c.end]; if (m.count < 120) m.setMatrixAt(m.count++, at.makeTranslation(c.x, c.y, c.z + 0.15).multiply(turn.makeRotationZ(c.turn)).multiply(new THREE.Matrix4().makeRotationY(-c.tilt))); } for (const m of this.coaches) m.instanceMatrix.needsUpdate = true;
  }
  private crowd: THREE.InstancedMesh | null = null;
  /** Small plain figures on the pavements, like the people in an architect's model. */
  folk(list: { x: number; y: number; turn: number; tint: number }[]) {
    if (!this.crowd) { if (!list.length) return; const s = new Shape(); s.beam([0, -0.1, 0], [0.12, -0.1, 0.86], 0.17, '#ffffff'); s.beam([0, 0.1, 0], [-0.12, 0.1, 0.86], 0.17, '#ffffff'); s.beam([0, 0, 0.82], [0, 0, 1.42], 0.42, '#ffffff', 0.26); s.beam([0, 0, 1.45], [0, 0, 1.74], 0.22, '#ead9c8'); this.crowd = this.many(s.mesh().geometry, PLAIN, 700); this.crowd.castShadow = true; }
    const at = new THREE.Matrix4(), turn = new THREE.Matrix4(), c = new THREE.Color(), m = this.crowd; m.count = 0; for (const p of list) { if (m.count >= 700) break; m.setColorAt(m.count, c.set(['#f4f2ee', '#8fa3b5', '#5d6b78', '#d9c7a8', '#c98d74', '#aab7a0'][p.tint % 6])); m.setMatrixAt(m.count++, at.makeTranslation(p.x, p.y, 0.05).multiply(turn.makeRotationZ(p.turn)).scale(new THREE.Vector3(1.15, 1.15, 1.15))); } m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
  private low = new Map<number, THREE.InstancedMesh>();
  async load(base: string) {
    this.base = base; void Promise.all(WALK.map((n) => this.want(n))).then(() => { if (this.built.some((b) => b.deck.kind === 'path')) this.set(this.built.map((b) => b.deck), this.from); });
    const load = new GLTFLoader(), fleet = (gs: THREE.BufferGeometry[], near: boolean) => gs.map((g) => { const f = this.many(g, PLAIN, MOST); f.visible = false; f.castShadow = near; f.receiveShadow = near; return f; });
    const small = await Promise.all(OWN.map((n) => own(load, `${base}models/${n}_far.glb`))); this.build = small.map((g) => { g.computeBoundingBox(); const b = g.boundingBox!; return [b.max.x, b.max.y]; }); this.light = fleet(small, false);
    void Promise.all(OWN.map((n) => own(load, `${base}models/${n}.glb`))).then((gs) => { this.full = fleet(gs, true); this.touch(); }).catch((e) => console.warn(e)); // until then the light ones are used everywhere
    // The trees placed so far were plain stand-ins.
    this.leaves = await Promise.all(['tree_round', 'tree_palm'].map(async (n) => { const g = await own(load, `${base}models/${n}.glb`); g.computeBoundingBox(); const k = 1 / g.boundingBox!.max.z; const c = g.getAttribute('color'), green = new THREE.Color('#a9b99d'), was = new THREE.Color(); for (let i = 0; i < c.count; i++) { was.setRGB(c.getX(i), c.getY(i), c.getZ(i)).lerp(green, 0.6); c.setXYZ(i, was.r, was.g, was.b); } return g.scale(k * 1.15, k * 1.15, k); })); this.greens.forEach((f, i) => { f.geometry = this.leaves![i]; });
    // Headlights fall on the road ahead at night, and two red lamps show behind.
    const flat = new THREE.PlaneGeometry(9, 4.6); flat.translate(6.6, 0, 0.12); this.beams = this.many(flat, pool(), LAMPLIT); this.beams.renderOrder = 4;
    const red = new Shape(); red.lamp = 1.6; for (const y of [-0.6, 0.6]) red.quad([-2.3, y - 0.18, 0.6], [-2.3, y + 0.18, 0.6], [-2.3, y + 0.18, 0.9], [-2.3, y - 0.18, 0.9], '#ff2a1a'); this.tails = this.many(red.mesh().geometry, new THREE.MeshBasicMaterial({ color: '#ff3a26', side: THREE.DoubleSide }), LAMPLIT);
    this.night.push(this.beams, this.tails); this.setMood(this.mood);
  }
  /** Real length of a vehicle in metres, so queues leave the right room. */
  long(v: number, seed: number) { return (this.build[lookOf(v, seed)]?.[0] ?? 2.3) * 2; }
  /** Places vehicles. An empty list hides them all. */
  cars(list: Car[]) {
    if (!list.length && !this.busy) return; this.busy = list.length > 0; const at = new THREE.Matrix4(), lamp = new THREE.Matrix4(), turn = new THREE.Matrix4(), size = new THREE.Vector3(), dark = shine.value > 0.4, all = [...this.light, ...this.full]; for (const f of all) f.count = 0; for (const f of this.low.values()) f.count = 0; let n = 0;
    for (const c of list) {
      const m = lookOf(c.v, c.seed), f = (c.far ? undefined : this.full[m]) ?? this.light[m]; if (!f || f.count >= MOST) continue; at.makeTranslation(c.x, c.y, c.z + 0.15).multiply(turn.makeRotationZ(c.turn)).scale(size.set(c.size, c.size, c.size)); f.setMatrixAt(f.count++, at);
      if (c.z < -0.1) { let g = this.low.get(m); if (!g) { g = this.many(f.geometry, BELOW, 80); g.renderOrder = -8; this.low.set(m, g); } if (g.count < 80) g.setMatrixAt(g.count++, at); continue; }
      if (dark && n < LAMPLIT) { const [half, side] = this.build[m], slim = side / 0.95; this.beams?.setMatrixAt(n, lamp.copy(at).multiply(turn.makeTranslation(half - 2.2, 0, 0))); this.tails?.setMatrixAt(n++, lamp.copy(at).multiply(turn.makeTranslation(2.27 - half, 0, 0)).scale(size.set(1, slim, 1))); }
    }
    for (const f of [...all, ...this.low.values()]) { f.visible = f.count > 0; if (f.count) f.instanceMatrix.needsUpdate = true; } for (const f of [this.beams, this.tails]) if (f) { f.count = n; f.instanceMatrix.needsUpdate = true; }
  }
  private arrows: THREE.InstancedMesh | null = null;
  /** Arrows on the road that show which way traffic flows. */
  flow(list: { x: number; y: number; z: number; turn: number; size: number }[]) {
    if (!this.arrows) { if (!list.length) return; const s = new Shape(); for (const [e, z, c] of [[0.2, 0, '#22313f'], [0, 0.05, '#ffffff']] as const) { s.quad([-5.5 - e, -0.3 - e, z], [3.2, -0.3 - e, z], [3.2, 0.3 + e, z], [-5.5 - e, 0.3 + e, z], c); s.quad([3 - e, -1.05 - e * 1.6, z], [5.5 + e * 2, 0, z], [3 - e, 1.05 + e * 1.6, z], [3 - e, 1.05 + e * 1.6, z], c); } this.arrows = this.many(s.mesh().geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false }), 900); this.setMood(this.mood); this.arrows.renderOrder = 5; }
    const at = new THREE.Matrix4(), turn = new THREE.Matrix4(), size = new THREE.Vector3(), f = this.arrows; f.count = 0; for (const a of list.slice(0, 900)) { at.makeTranslation(a.x, a.y, a.z + 0.3).multiply(turn.makeRotationZ(a.turn)).scale(size.set(a.size, a.size, 1)); f.setMatrixAt(f.count++, at); } f.instanceMatrix.needsUpdate = true;
  }
  private streets: THREE.InstancedMesh[] = [];
  /** Shows small houses; `list` holds the nearest ones. */
  homes(list: Home[]) {
    if (!this.streets.length) { if (!list.length) return; this.streets = ROOFS.map((_, i) => { const f = this.many(house(i).geometry, PLAIN, SHOWN); f.castShadow = f.receiveShadow = true; return f; }); }
    const at = new THREE.Matrix4(), turn = new THREE.Matrix4(), size = new THREE.Vector3(), shade = new THREE.Color(); for (const f of this.streets) f.count = 0;
    for (const h of list) { const f = this.streets[(h.id * 7) % 10 < 5 ? 0 : (h.id * 7) % 10 < 8 ? 1 : 2]; if (f.count >= SHOWN) continue; at.makeTranslation(h.x, h.y, 0).multiply(turn.makeRotationZ(h.turn)).scale(size.set(h.long, h.wide, h.high ?? 5.2 + ((h.id * 13) % 7) * 0.45)); f.setColorAt(f.count, shade.set(this.mood.top ? ROOFTOP[(h.id * 31) % ROOFTOP.length] : '#ffffff')); f.setMatrixAt(f.count++, at); }
    for (const f of this.streets) { f.instanceMatrix.needsUpdate = true; if (f.instanceColor) f.instanceColor.needsUpdate = true; } this.touch();
  }
  private greens: THREE.InstancedMesh[] = []; private leaves: THREE.BufferGeometry[] | null = null; private posts: THREE.InstancedMesh[] = [];
  trees(list: Plant[]) {
    if (!this.greens.length) { if (!list.length) return; this.greens = [false, true].map((p) => { const f = this.many(this.leaves?.[+p] ?? tree(p), PLAIN, TREES); f.castShadow = true; f.receiveShadow = true; return f; }); }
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
    for (const [k, { list, at }] of parts) if (!this.solid.has(k)) { const m = walls(list, at[0], at[1], !!this.mood.top); this.solid.set(k, m); this.world.add(m); } this.touch();
  }
  private tiles = new Map<string, Tile>(); private paints = new Map<string, [number, number]>(); private paintKey = '';
  /** Existing bridges near `centre`. Far ones are made when someone moves there. */
  bridges(list: Span[], centre: Pt, reach: number, look: string) {
    const rich = this.mood.quality !== 'low', want = new Map<string, Span[]>();
    for (const s of list) { const l = s.lift.piece.line, m = l[l.length >> 1]; const i = Math.floor(m[0] / TILE), j = Math.floor(m[1] / TILE); if (Math.abs((i + 0.5) * TILE - centre[0]) > reach + TILE || Math.abs((j + 0.5) * TILE - centre[1]) > reach + TILE) continue; const k = `${i},${j},${look},${rich}`; (want.get(k) ?? want.set(k, []).get(k)!).push(s); }
    for (const [k, t] of this.tiles) if (!want.has(k)) { this.world.remove(t.mesh); t.mesh.geometry.dispose(); this.tiles.delete(k); }
    for (const [k, l] of want) if (!this.tiles.has(k)) { const [i, j] = k.split(',').map(Number), t = tile(l, i * TILE, j * TILE, rich); this.tiles.set(k, t); this.world.add(t.mesh); this.colour(t); } this.touch();
  }
  /** Traffic on existing bridges, 0 to 3, along the drawn line and against it. */
  traffic(level: Map<string, [number, number]>) { const k = [...level].join(); if (k === this.paintKey) return; this.paintKey = k; this.paints = level; for (const t of this.tiles.values()) this.colour(t); this.map?.triggerRepaint(); }
  private colour(t: Tile) {
    const c = t.mesh.geometry.getAttribute('color') as THREE.BufferAttribute, g = t.mesh.geometry.getAttribute('glow') as THREE.BufferAttribute, base = new THREE.Color(), mark = new THREE.Color();
    for (const s of t.spans) {
      const [first, n] = t.top.get(s.lift.piece.key)!, pair = this.paints.get(s.lift.piece.key) ?? [0, 0]; base.set(s.colour);
      for (let i = 0; i < n; i++) for (let j = 0; j < 6; j++) { const v = s.lift.piece.dir ? Math.max(...pair) : pair[j < 3 ? 0 : 1], on = marked(v, j); if (on) mark.set(LEVELS[v]); const k = on ? mark : base; for (let q = 0; q < 6; q++) { const at = first + (i * 6 + j) * 6 + q; c.setXYZ(at, k.r, k.g, k.b); g.setX(at, on ? -1 : 0); } }
    }
    c.needsUpdate = g.needsUpdate = true;
  }
  onRemove() { this.clear(); this.world.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.pen?.dispose(); this.pen = null; }
  private clear() { for (const b of this.built) { this.world.remove(b.group); b.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); } this.built = []; }
  /** Where the camera looks, so numbers stay small and shadows are sharp there. */
  locate(from: (p: Pt) => Pt, hub?: Pt, reach = 900) { this.from = from; if (hub) this.hub = hub; this.world.position.set(-this.hub[0], -this.hub[1], 0); const c = this.sun.shadow.camera, r = Math.min(1500, Math.max(180, reach)); c.left = c.bottom = -r; c.right = c.top = r; c.near = 10; c.far = r * 6; c.updateProjectionMatrix(); this.far = r; this.touch(); }
  private far = 900;
  set(decks: Deck[], from: (p: Pt) => Pt) { this.clear(); this.from = from; this.built = decks.filter((d) => lineLength(d.line) > 12).map((d) => make(d, this.kit)); for (const b of this.built) this.world.add(b.group); this.touch(); }
  /** Digs a new way down, or raises a new bridge. */
  grow(id: number, k: number) { const hole = this.holes.get(`n${id}`); if (hole) hole.scale.z = Math.max(0.02, k); this.built.find((b) => b.deck.id === id)?.grow(k); this.touch(); }
  render(_: unknown, o: gl.CustomRenderMethodInput) {
    if (!this.pen || !this.map || this.map.getZoom() < 14.6) return; const { from, hub, pen } = this;
    // One metre east and one metre north on the map's grid, measured at the place being looked at.
    const spot = (p: Pt) => { const [lon, lat] = from(p); return gl.MercatorCoordinate.fromLngLat([lon, lat], 0); }, m = spot(hub), e = spot([hub[0] + 100, hub[1]]), n = spot([hub[0], hub[1] + 100]), up = m.meterInMercatorCoordinateUnits();
    this.eye.projectionMatrix.fromArray(o.defaultProjectionData.mainMatrix as unknown as number[]).multiply(new THREE.Matrix4().makeTranslation(m.x, m.y, m.z)).multiply(new THREE.Matrix4().makeScale((e.x - m.x) / 100, (n.y - m.y) / 100, up)); this.eye.projectionMatrixInverse.copy(this.eye.projectionMatrix).invert();
    const s = sunAt(this.mood), d = this.far * 2.6 / Math.hypot(...s); this.sun.position.set(s[0] * d, s[1] * d, s[2] * d);
    pen.resetState(); const c = this.map.getCanvas(); pen.setViewport(0, 0, c.width, c.height); this.turn++; if (this.stale || (this.busy && (this.mood.quality === 'high' || this.turn % 3 === 0))) { pen.shadowMap.needsUpdate = true; this.stale = false; }
    pen.clearStencil(); pen.render(this.scene, this.eye); pen.resetState();
  }
}

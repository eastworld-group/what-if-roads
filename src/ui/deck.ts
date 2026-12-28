import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as gl from 'maplibre-gl';
import type { Kind, Pt } from '../sim/types';
import { cutLine, lineLength } from '../sim/geo';
import type { Home } from './homes';

/** One raised road, in metres. `wet` says where it is above water, so a bridge gets its arch there. */
export interface Deck { id: number; kind: Kind; line: Pt[]; lanes: number; high: [boolean, boolean]; wet: (p: Pt) => boolean; colour: string }
const TOP: Partial<Record<Kind, number>> = { bridge: 8, skyway: 13, ramp: 6, path: 7 }, STEP = 5;
export const raised = (k: Kind) => k in TOP;

/** Height above the ground at each distance along the road: up a slope, level, and down again. */
export function heightOf(kind: Kind, total: number, high: [boolean, boolean]) {
  const top = TOP[kind] ?? 0, [a, b] = high.map((h) => (h ? Math.min(top, 8) : 0.3)), reach = Math.min(total * 0.42, top * 13), ease = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
  if (kind === 'ramp' && high[0] !== high[1]) return (s: number) => a + (b - a) * ease(s / total);
  return (s: number) => Math.min(a + (top - a) * ease(s / reach), b + (top - b) * ease((total - s) / reach));
}
type V = [number, number, number];
/** Collects flat-coloured quads. Sides facing away from the light are baked darker, which keeps the map's drawn look. */
class Shape {
  at: number[] = []; tint: number[] = [];
  quad(a: V, b: V, c: V, d: V, colour: string, shade = 1) { const k = new THREE.Color(colour).multiplyScalar(shade); for (const p of [a, b, c, a, c, d]) { this.at.push(...p); this.tint.push(k.r, k.g, k.b); } }
  /** A post or beam between two points, `w` metres thick. */
  beam(a: V, b: V, w: number, colour: string, deep = w) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], flat = Math.hypot(d[0], d[1]), n = Math.hypot(flat, d[2]) || 1, side: V = flat > 0.01 ? [-d[1] / flat, d[0] / flat, 0] : [1, 0, 0];
    const f = d.map((v) => v / n), up: V = [f[1] * side[2] - f[2] * side[1], f[2] * side[0] - f[0] * side[2], f[0] * side[1] - f[1] * side[0]];
    const c = (p: V, i: number, j: number): V => [0, 1, 2].map((q) => p[q] + (side[q] * i * w + up[q] * j * deep) / 2) as V, ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    ring.forEach(([i, j], q) => { const [k, l] = ring[(q + 1) % 4]; this.quad(c(a, i, j), c(a, k, l), c(b, k, l), c(b, i, j), colour, [0.72, 0.86, 1, 0.78][q]); });
    this.quad(c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1), colour);
  }
  mesh() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.tint, 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); m.frustumCulled = false; return m; }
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
  const uv = g.getAttribute('uv'), nor = g.getAttribute('normal'), out = new Float32Array(uv.count * 3), c = new THREE.Color('#8899a6'), pic = skin?.image as (CanvasImageSource & { width: number; height: number }) | undefined; let px: Uint8ClampedArray | null = null; const W = pic?.width ?? 0, H = pic?.height ?? 0;
  if (pic) { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d', { willReadFrequently: true })!; x.drawImage(pic, 0, 0); px = x.getImageData(0, 0, W, H).data; }
  for (let i = 0; i < uv.count; i++) {
    if (px) { const x = Math.min(W - 1, Math.max(0, Math.floor(uv.getX(i) * W))), y = Math.min(H - 1, Math.max(0, Math.floor(uv.getY(i) * H))), k = (y * W + x) * 4; c.setRGB(px[k] / 255, px[k + 1] / 255, px[k + 2] / 255, THREE.SRGBColorSpace); }
    const s = 0.78 + 0.22 * Math.max(0, nor.getZ(i)) + 0.08 * nor.getY(i); out.set([c.r * s, c.g * s, c.b * s], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3)); g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g;
}
const ROOFS = ['#d8b09a', '#c9c3bb', '#d6c3a0'], SHOWN = 9000;
/** A plain house one metre long, wide and high: pale walls and a pitched roof. */
function house(roof: string) {
  const s = new Shape(), wall = '#f3eee7', e = 0.6, o = 0.54, v = (x: number, y: number, z: number): V => [x, y, z];
  s.quad(v(-0.5, -0.5, 0), v(0.5, -0.5, 0), v(0.5, -0.5, e), v(-0.5, -0.5, e), wall, 0.9); s.quad(v(-0.5, 0.5, 0), v(0.5, 0.5, 0), v(0.5, 0.5, e), v(-0.5, 0.5, e), wall, 0.8);
  for (const x of [-0.5, 0.5]) { s.quad(v(x, -0.5, 0), v(x, 0.5, 0), v(x, 0.5, e), v(x, -0.5, e), wall, 0.84); s.quad(v(x, -0.5, e), v(x, 0.5, e), v(x, 0, 1), v(x, 0, 1), wall, 0.84); }
  s.quad(v(-o, -o, e - 0.03), v(o, -o, e - 0.03), v(o, 0, 1), v(-o, 0, 1), roof, 1); s.quad(v(-o, o, e - 0.03), v(o, o, e - 0.03), v(o, 0, 1), v(-o, 0, 1), roof, 0.84); return s.mesh();
}
interface Built { deck: Deck; scene: THREE.Scene; origin: Pt; grow: (k: number) => void }

function make(d: Deck): Built {
  const total = lineLength(d.line), n = Math.max(4, Math.ceil(total / STEP)), up = heightOf(d.kind, total, d.high), half = d.kind === 'path' ? 3 : 4 + d.lanes * 1.4 /* as wide as the map draws its roads, a little more than life */, o = d.line[0];
  const spots = Array.from({ length: n + 1 }, (_, i) => { const s = (total * i) / n, p = cutLine(d.line, Math.min(total - 0.01, Math.max(0.01, s)))[2]; return { s, x: p[0] - o[0], y: p[1] - o[1], z: up(s), wet: d.wet(p) }; });
  const across = spots.map((_, i) => { const a = spots[Math.max(0, i - 1)], b = spots[Math.min(n, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [-(b.y - a.y) / l, (b.x - a.x) / l]; });
  const at = (i: number, side: number, lift = 0): V => [spots[i].x + across[i][0] * side, spots[i].y + across[i][1] * side, Math.max(0.1, spots[i].z + lift)];
  const halves = [new Shape(), new Shape()], legs = new Shape(), arch = new Shape(), mid = Math.floor(n / 2);
  const slab = (s: Shape, i: number) => {
    const j = i + 1; s.quad(at(i, -half), at(j, -half), at(j, half), at(i, half), d.colour);
    for (const q of [-half, half]) { s.quad(at(i, q, 0.9), at(j, q, 0.9), at(j, q, -1.3), at(i, q, -1.3), '#a9a49c', q < 0 ? 0.95 : 0.8); s.quad(at(i, q, 0.9), at(j, q, 0.9), at(j, q * 0.95, 0.9), at(i, q * 0.95, 0.9), '#dedad3'); }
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
  const scene = new THREE.Scene(), parts = [...halves, legs, arch, crane].map((s) => s.mesh()); parts.forEach((m) => scene.add(m));
  const cut = (m: THREE.Mesh, k: number) => m.geometry.setDrawRange(0, Math.round((m.geometry.getAttribute('position').count / 6) * Math.max(0, Math.min(1, k))) * 6);
  const grow = (k: number) => { parts[2].scale.z = Math.max(0.01, Math.min(1, k / 0.35)); cut(parts[0], (k - 0.25) / 0.5); cut(parts[1], (k - 0.25) / 0.5); cut(parts[3], (k - 0.7) / 0.3); parts[4].visible = k < 1; };
  grow(1); return { deck: d, scene, origin: o, grow };
}

/** Draws raised roads in 3D inside the map, sharing its depth, so buildings and bridges hide each other correctly. */
export class DeckLayer implements gl.CustomLayerInterface {
  readonly id = 'decks'; readonly type = 'custom' as const; readonly renderingMode = '3d' as const;
  private built: Built[] = []; private pen: THREE.WebGLRenderer | null = null; private eye = new THREE.Camera(); private map: gl.Map | null = null; private from: (p: Pt) => Pt = (p) => p;
  onAdd(map: gl.Map, context: WebGLRenderingContext | WebGL2RenderingContext) { this.map = map; this.pen = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: context as WebGL2RenderingContext, antialias: true }); this.pen.autoClear = false; }
  /** Vehicle models: four cars from the KayKit pack, then the box-built ones. */
  private fleet: THREE.InstancedMesh[] = []; private road = new THREE.Scene(); private side = new THREE.Group(); private hub: Pt = [0, 0]; private busy = false;
  async load(base: string) {
    const load = new GLTFLoader(), sets = await Promise.all(CARS.map(async (n) => {
      const { scene } = await load.loadAsync(`${base}models/car_${n}.gltf`), parts: THREE.BufferGeometry[] = []; let skin: THREE.Texture | null = null; scene.updateMatrixWorld(true);
      scene.traverse((o) => { if (o instanceof THREE.Mesh) { const g = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); parts.push(g); skin ??= (o.material as THREE.MeshStandardMaterial).map; } });
      const g = mergeGeometries(parts); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 2); g.computeBoundingBox(); const b = g.boundingBox!, k = 4.5 / (b.max.x - b.min.x); g.translate(0, 0, -b.min.z); g.scale(k, k, k); return new THREE.InstancedMesh(paint(g, skin), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), MOST);
    }));
    this.fleet = [...sets, ...boxes().map((m) => new THREE.InstancedMesh(m.geometry, m.material as THREE.Material, MOST))];
    for (const f of this.fleet) { f.count = 0; f.frustumCulled = false; this.side.add(f); } this.side.scale.y = -1; this.road.add(this.side); this.map?.triggerRepaint();
  }
  /** Places vehicles around `hub`, in metres. An empty list hides them all. */
  cars(list: Car[], hub: Pt) {
    this.hub = hub; this.busy = list.length > 0; const at = new THREE.Matrix4(), turn = new THREE.Matrix4(); for (const f of this.fleet) f.count = 0;
    for (const c of list) { const f = this.fleet[c.model]; if (!f || f.count >= MOST) continue; at.makeTranslation(c.x - hub[0], c.y - hub[1], c.z + 0.15).multiply(turn.makeRotationZ(c.turn)).scale(new THREE.Vector3(c.size, c.size, c.size)); f.setMatrixAt(f.count++, at); }
    for (const f of this.fleet) f.instanceMatrix.needsUpdate = true;
  }
  private town = new THREE.Scene(); private yards = new THREE.Group(); private streets: THREE.InstancedMesh[] = []; private centre: Pt = [0, 0];
  /** Shows small houses around `centre`; `list` holds the nearest ones. */
  homes(list: Home[], centre: Pt) {
    if (!this.streets.length) { this.streets = ROOFS.map((r) => { const m = house(r), f = new THREE.InstancedMesh(m.geometry, m.material as THREE.Material, SHOWN); f.frustumCulled = false; this.yards.add(f); return f; }); this.yards.scale.y = -1; this.town.add(this.yards); }
    this.centre = centre; const at = new THREE.Matrix4(), turn = new THREE.Matrix4(), size = new THREE.Vector3(); for (const f of this.streets) f.count = 0;
    for (const h of list) { const f = this.streets[(h.id * 7) % 10 < 5 ? 0 : (h.id * 7) % 10 < 8 ? 1 : 2]; if (f.count >= SHOWN) continue; at.makeTranslation(h.x - centre[0], h.y - centre[1], 0).multiply(turn.makeRotationZ(h.turn)).scale(size.set(h.long, h.wide, 7.5)); f.setMatrixAt(f.count++, at); }
    for (const f of this.streets) f.instanceMatrix.needsUpdate = true; this.map?.triggerRepaint();
  }
  onRemove() { this.clear(); this.pen?.dispose(); this.pen = null; }
  private clear() { for (const b of this.built) b.scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); this.built = []; }
  locate(from: (p: Pt) => Pt) { this.from = from; }
  set(decks: Deck[], from: (p: Pt) => Pt) { this.clear(); this.from = from; this.built = decks.filter((d) => lineLength(d.line) > 12).map(make); this.map?.triggerRepaint(); }
  grow(id: number, k: number) { this.built.find((b) => b.deck.id === id)?.grow(k); this.map?.triggerRepaint(); }
  render(_: unknown, o: gl.CustomRenderMethodInput) {
    if (!this.pen || (!this.built.length && !this.busy && !this.streets.some((f) => f.count)) || !this.map || this.map.getZoom() < 14.6) return;
    const view = new THREE.Matrix4().fromArray(o.defaultProjectionData.mainMatrix as unknown as number[]); this.pen.resetState();
    for (const b of this.built) {
      const [lon, lat] = this.from(b.origin), m = gl.MercatorCoordinate.fromLngLat([lon, lat], 0), k = m.meterInMercatorCoordinateUnits();
      this.eye.projectionMatrix = view.clone().multiply(new THREE.Matrix4().makeTranslation(m.x, m.y, m.z)).multiply(new THREE.Matrix4().makeScale(k, -k, k)); this.pen.render(b.scene, this.eye);
    }
    const place = (scene: THREE.Scene, hub: Pt) => { const [lon, lat] = this.from(hub), m = gl.MercatorCoordinate.fromLngLat([lon, lat], 0), k = m.meterInMercatorCoordinateUnits(); this.eye.projectionMatrix = view.clone().multiply(new THREE.Matrix4().makeTranslation(m.x, m.y, m.z)).multiply(new THREE.Matrix4().makeScale(k, k, k)); this.pen!.render(scene, this.eye); };
    if (this.streets.some((f) => f.count)) place(this.town, this.centre); if (this.busy) place(this.road, this.hub);
  }
}

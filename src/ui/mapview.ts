import * as gl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { Protocol } from 'pmtiles';
import type { DrawPt, Edit, MapData, Pt } from '../sim/types';
import { coaches, tracks, type Track } from './rails';
import { classInfo } from '../sim/assumptions';
import { routesOn } from '../routes';
import { crossing, cutLine, lineLength, project, smooth } from '../sim/geo';
import { buildNetwork, type Network, type Piece } from '../sim/network';
import type { Scene } from '../sim/compare';
import { CASE, FILL as ROAD_FILL, FIRST_LABEL, mapStyle, width, CLEAN, CLEAN_CASE, CLEAN_FILL, AIR, AIR_CASE, AIR_FILL } from './style';
import type { Block, Car, Deck, DeckLayer, Lamp, Mood, Pit, Plant, Prop, Span } from './deck';
import { alongOf, depthOf, dig, dives, openings, roofed, type Dive } from './dive';
import { heightOf, liftAt, lifts, raised, type Lift } from './lift';
import { tidy, type Home } from './homes';
import { tilesNear } from './footprints';

gl.setWorkerUrl(workerUrl);
gl.addProtocol('pmtiles', new Protocol().tile);
const CAR_COLOURS = ['#33506b', '#7a4b94', '#1f7f86', '#54606b'];
const SIZE: Pt[] = [[4.4, 1.9], [7, 2.2], [11, 2.7], [9, 2.6], [2.8, 1.5], [2.1, 0.8]]; // length, width in metres
const BLUE = '#0b57ff', BAD = '#e4483d', TILT = 55, NEAR = 14.6;
const FILL: any = ['case', ['==', ['get', 'bad'], true], BAD, ROAD_FILL]; // red while something is in the way
const DECK_FILL: Record<number, string> = { 7: '#e892a2', 5: '#fcd6a4', 4: '#f7fabf', 3: '#ffffff' };
type Add = Extract<Edit, { type: 'add' }>;
/** How the map looks. It never changes a test result. */
export interface Look { buildings: 'simple' | 'detailed' | 'none'; roads: 'plain' | 'map' | 'lanes' }
const within = (ring: Pt[], [x, y]: Pt) => { let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = [ring[i], ring[j]]; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) on = !on; } return on; };
/** Whether a road ends up pointing the other way, as a U-turn does. */
const turnsBack = (p: Piece) => { const l = p.line, n = l.length, a = Math.atan2(l[1][1] - l[0][1], l[1][0] - l[0][0]), b = Math.atan2(l[n - 1][1] - l[n - 2][1], l[n - 1][0] - l[n - 2][0]); return Math.cos(a - b) < -0.5; };
export interface Pin { p: Pt; icon: string; label: string; /** A quieter dot, for something already on the map. */ soft?: boolean; /** What a click does. */ go?: () => void }
type Feature = { type: 'Feature'; properties: Record<string, unknown>; geometry: { type: 'LineString' | 'Point' | 'Polygon'; coordinates: any } };
const collect = (features: Feature[]) => ({ type: 'FeatureCollection' as const, features }) as any;

/** The map: an open-source MapLibre base with our own changes, traffic and vehicles on top. */
export class MapView {
  readonly map: gl.Map; private over: HTMLCanvasElement; private g: CanvasRenderingContext2D; private ready: Promise<void>; private pins: gl.Marker[] = [];
  private net!: Network; private boxes: { p: Piece; box: number[] }[] = []; private shown = ''; private lens = new Map<Piece, number>(); private base = new Map<string, Piece>();
  scene: Scene | null = null; sceneNet: Network | null = null; time = 0; onTap: (p: Pt) => void = () => {};
  /** Called while a dot is dragged; `done` is true when it is let go. */
  /** Pressing on the road being drawn, away from its dots, adds a dot there. Returns its number, or -1. */
  bend: (p: Pt) => number = () => -1;
  onDrag: (i: number, p: Pt, done: boolean) => void = () => {}; onHover: (p: Pt | null, x: number, y: number) => void = () => {}; onBox: (a: Pt, b: Pt) => void = () => {};
  /** What a press on the map does: move the map, start a road when `grabs` says so, or draw a box. */
  mode: 'move' | 'build' | 'box' = 'move'; grabs: (p: Pt) => boolean = () => false; private dots: Pt[] = []; private quiet = 0;

  /** True while the city is drawn in 3D. `top` looks at it from straight above. */
  solid = false; top = false;
  /** True while the real satellite photo lies under the roads. It is only for looking at: nothing is traced from it. */
  photo = false; /** Whether Top uses the brown colours seen from the air. Otherwise it is white, like 3D. */ aerial = false; private get air() { return (this.top && this.aerial) || this.photo; }
  async satellite(on: boolean) {
    this.photo = this.mood.dark = on; this.kit?.layer.setMood(this.mood); await this.ready; const m = this.map;
    if (on && !m.getSource('sat')) { m.addSource('sat', { type: 'raster', tiles: [`${new URL('./', location.href.split('#')[0]).href}sat/{z}/{x}/{y}.webp`], tileSize: 256, minzoom: 9, maxzoom: 14, bounds: [120.86, 14.1, 121.2, 14.83], attribution: 'Contains modified Copernicus Sentinel data 2024–2026' }); m.addLayer({ id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-fade-duration': 150, 'raster-brightness-min': 0.09, 'raster-contrast': -0.08, 'raster-saturation': -0.06 } }, 'tunnel-case'); }
    if (m.getLayer('sat')) m.setLayoutProperty('sat', 'visibility', on ? 'visible' : 'none'); await this.dress(this.look);
  } private three: Promise<{ layer: DeckLayer }> | null = null; private kit: Awaited<NonNullable<MapView['three']>> | null = null;
  private streams: Pt[][] = []; private adds: { e: Add; line: Pt[] }[] = []; private water: { ring: Pt[]; box: number[] }[] = []; private colours = ''; private works = 0; private gone: number[] = []; private look: Look = { buildings: 'simple', roads: 'map' }; private colour = new Map<string, any>();

  constructor(host: HTMLElement, private data: MapData, private file: string) {
    const [s, w, n, e] = data.bbox, pad = 0.02;
    this.map = new gl.Map({ container: host, style: mapStyle(file), maxPitch: 65, bounds: [w, s, e, n], fitBoundsOptions: { padding: 0 }, maxBounds: [w - pad, s - pad, e + pad, n + pad], maxZoom: 19.5, dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false });
    this.map.touchZoomRotate.disableRotation(); this.map.addControl(new gl.AttributionControl({ compact: false }), 'bottom-right');
    if (data.detail === 'major') this.map.jumpTo({ center: [121.045, 14.575], zoom: 11.6 }); else this.map.jumpTo({ center: [(w + e) / 2, (s + n) / 2], zoom: 14.2 });
    this.room(); this.map.on('resize', () => this.room());
    this.over = document.createElement('canvas'); this.over.className = 'vehicles'; host.append(this.over); this.g = this.over.getContext('2d')!;
    this.dragging();
    this.map.on('click', (ev) => { if (performance.now() > this.quiet) this.onTap(this.net.proj.to([ev.lngLat.lng, ev.lngLat.lat])); });
    this.map.on('render', () => { this.pace(); this.vehicles(); }); if (location.hostname === 'localhost') Object.assign(window, { __map: this.map, __view: this }); this.map.on('movestart', () => this.onMove()); this.map.on('moveend', () => { this.near(); this.fresh = true; this.onStay(this.centre); }); this.map.on('idle', () => { if (this.fresh) { this.fresh = false; if (this.solid) this.near(); } });
    this.ready = new Promise((done) => this.map.once('style.load', () => { this.layers(); done(); }));
  }
  private dragging() {
    const m = this.map, c = m.getCanvasContainer(), box = document.createElement('div'); box.className = 'marquee'; box.hidden = true; m.getContainer().append(box);
    type Drag = { how: 'dot' | 'road' | 'box' | 'pan'; i: number; from: Pt; at: Pt; moved: boolean }; let d: Drag | null = null;
    const at = (e: MouseEvent): Pt => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, ground = (q: Pt) => { const p = m.unproject(q); return this.net.proj.to([p.lng, p.lat]); };
    const dot = (q: Pt, reach: number) => { let b = -1, far = reach; this.dots.forEach((p, k) => { const o = m.project(p), e = Math.hypot(o.x - q[0], o.y - q[1]); if (e < far) { far = e; b = k; } }); return b; };
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) { d = null; box.hidden = true; m.dragPan.enable(); return; } const q = at(e); let i = dot(q, e.pointerType === 'mouse' ? 15 : 26); if (i < 0 && !e.button && this.mode === 'build') i = this.bend(ground(q));
      const how = e.button === 1 || e.button === 2 ? 'pan' : e.button ? null : this.mode === 'box' ? 'box' : i >= 0 ? 'dot' : this.mode === 'build' && e.pointerType === 'mouse' && this.grabs(ground(q)) ? 'road' : null;
      if (!how) return; d = { how, i, from: q, at: q, moved: false }; if (how !== 'pan') m.dragPan.disable(); if (how === 'road') this.onTap(ground(q));
    }, true);
    window.addEventListener('pointermove', (e: PointerEvent) => {
      if (!e.isPrimary) return; const q = at(e); if (!d) { if (e.pointerType === 'mouse') this.onHover(c.contains(e.target as Node) ? ground(q) : null, q[0], q[1]); return; }
      if (Math.hypot(q[0] - d.from[0], q[1] - d.from[1]) > 6) d.moved = true;
      if (d.how === 'pan') m.panBy([d.at[0] - q[0], d.at[1] - q[1]], { duration: 0 });
      if (d.how === 'dot' && d.moved) this.onDrag(d.i, ground(q), false);
      if (d.how === 'road') this.onHover(ground(q), q[0], q[1]);
      if (d.how === 'box') { box.hidden = !d.moved; box.style.cssText = `left:${Math.min(q[0], d.from[0])}px;top:${Math.min(q[1], d.from[1])}px;width:${Math.abs(q[0] - d.from[0])}px;height:${Math.abs(q[1] - d.from[1])}px`; }
      d.at = q;
    });
    const up = (e: PointerEvent) => {
      if (!d || !e.isPrimary) return; const o = d; d = null; box.hidden = true; m.dragPan.enable(); if (o.how === 'pan') return; if (o.how === 'road' || o.moved) this.quiet = performance.now() + 80;
      if (e.type === 'pointercancel') return; if (o.how === 'dot' && o.moved) this.onDrag(o.i, ground(o.at), true); if (o.how === 'road' && o.moved) this.onTap(ground(o.at)); if (o.how === 'box' && o.moved) this.onBox(ground(o.from), ground(o.at));
    };
    window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  }
  /** Turns the 3D view on or off. The 3D engine is only downloaded the first time. */
  async tilt(on: boolean, look?: Pt[], top = false, near = false, close = 16.6) {
    this.solid = on; const was = this.top; this.top = on && top; this.mood.top = this.top && this.aerial; this.kit?.layer.setMood(this.mood); if (was || this.top) void this.dress(this.look); await this.ready; const m = this.map, flat = m.getStyle().layers.map((l) => l.id).filter((id) => /^edits-(high|high-case)$/.test(id));
    if (look?.length) this.focus(look, 40, close); else m.easeTo({ pitch: on && !this.top ? TILT : 0, ...(on ? (near && m.getZoom() < 15.6 ? { zoom: 15.6 } : {}) : { bearing: 0 }), duration: 900 });
    if (on) {
      if (!m.getLayer('doomed-3d')) m.addLayer({ id: 'doomed-3d', type: 'fill-extrusion', source: 'doomed', paint: { 'fill-extrusion-color': BAD, 'fill-extrusion-height': 9 } }, FIRST_LABEL);
      this.three ??= import('./deck').then(({ DeckLayer }) => { const layer = new DeckLayer(); m.addLayer(layer, FIRST_LABEL); layer.load(new URL('./', location.href.split('#')[0]).href).catch((e) => console.warn('3D vehicles could not be loaded', e)); this.kit = { layer }; layer.locate(this.net.proj.from); layer.setMood(this.mood); return this.kit; });
      await Promise.all([this.three, this.survey()]); if (!this.solid) return;
    }
    if (this.kit) m.setLayoutProperty('decks', 'visibility', on ? 'visible' : 'none'); if (m.getLayer('decks') && m.getLayer('road-names')) m.moveLayer('road-names', on ? 'decks' : FIRST_LABEL); if (m.getLayer('doomed-3d')) m.setLayoutProperty('doomed-3d', 'visibility', on ? 'visible' : 'none'); this.houses();
    for (const id of ['rail', 'rail-dash']) if (m.getLayer(id)) m.setLayerZoomRange(id, id === 'rail' ? 0 : 13, on && this.rail.length ? 15 : 24);
    for (const id of flat) m.setLayerZoomRange(id, 0, on ? NEAR : 24); for (const id of ['case', 'case-mid', 'end-case', 'end', 'mid', 'end-high-case', 'end-high', 'shade', 'path-case', 'path-bed', 'path']) m.setLayerZoomRange(`edits-${id}`, 0, on ? 15.8 : 24); m.setFilter('edits-glow', ['all', ['has', 'part'], ['in', ['get', 'part'], ['literal', ['all', 'changed']]], ...(on ? [['!', ['get', 'high']], ['!', ['get', 'path']]] : [])] as any); this.colours = ''; this.raise(); this.apart(on); this.names();
  }
  /** Changes how buildings and roads are drawn. */
  async dress(look: Look) {
    this.look = { ...look }; await this.ready; const m = this.map, full = JSON.stringify(ROAD_FILL), mine = JSON.stringify(FILL), edge = JSON.stringify(CASE);
    for (const l of m.getStyle().layers) {
      if (l.type !== 'line') continue; const was = this.colour.get(l.id) ?? l.paint?.['line-color'], k = JSON.stringify(was); if (k !== full && k !== mine && k !== edge) continue; this.colour.set(l.id, was);
      m.setPaintProperty(l.id, 'line-color', !this.air && look.roads !== 'plain' ? was : k === edge ? (this.air ? AIR_CASE : CLEAN_CASE) : k === full ? (this.air ? AIR_FILL : CLEAN_FILL) : ['case', ['==', ['get', 'bad'], true], BAD, this.air ? AIR_FILL : CLEAN_FILL]);
    }
    // Start from the full colours, then lay the chosen palette on top.
    for (const [id, paint] of [...Object.entries(CLEAN), ...Object.entries(AIR)]) if (m.getLayer(id)) for (const k of Object.keys(paint)) { const key = `${id} ${k}`; if (!this.first.has(key)) this.first.set(key, m.getPaintProperty(id, k as any)); }
    for (const set of [CLEAN, AIR]) for (const [id, paint] of Object.entries(set)) if (m.getLayer(id)) for (const k of Object.keys(paint)) { const own = this.air ? AIR[id]?.[k] : undefined, plain = this.air || look.roads === 'plain' ? CLEAN[id]?.[k] : undefined; m.setPaintProperty(id, k as any, (own ?? plain ?? this.first.get(`${id} ${k}`)) as any); }
    m.setLayoutProperty('road-names', 'text-size', ['interpolate', ['linear'], ['zoom'], 12, look.roads === 'plain' ? 11 : 10, 17, look.roads === 'plain' ? 15 : 13]);
    if (!m.getLayer('middle')) m.addLayer({ id: 'middle', type: 'line', source: 'map', 'source-layer': 'roads', minzoom: 15.2, filter: ['all', ['!', ['has', 'oneway']], ['!', ['has', 'wip']], ['!', ['has', 'tunnel']], ['>=', ['get', 'rank'], 2]], paint: { 'line-color': '#8a7a5c', 'line-width': ['interpolate', ['linear'], ['zoom'], 15.2, 0.6, 18, 2], 'line-dasharray': [6, 5] } } as any, 'veil');
    m.setLayoutProperty('middle', 'visibility', look.roads === 'lanes' ? 'visible' : 'none'); this.colours = ''; this.houses(); this.raise(); this.names();
  }
  /** Paint as the style file has it, kept so the full-colour look can come back. */
  private first = new Map<string, unknown>();
  private town: Home[] | null = null; private rings: Pt[][] = [];
  /** The simple look: works out the tidy buildings once, then shows them. */
  private settle() {
    if (this.town || !this.data.buildings.length) return; this.rings = this.data.buildings.map((b) => b.map(this.net.proj.to)); this.town = tidy(this.rings);
    this.put('blocks', this.town.map((h) => ({ type: 'Feature', id: h.id, properties: { small: h.small }, geometry: { type: 'Polygon', coordinates: [[...h.ring, h.ring[0]].map(this.net.proj.from)] } })));
  }
  /** The time of day, weather and detail of the 3D view. */
  mood: Mood = { hour: 'day', quality: 'medium', rain: false, hide: [] }; private wet_ = 0;
  setMood(mood: Mood) { const was = this.mood; this.mood = { ...mood, top: this.top && this.aerial, dark: this.photo }; this.kit?.layer.setMood(this.mood); this.names(); if (was.quality !== mood.quality || was.hour !== mood.hour || was.hide.join() !== mood.hide.join()) this.near(); cancelAnimationFrame(this.wet_); if (mood.rain && !matchMedia('(prefers-reduced-motion: reduce)').matches) { let last = 0; const fall = (now: number) => { if (now - last > 40 && this.solid) { last = now; this.vehicles(); } this.wet_ = requestAnimationFrame(fall); }; this.wet_ = requestAnimationFrame(fall); } else this.vehicles(); }
  /** Called once when a playing 3D replay draws too slowly to look smooth. */
  onSlow: () => void = () => {}; private ticks: number[] = [];
  private pace() {
    if (!this.solid || !this.scene || document.hidden) { this.ticks = []; return; } const now = performance.now(); if (this.ticks.length && now - this.ticks[this.ticks.length - 1] > 1500) this.ticks = []; this.ticks.push(now);
    if (this.ticks.length > 60) { const each = (now - this.ticks[0]) / 60; this.ticks = []; if (each > 55) this.onSlow(); }
  }
  /** A slow look around the towers of Ayala, behind the first screen. */
  async tour() {
    await this.ready; const m = this.map; m.jumpTo({ center: [121.0262, 14.5545], zoom: 16.1, pitch: 60, bearing: -38 }); this.near();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && this.mood.quality !== 'low') m.easeTo({ bearing: 32, duration: 80000, easing: (t) => t });
  }
  rest() { this.map.stop(); this.near(); }
  /** Keeps the middle of the view clear of the panel and dock. */
  private room() { const wide = this.map.getContainer().clientWidth > 760; this.map.setPadding(wide ? { left: 366, right: 60, top: 60, bottom: 100 } : { left: 0, right: 0, top: 50, bottom: 0 }); }
  /** The pictures that make up the view, and a way to act right after each one is drawn, for making a video. */
  pictures = () => [this.map.getCanvas(), this.over];
  frames = (go: () => void) => { const f = () => { go(); }; this.map.on('render', f); const id = setInterval(() => this.map.triggerRepaint(), 33); return () => { clearInterval(id); this.map.off('render', f); }; };
  onStay: (at: Pt) => void = () => {}; get centre(): Pt { const c = this.map.getCenter(); return [c.lng, c.lat]; }
  visit(at: Pt) { this.ready.then(() => this.map.flyTo({ center: at, zoom: Math.max(16.4, this.map.getZoom()), duration: 1400 })); }
  turn(by: number) { this.map.easeTo({ bearing: this.map.getBearing() + by, duration: 500 }); }
  /** Light names on a dark map at night, and the usual ones otherwise. */
  private names() {
    const m = this.map, night = this.solid && this.mood.hour === 'night', dark = night || this.air; if (!m.getLayer('dusk')) return; for (const id of ['road-names', 'water-names', 'spots', 'districts', 'cities']) m.setLayoutProperty(id, 'visibility', this.mood.hide.includes('names') ? 'none' : 'visible');
    const [tone, much] = night ? ['#141b28', 0.8] : this.mood.hour === 'sunset' ? ['#f0915a', 0.2] : ['#5f7188', 0]; m.setPaintProperty('dusk', 'background-color', tone); m.setPaintProperty('dusk', 'background-opacity', Math.min(0.85, much + (this.mood.rain ? 0.14 : 0))); m.setLayoutProperty('dusk', 'visibility', this.solid && (much > 0 || this.mood.rain) ? 'visible' : 'none');
     m.setPaintProperty('veil', 'background-opacity', this.solid ? 0.36 : 0.6);
    for (const id of ['road-names', 'water-names', 'spots', 'districts', 'cities']) for (const [k, v] of [['text-color', id === 'spots' ? '#c9d4ff' : '#eef1ff'], ['text-halo-color', night ? 'rgba(20,24,56,.9)' : 'rgba(38,42,44,.8)']] as const) {
      const key = `night ${id} ${k}`, now = m.getPaintProperty(id, k); if (dark) { if (!this.lit.has(key)) { this.lit.add(key); this.first.set(key, now); } m.setPaintProperty(id, k, v); } else if (this.lit.delete(key)) m.setPaintProperty(id, k, this.first.get(key) as any);
    }
  }
  /** Half the width of each road in metres. Roads side by side share the room between them, so they never overlap. */
  private room_ = new Map<string, number>();
  private half(p: Piece) { return Math.min(0.9 + p.lanes * 1.6, this.room_.get(p.key) ?? 99); }
  private measure(base: Piece[]) {
    const grid = new Map<string, [Pt, Pt, Piece][]>(), S = 30, level = (p: Piece) => (p.bridge ? Math.max(1, p.layer) : 0), use = base.filter((p) => p.mask && !p.tunnel);
    for (const p of use) for (let i = 1; i < p.line.length; i++) { const [a, b] = [p.line[i - 1], p.line[i]], n = Math.ceil(lineLength([a, b]) / 25) || 1, on = new Set<string>(); for (let k = 0; k <= n; k++) on.add(`${Math.floor((a[0] + ((b[0] - a[0]) * k) / n) / S)},${Math.floor((a[1] + ((b[1] - a[1]) * k) / n) / S)}`); for (const k of on) (grid.get(k) ?? grid.set(k, []).get(k)!).push([a, b, p]); }
    for (const p of use) {
      const total = lineLength(p.line); let least = 99;
      for (const t of [0.2, 0.5, 0.8]) {
        const q = cutLine(p.line, total * t)[2], o = cutLine(p.line, Math.min(total, total * t + 2))[2], n = Math.hypot(o[0] - q[0], o[1] - q[1]) || 1, d: Pt = [(o[0] - q[0]) / n, (o[1] - q[1]) / n], i = Math.floor(q[0] / S), j = Math.floor(q[1] / S);
        for (let x = i - 1; x <= i + 1; x++) for (let y = j - 1; y <= j + 1; y++) for (const [a, b, other] of grid.get(`${x},${y}`) ?? []) { if (other === p || level(other) !== level(p)) continue; const u = b[0] - a[0], v = b[1] - a[1], l = Math.hypot(u, v) || 1; if (Math.abs(u * d[0] + v * d[1]) / l < 0.94) continue; const away = project([a, b], q).away; if (away > 3 && away < 24) least = Math.min(least, away / 2 - 0.15); }
      }
      if (least < 99) this.room_.set(p.key, Math.max(1.8, least));
    }
    // One road keeps nearly the same width from section to section, so it never bulges.
    const meet = new Map<number, Piece[]>(); for (const p of use) for (const n of [p.a, p.b]) (meet.get(n) ?? meet.set(n, []).get(n)!).push(p);
    for (let round = 0; round < 12; round++) for (const l of meet.values()) for (const p of l) for (const q of l) if (p !== q && p.cls === q.cls && p.bridge === q.bridge && this.half(p) > this.half(q) + 0.5) this.room_.set(p.key, this.half(q) + 0.5);
  }
  /** Streets at their real width in metres when zoomed in, so they meet bridges and new roads properly. */
  private paveKey = ''; private version = 0;
  private pave(mid: Pt, reach: number) {
    const on = this.map.getZoom() >= 15.4 && this.known, key = on ? `${this.version},${Math.round(mid[0] / 150)},${Math.round(mid[1] / 150)},${Math.round(reach / 200)}` : ''; if (key === this.paveKey) return; this.paveKey = key; if (!on) return this.put('near', []);
    const out: Feature[] = [], r = reach + 250;
    for (const { p, box } of this.boxes) {
      if (!p.mask || p.bridge || p.tunnel || p.uturn || p.closed || box[2] < mid[0] - r || box[0] > mid[0] + r || box[3] < mid[1] - r || box[1] > mid[1] + r) continue;
      const h = this.half(p), rank = Math.floor(classInfo(p.cls).rank + 0.5), n = Math.max(1, Math.round(p.lanes)); out.push(this.line(p, { w: h * 2, rank }));
      if (rank >= 3 && lineLength(p.line) > 25) for (let j = 1; j < n; j++) out.push(this.line(p, { off: -h + (2 * h * j) / n, mid: !p.dir && j * 2 === n }));
    }
    this.put('near', out);
  }
  private lit = new Set<string>();
  private lifted = new Map<string, Lift>(); private spans: Span[] = []; private tall = new Map<number, number>(); private known: Promise<void> | null = null; private paved = new Map<string, [number, number, number, number, number][]>();
  /** Works out bridge heights and reads mapped building heights, once, when 3D is first used. */
  private survey() {
    return (this.known ??= (async () => {
      const base = buildNetwork(this.data).pieces; this.lifted = lifts(base); this.measure(base); this.under = dives(base, (p) => this.half(p)); this.sunk = new Map(this.under.flatMap((d) => d.pieces.map((k) => [k, d] as const)));
      for (const p of base) { if (p.bridge || p.tunnel || !p.mask) continue; const w = 1.4 + p.lanes * 1.5; for (let i = 1; i < p.line.length; i++) { const [a, b] = [p.line[i - 1], p.line[i]], n = Math.ceil(lineLength([a, b]) / 25) || 1, on = new Set<string>(); for (let k = 0; k <= n; k++) on.add(`${Math.floor((a[0] + ((b[0] - a[0]) * k) / n) / 30)},${Math.floor((a[1] + ((b[1] - a[1]) * k) / n) / 30)}`); for (const k of on) (this.paved.get(k) ?? this.paved.set(k, []).get(k)!).push([a[0], a[1], b[0], b[1], w]); } }
      this.spans = [...this.lifted.values()].map((lift) => { const { piece: p } = lift, walk = !p.mask && /foot|step|path|cycle|pedes/.test(p.cls); return { lift, walk, half: walk ? 1.7 : this.half(p), gaps: [], colour: '', clear: (q: Pt) => !this.onRoad(q, 1) }; });
      try {
        const rows: [number, number, number][] = await (await fetch('./data/heights.json')).json(), at = new Map(rows.map(([x, y, h]) => [`${x},${y}`, h])); this.mapped = at;
        this.data.buildings.forEach((ring, id) => this.height(id, ring));
      } catch (e) { console.warn('Building heights could not be loaded', e); }
      try { this.rail = tracks((await (await fetch('./data/rails.json')).json()).lines, this.net.proj.to); } catch (e) { console.warn('Train lines could not be loaded', e); }
      try { const { stops } = (await (await fetch('./data/stops.json')).json()) as { stops: [number, number, number][] }, [s, w, n, e] = this.data.bbox; this.stops = stops.filter(([x, y]) => x > w * 1e5 && x < e * 1e5 && y > s * 1e5 && y < n * 1e5).map(([x, y, kind]) => ({ at: this.net.proj.to([x / 1e5, y / 1e5]), kind })); this.town3 = null; } catch (e) { console.warn('Bus stops could not be loaded', e); }
    })());
  }
  private mapped: Map<string, number> | null = null;
  /** Real roads below the street, the same by road section, and bus stops and stations from OpenStreetMap. */
  private under: Dive[] = []; private sunk = new Map<string, Dive>(); private dug = new Map<number, Dive>(); private stops: { at: Pt; kind: number }[] = [];
  private diveOf(p: Piece) { return p.way < 0 ? this.dug.get(-p.way) : this.sunk.get(p.key); }
  /** Where a new tunnel goes down and comes up: under before the first street it passes. */
  private digOf(e: Add, line: Pt[]): Dive {
    const total = lineLength(line), near: { s: number; half: number }[] = [], box = [Math.min(...line.map((p) => p[0])), Math.min(...line.map((p) => p[1])), Math.max(...line.map((p) => p[0])), Math.max(...line.map((p) => p[1]))], along = (end: 0 | 1) => { const u = this.beside(e, line, end), a = end ? line[line.length - 2] : line[0], b = end ? line[line.length - 1] : line[1], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return !!u && Math.abs((u[0] * (b[0] - a[0]) + u[1] * (b[1] - a[1])) / n) > 0.8; };
    for (const { p, box: b } of this.boxes) {
      if (!p.mask || p.bridge || p.tunnel || p.uturn || p.far || p.isNew || b[2] < box[0] || b[0] > box[2] || b[3] < box[1] || b[1] > box[3]) continue;
      let run = 0; for (let i = 1; i < line.length; i++) { const u = line[i - 1], v = line[i], long = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; for (let j = 1; j < p.line.length; j++) { const c = p.line[j - 1], d = p.line[j], x = crossing(u, v, c, d); if (!x) continue; const skew = Math.abs((v[0] - u[0]) * (d[1] - c[1]) - (v[1] - u[1]) * (d[0] - c[0])) / long / (Math.hypot(d[0] - c[0], d[1] - c[1]) || 1); if (skew > 0.4) near.push({ s: run + Math.hypot(x[0] - u[0], x[1] - u[1]), half: this.half(p) / skew }); } run += long; }
    }
    const cut = dig(line, [along(0) ? 0 : this.edge(e, line, 0), along(1) ? 0 : this.edge(e, line, 1)], near); return { key: `n${e.id}`, line, total, half: this.deckHalf(e), lanes: e.lanes, oneway: !!e.oneway, ...cut, pieces: [`n${e.id}`], isNew: true };
  }
  /** Openings in the ground near the middle of the view, coloured by traffic. */
  private holes(mid: Pt, reach: number) {
    if (!this.kit) return; const sc = this.scene, busy = new Map<Dive, number>(); if (sc) { const L = sc.links.length, bin = Math.min(sc.bins - 1, Math.floor(this.time / 300)); for (let i = 0; i < L; i++) { const d = this.diveOf(this.sceneNet!.pieces[sc.links[i].piece]); if (d) busy.set(d, Math.max(busy.get(d) ?? 0, sc.level[bin * L + i])); } }
    const list: Pit[] = [...this.under, ...this.dug.values()].filter((d) => d.isNew || d.line.some((p) => Math.abs(p[0] - mid[0]) < reach && Math.abs(p[1] - mid[1]) < reach)).map((dive) => { const p = dive.isNew ? null : this.base.get(dive.key), e = this.adds.find((q) => `n${q.e.id}` === dive.key)?.e; return { dive, colour: this.tone(e ? this.rank(e) : classInfo(p?.cls ?? '').rank), level: busy.get(dive) ?? 0 }; });
    this.kit.layer.pits(list, JSON.stringify(list.map((p) => [p.dive.key, p.colour, p.level, p.dive.mouths, p.dive.start, p.dive.line[0], p.dive.half])));
  }
  /** Traffic lights where the map has them, stops where OpenStreetMap has them, and barriers where someone closed a road. */
  private furniture(mid: Pt, reach: number): Prop[] {
    const out: Prop[] = [], close = (p: Pt, r = reach) => Math.abs(p[0] - mid[0]) < r && Math.abs(p[1] - mid[1]) < r, meet = new Map<number, Piece[]>(), net = this.net;
    for (const p of net.pieces) if (p.mask && !p.uturn && !p.far && !p.closed) for (const n of [p.a, p.b]) if (net.signal.has(n) && close(net.xy[n])) (meet.get(n) ?? meet.set(n, []).get(n)!).push(p);
    const poles: Pt[] = [], far = (q: Pt, list: Pt[], r: number) => list.every((k) => Math.hypot(k[0] - q[0], k[1] - q[1]) > r);
    /** A light on the right of the road, facing the drivers who come along `u`. */
    const light = (p: Piece, at: Pt, u: Pt, back: number) => { const side = p.dir ? this.half(p) : this.half(p), q: Pt = [at[0] - u[0] * back + u[1] * (side + 0.8), at[1] - u[1] * back - u[0] * (side + 0.8)]; if (this.lifted.has(p.key) || this.sunk.has(p.key) || this.onRoad(q, -0.2) || !far(q, poles, 7)) return; poles.push(q); out.push({ model: 's_traffic_light', x: q[0], y: q[1], turn: Math.atan2(-u[1], -u[0]) }); };
    for (const [n, l] of meet) for (const p of l) for (const end of [0, 1] as const) {
      if ((end ? p.b : p.a) !== n || (p.dir && (p.dir > 0) !== !!end)) continue; const line = end ? p.line : [...p.line].reverse(), long = lineLength(line); if (long < 8) continue; const at = line[line.length - 1], from = cutLine(line, long - 6)[2], u: Pt = [(at[0] - from[0]) / 6, (at[1] - from[1]) / 6], wide = Math.max(0, ...l.filter((q) => q !== p).map((q) => { const v = q.a === n ? q.line[1] : q.line[q.line.length - 2], k = Math.hypot(v[0] - at[0], v[1] - at[1]) || 1; return this.half(q) * Math.abs(((v[0] - at[0]) * u[1] - (v[1] - at[1]) * u[0]) / k); })); light(p, at, u, Math.min(long * 0.6, wide + 2));
    }
    for (const p of net.pieces) if (p.mask && p.signals.length && !p.closed && close(p.line[0], reach + 300)) for (const s of p.signals) { const at = cutLine(p.line, s)[2], a = cutLine(p.line, Math.max(0, s - 4))[2], n = Math.hypot(at[0] - a[0], at[1] - a[1]) || 1, u: Pt = [(at[0] - a[0]) / n, (at[1] - a[1]) / n]; if (!close(at)) continue; if (p.dir >= 0) light(p, at, u, 1); if (p.dir <= 0) light(p, at, [-u[0], -u[1]], 1); }
    // A shelter stands beside the nearest street, facing it.
    for (const { at, kind } of this.stops) if ((kind === 1 || kind === 2) && close(at)) { const r = this.hit(at, (p) => p.mask > 0 && !p.bridge && !p.tunnel && !p.uturn && !p.isNew); if (!r || Math.hypot(r.at[0] - at[0], r.at[1] - at[1]) > 35) continue; const d = Math.hypot(at[0] - r.at[0], at[1] - r.at[1]) || 1, u: Pt = [(at[0] - r.at[0]) / d, (at[1] - r.at[1]) / d], k = Math.max(d, this.half(r.piece) + 1.8), q: Pt = [r.at[0] + u[0] * k, r.at[1] + u[1] * k]; if (d < 0.5 || this.onRoad(q, 0.6)) continue; out.push({ model: kind === 1 ? 's_bus_stop' : 's_jeepney_stop', x: q[0], y: q[1], turn: Math.atan2(-u[1], -u[0]) }); }
    // A closed road gets concrete barriers across both ends, with cones in front.
    for (const p of net.pieces) if (p.closed && !p.bridge && !p.tunnel && !p.far && close(p.line[0], reach + 300)) { const long = lineLength(p.line), half = this.half(p); if (long < 12) continue; for (const s of [Math.min(8, long / 3), long - Math.min(8, long / 3)]) { const at = cutLine(p.line, s)[2], b = cutLine(p.line, Math.min(long, s + 2))[2], a = cutLine(p.line, Math.max(0, s - 2))[2], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u: Pt = [(b[0] - a[0]) / n, (b[1] - a[1]) / n], turn = Math.atan2(u[1], u[0]), c = Math.max(1, Math.round((half * 2) / 3)), way = s < long / 2 ? -1 : 1; for (let i = 0; i < c; i++) { const k = -half + ((i + 0.5) * half * 2) / c; out.push({ model: i % 2 ? 's_orange_barrier' : 's_concrete_barrier', x: at[0] - u[1] * k, y: at[1] + u[0] * k, turn, size: [1, i % 2 ? 1.8 : 1, 1.2] }, { model: 's_cone', x: at[0] - u[1] * k + u[0] * 3 * way, y: at[1] + u[0] * k + u[1] * 3 * way, turn, size: [1.5, 1.5, 1.5] }); } } }
    // A big blue sign where a new road begins.
    for (const { e, line } of this.adds) { if (e.kind === 'path' || lineLength(line) < 40) continue; const a = cutLine(line, Math.min(26, lineLength(line) * 0.2)), b = a[1][1] ?? a[1][0], at = a[2], n = Math.hypot(b[0] - at[0], b[1] - at[1]) || 1, u: Pt = [(b[0] - at[0]) / n, (b[1] - at[1]) / n], half = this.deckHalf(e) + 1.6, q: Pt = [at[0] + u[1] * half, at[1] - u[0] * half]; if (!this.onRoad(q, 0)) out.push({ model: 's_road_sign', x: q[0], y: q[1], turn: Math.atan2(-u[1], -u[0]) }); }
    return out;
  }
  /** Raised train stations at their real places, instead of the plain block. */
  /** Pavements near the middle of the view, for people to walk on. How many walk there is only for looks: more on busy streets, fewer late at night. */
  private walks: { p: Piece; long: number; side: number; n: number }[] = [];
  private pavements(mid: Pt) {
    this.walks = []; if (!this.solid || this.mood.quality === 'low' || this.mood.hide.includes('people') || this.map.getZoom() < 16.6) return; let all = 0; const near = this.boxes.filter(({ p, box }) => p.walk && p.mask && !p.bridge && !p.tunnel && !p.uturn && !p.closed && !p.far && !this.sunk.has(p.key) && box[0] < mid[0] + 260 && box[2] > mid[0] - 260 && box[1] < mid[1] + 260 && box[3] > mid[1] - 260);
    for (const { p } of near) { const long = lineLength(p.line), r = classInfo(p.cls).rank, share = (r >= 5.5 ? 0.6 : r >= 3 ? 2 : 1) * (this.mood.hour === 'night' ? 0.35 : 1); if (long < 15) continue; for (const side of p.dir ? [1] : [-1, 1]) { const luck = Math.abs(Math.sin(p.line[0][0] * 7.3 + side)) , n = Math.min(12, Math.floor((long / 34) * share + luck)); if (n && all < 650) { this.walks.push({ p, long, side, n }); all += n; } } }
  }
  private strollers(w: number) {
    const t = performance.now() / 1000, out: { x: number; y: number; turn: number; tint: number }[] = []; if (this.walks.length && this.map.getZoom() >= 16.6 && w) this.walks.forEach(({ p, long, side, n }, k) => { const off = this.half(p) + 1.3; for (let i = 0; i < n; i++) { const seed = Math.abs(Math.sin(k * 12.9898 + i * 78.233) * 43758.5453) % 1, way = seed > 0.5 ? 1 : -1, s = (((seed * long * 7 + way * t * (0.9 + seed * 0.6)) % long) + long) % long, a = cutLine(p.line, Math.max(0, s - 1))[2], b = cutLine(p.line, Math.min(long, s + 1))[2], turn = Math.atan2(b[1] - a[1], b[0] - a[0]), q: Pt = [(a[0] + b[0]) / 2 + Math.sin(turn) * (off + seed * 0.9) * side, (a[1] + b[1]) / 2 - Math.cos(turn) * (off + seed * 0.9) * side]; if (s < 9 || s > long - 9) continue; out.push({ x: q[0], y: q[1], turn: turn + (way < 0 ? Math.PI : 0), tint: Math.floor(seed * 97) }); } });
    this.kit?.layer.folk(out);
  }
  private rail: Track[] = []; /** Where trains are now, for tests. */ get running() { const c = this.map.getCenter(); return coaches(this.rail, performance.now() / 1000, this.net.proj.to([c.lng, c.lat]), 4000).map((t) => this.net.proj.from([t.x, t.y])); } private platforms: Prop[] = []; private trains = new Map<string, Pt>();
  /** Train stations named on the background map. */
  private rails() { const was = this.trains.size; for (const f of this.map.querySourceFeatures('map', { sourceLayer: 'spots', filter: ['==', ['get', 'kind'], 'station'] })) if (f.geometry.type === 'Point') { const p = f.geometry.coordinates as Pt; this.trains.set(p.map((v) => v.toFixed(4)).join(), this.net.proj.to(p)); } if (this.trains.size !== was) this.town3 = null; }
  private station(ring: Pt[]): Prop | null {
    const cx = ring.reduce((t, p) => t + p[0], 0) / ring.length, cy = ring.reduce((t, p) => t + p[1], 0) / ring.length; if (![...this.trains.values()].some((q) => Math.hypot(q[0] - cx, q[1] - cy) < 130)) return null;
    let best = { long: 0, turn: 0 }; ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], long = Math.hypot(b[0] - a[0], b[1] - a[1]); if (long > best.long) best = { long, turn: Math.atan2(b[1] - a[1], b[0] - a[0]) }; }); const c = Math.cos(best.turn), s = Math.sin(best.turn), u = ring.map((p) => p[0] * c + p[1] * s), v = ring.map((p) => p[1] * c - p[0] * s), long = Math.max(...u) - Math.min(...u), wide = Math.max(...v) - Math.min(...v); if (long < 40 || long > 190 || wide < 10 || wide > 66 || long < wide * 1.8) return null;
    // A raised station has the road running lengthwise below it. A mall or a walkway only crosses the road.
    const below = [0.15, 0.3, 0.5, 0.7, 0.85].filter((t) => { const a = Math.min(...u) + long * t, b = (Math.max(...v) + Math.min(...v)) / 2; return this.onRoad([a * c - b * s, a * s + b * c], Math.min(12, wide / 2)); }).length; if (below < 4) return null;
    const mu = (Math.max(...u) + Math.min(...u)) / 2, mv = (Math.max(...v) + Math.min(...v)) / 2, short = long < 80; let x = mu * c - mv * s, y = mu * s + mv * c, high = 8.9;
    // It is moved onto the real tracks, and lifted to their height.
    const near: { p: Pt; z: number }[] = []; for (const t of this.rail) { let b = { d: 25, p: [0, 0] as Pt, z: 0 }; t.at.forEach((q, i) => { const d = Math.hypot(q[0] - x, q[1] - y); if (d < b.d) b = { d, p: q, z: t.z[i] }; }); if (b.d < 25) near.push(b); } if (near.length) { const k = near.map((n) => (n.p[1] - y) * c - (n.p[0] - x) * s).reduce((a, b) => a + b, 0) / near.length; x -= k * s; y += k * c; high = Math.max(...near.map((n) => n.z)); } if (high < 6) return null;
    return { model: short ? 'b_station_short' : 'b_station', x, y, turn: best.turn, size: [long / (short ? 60 : 104), Math.max(0.75, Math.min(1.35, wide / 26)), high / 8.9] };
  }
  /** Finds the mapped height of a building by its middle. */
  private height(id: number, ring: Pt[]) {
    if (!this.mapped) return; const xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]), x = Math.round((Math.min(...xs) + Math.max(...xs)) * 5e4), y = Math.round((Math.min(...ys) + Math.max(...ys)) * 5e4);
    for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const h = this.mapped.get(`${x + i},${y + j}`); if (h) { this.tall.set(id, h); return; } }
  }
  /** Whether a spot is on a street at ground level, or within `room` metres of one. */
  private onRoad(p: Pt, room: number) {
    const i = Math.floor(p[0] / 30), j = Math.floor(p[1] / 30);
    for (let x = i - 1; x <= i + 1; x++) for (let y = j - 1; y <= j + 1; y++) for (const [a, b, c, d, w] of this.paved.get(`${x},${y}`) ?? []) { const u = c - a, v = d - b, t = Math.max(0, Math.min(1, ((p[0] - a) * u + (p[1] - b) * v) / (u * u + v * v || 1))); if (Math.hypot(a + u * t - p[0], b + v * t - p[1]) < w + room) return true; }
    return false;
  }
  /** In 3D, flat drawings of the bridges give way to the raised ones. Bridges outside this map's data stay flat. */
  private apart(on: boolean) {
    this.map.setLayoutProperty('oneway', 'visibility', on ? 'none' : 'visible'); const m = this.map, [s, w, n, e] = this.data.bbox, area: any = { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] }, far: any = ['any', ['<', ['zoom'], 15], ['!', ['within', area]], ...(this.data.detail === 'major' ? [['<', ['get', 'rank'], 3]] : [])];
    for (const id of ['bridge-case', 'bridge']) { if (!this.first.has(`filter ${id}`)) this.first.set(`filter ${id}`, m.getFilter(id)); const own = this.first.get(`filter ${id}`) as any; m.setFilter(id, on ? ['all', own, far] : own); }
    for (const [id, i] of [['t1', 1], ['t2', 2], ['t3', 3], ['t3-edge', 3]] as const) m.setFilter(id, ['all', ['!', ['get', 'under']], ['==', ['get', 'level'], i], ...(on ? [['any', ['<', ['zoom'], 15], ['!', ['get', 'up']]]] : [])] as any);
  }
  private tone(rank: number) { return this.air ? (rank >= 4.6 ? '#7c7f83' : '#8b8d8e') : this.look.roads === 'plain' ? (rank >= 6.6 ? '#8797ad' : rank >= 5.6 ? '#a7b4c5' : rank >= 4.6 ? '#c6d0da' : '#e6eaee') : DECK_FILL[Math.max(3, Math.min(7, Math.floor(rank + 0.5)))] ?? '#f9b29c'; }
  private town3: Map<string, { list: Block[]; at: Pt }> | null = null; private goneKey = '';
  /** Whether a main road at street level runs right through a building's outline. Then it stands above the road, like a train station or a footbridge hall. */
  private spans_(ring: Pt[]) {
    if (!this.busyRoads) { this.busyRoads = new Map(); for (const p of this.net.pieces) if (p.mask && !p.tunnel && !p.bridge && !p.isNew && !p.uturn && classInfo(p.cls).rank >= 4) for (let i = 1; i < p.line.length; i++) { const [a, b] = [p.line[i - 1], p.line[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8)); for (let k = 0; k < n; k++) { const q: Pt = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], c = `${Math.floor(q[0] / 60)},${Math.floor(q[1] / 60)}`; (this.busyRoads.get(c) ?? this.busyRoads.set(c, []).get(c)!).push(q); } } }
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]); let hits = 0; for (let i = Math.floor(Math.min(...xs) / 60); i <= Math.max(...xs) / 60; i++) for (let j = Math.floor(Math.min(...ys) / 60); j <= Math.max(...ys) / 60; j++) for (const q of this.busyRoads.get(`${i},${j}`) ?? []) if (within(ring, q) && ++hits >= 3) return true; return false;
  }
  private busyRoads: Map<string, Pt[]> | null = null;
  /** Big buildings, grouped into squares of the map so only the near ones are built. */
  private group() {
    const key = `${this.gone.join()}:${+(this.top && this.aerial)}`; if (this.town3 && key === this.goneKey) return this.town3; this.goneKey = key; this.town3 = new Map(); this.platforms = []; const out = new Set(this.gone);
    for (const h of this.town ?? []) { const high = this.tall.get(h.id); if ((h.small && !(high && high > 11)) || out.has(h.id)) continue; const up = (high ?? 8) < 30 && this.spans_(this.rings[h.id]), hall = up ? this.station(this.rings[h.id]) : null; if (hall) { this.platforms.push(hall); continue; } const i = Math.floor(h.x / 500), j = Math.floor(h.y / 500), k = `${i},${j}`, g = this.town3.get(k) ?? this.town3.set(k, { list: [], at: [i * 500, j * 500] }).get(k)!; const n = Math.sin(h.id * 12.9898) * 43758.5453; g.list.push({ id: h.id, ring: this.rings[h.id], high: high ?? 8, seed: n - Math.floor(n), ...(up ? { over: 6.5 } : {}) }); }
    // The name of a square changes when one of its buildings is cleared, so that square is built again.
    this.town3 = new Map([...this.town3].map(([k, g]) => [`${k}:${g.list.length}:${+(this.top && this.aerial)}`, g])); return this.town3;
  }
  /** Parks arrive a moment after the map moves, so trees are placed again once everything has loaded. */
  private fresh = true;
  /** The Metro Manila map carries no buildings of its own, so in 3D they are read from the background map around the place being looked at. */
  private read = new Set<string>(); private taken = new Map<string, number>(); private lost: Pt[][] = [];
  private async gather(mid: Pt, reach: number) {
    const { proj } = this.net, jobs = tilesNear(this.file, [proj.from([mid[0] - reach, mid[1] - reach]), proj.from([mid[0] + reach, mid[1] + reach])], 0)?.filter((j) => !this.read.has(j.key)); if (!jobs?.length) return;
    jobs.forEach((j) => this.read.add(j.key)); let more = false;
    for (const j of jobs) try {
      const shapes = (await j.shapes).map((r) => r.map(proj.to)); if (!shapes.length) continue; const first = this.rings.length; shapes.forEach((r, i) => { this.rings.push(r); this.taken.set(`${r[0]}`, first + i); this.height(first + i, r.map(proj.from)); });
      (this.town ??= []).push(...tidy(shapes).map((h) => ({ ...h, id: h.id + first }))); more = true;
    } catch (e) { this.read.delete(j.key); console.warn(e); }
    if (more) { this.town3 = null; this.vanish(); this.near(); }
  }
  /** On that map, cleared buildings are found by their outline. */
  private vanish() { this.gone = this.lost.flatMap((r) => { const k = this.taken.get(`${r[0]}`); return k === undefined ? [] : [k]; }); }
  private near = () => {
    if (!this.net) return; const at = this.map.getCenter(), here = this.net.proj.to([at.lng, at.lat]); if (this.map.getZoom() >= 15.4) void this.survey().then(() => this.pave(here, (this.map.getContainer().clientWidth / this.metre) * 0.8)); else this.pave(here, 0);
    if (!this.kit) return; const m = this.map, { layer } = this.kit, c = m.getCenter(), mid = this.net.proj.to([c.lng, c.lat]), w = m.getContainer().clientWidth, low = this.mood.quality === 'low', high = this.mood.quality === 'high', view = (w / this.metre) * 0.75, shown = this.solid && m.getZoom() >= 14.6;
    if (shown && !this.data.buildings.length && this.look.buildings === 'simple' && m.getZoom() >= 14.8) void this.gather(mid, low ? 800 : 1300);
    layer.locate(this.net.proj.from, mid, view * (high ? 1.25 : 1)); const on = shown && this.look.buildings === 'simple' && !!this.town, reach = Math.min(low ? 1300 : 2600, (w / this.metre) * 1.15), close = (x: number, y: number, r = reach) => Math.abs(x - mid[0]) < r && Math.abs(y - mid[1]) < r;
    if (on) this.rails(); if (!on) { layer.homes([]); layer.blocks(new Map()); } else {
      const out = new Set(this.gone); layer.homes(m.getZoom() < 15 ? [] : this.town!.filter((h) => h.small && close(h.x, h.y) && !out.has(h.id) && !((this.tall.get(h.id) ?? 0) > 11)).sort((a, b) => Math.hypot(a.x - mid[0], a.y - mid[1]) - Math.hypot(b.x - mid[0], b.y - mid[1])).slice(0, low ? 9000 : high ? 60000 : 32000).map((h) => ({ ...h, high: this.tall.get(h.id) })));
      layer.blocks(new Map([...this.group()].filter(([, g]) => close(g.at[0] + 250, g.at[1] + 250, Math.max(reach, low ? 1500 : 3200) + 250))));
    }
    if (!shown || m.getZoom() < 15) { layer.bridges([], mid, 0, ''); layer.trees([]); layer.lamps([]); layer.props('street', []); layer.pits([], ''); layer.rails([], mid, 0, () => false); layer.trains([]); this.walks = []; layer.folk([]); return; }
    for (const s of this.spans) s.colour = s.walk ? '#e2dfd8' : this.tone(classInfo(s.lift.piece.cls).rank); const joins = this.joins(); for (const s of this.spans) s.gaps = joins.filter((g) => g.key === s.lift.piece.key);
    layer.bridges(this.spans, mid, Math.max(900, reach), `${this.look.roads}${+this.air}:${joins.map((g) => `${g.key}${g.p.map(Math.round)}`).join(';')}`); this.jams();
    layer.trees(low || this.mood.hide.includes('trees') ? [] : this.plants(mid, Math.min(high ? 1500 : 900, reach))); layer.lamps((low && this.mood.hour === 'day') || this.mood.hide.includes('lights') ? [] : this.lights(mid, Math.min(high ? 1100 : 750, reach)));
    layer.rails(this.rail, mid, Math.min(low ? 900 : 1500, reach), (p) => !this.onRoad(p, 0)); this.pavements(mid); this.holes(mid, 1500); layer.props('street', [...(on ? this.platforms.filter((p) => close(p.x, p.y)) : []), ...(low ? this.furniture(mid, 350) : this.furniture(mid, Math.min(high ? 1100 : 700, reach)))]);
  };
  /** Where new raised roads join existing ones, on both sides of a divided road. */
  private joins() {
    const out: { key: string; p: Pt; r: number }[] = [];
    for (const { e, line } of this.adds) for (const [d, p] of [[e.pts[0], line[0]], [e.pts[e.pts.length - 1], line[line.length - 1]]] as [DrawPt, Pt][]) if (d.on && this.lifted.has(d.on)) { const q = this.base.get(d.on)!, r = this.half(q) + this.deckHalf(e) * 1.75; out.push({ key: d.on, p, r: Math.hypot(this.half(q), this.deckHalf(e) * 1.75) + 1 }); for (const s of this.spans) { const o = s.lift.piece; if (o.key !== d.on && o.name === q.name && o.layer === q.layer && project(o.line, p).away < 40 && o.dir) out.push({ key: o.key, p: project(o.line, p).at, r }); } }
    return out;
  }
  private deckHalf(e: Add) { return e.kind === 'path' ? 2 : 0.9 + e.lanes * 1.6; }
  /** Direction of the road that a new one joins, or null at a loose end. */
  private beside(e: Add, line: Pt[], end: 0 | 1): Pt | null {
    const d = end ? e.pts[e.pts.length - 1] : e.pts[0]; if (!d.on) return null; const t = this.base.get(d.on)?.line ?? this.adds.find((k) => d.on!.startsWith(`n${k.e.id}`) && k.e.id !== e.id)?.line; if (!t) return null;
    const s = project(t, end ? line[line.length - 1] : line[0]).along, a = cutLine(t, Math.max(0, s - 4))[2], b = cutLine(t, Math.min(lineLength(t), s + 4))[2], n = Math.hypot(b[0] - a[0], b[1] - a[1]); return n ? [(b[0] - a[0]) / n, (b[1] - a[1]) / n] : null;
  }
  /** How far along a new road the edge of the road it joins lies. */
  private edge(e: Add, line: Pt[], end: 0 | 1): number {
    const d = end ? e.pts[e.pts.length - 1] : e.pts[0]; if (!d.on) return 0; const q = this.base.get(d.on), other = q ? null : this.adds.find((k) => d.on!.startsWith(`n${k.e.id}`) && k.e.id !== e.id), target = q?.line ?? other?.line; if (!target) return 0;
    const half = (q ? this.half(q) : this.deckHalf(other!.e)) * 0.72, l = end ? [...line].reverse() : line, most = Math.min(45, lineLength(l) * 0.3); for (let s = 1; s < most; s += 1) if (project(target, cutLine(l, s)[2]).away >= half) return s; return most;
  }
  /** Trees inside the parks and woods the map shows. Where each one stands is only for looks. */
  private plants(mid: Pt, reach: number): Plant[] {
    const { proj } = this.net, seen = new Map<string, Plant>(), luck = (i: number, j: number, k: number) => { const n = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return n - Math.floor(n); };
    for (const f of this.map.querySourceFeatures('map', { sourceLayer: 'land' })) {
      const share = ({ park: 0.5, wood: 0.95, green: 0.16 } as Record<string, number>)[f.properties.kind]; if (!share || !/Polygon/.test(f.geometry.type)) continue;
      for (const poly of (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : (f.geometry as any).coordinates) as Pt[][][]) {
        const rings = poly.map((r) => r.map(proj.to)), xs = rings[0].map((p) => p[0]), ys = rings[0].map((p) => p[1]), S = 13, lo = (v: number[], c: number) => Math.floor(Math.max(Math.min(...v), c - reach) / S), hi = (v: number[], c: number) => Math.ceil(Math.min(Math.max(...v), c + reach) / S);
        for (let i = lo(xs, mid[0]); i < hi(xs, mid[0]); i++) for (let j = lo(ys, mid[1]); j < hi(ys, mid[1]); j++) {
          const k = `${i},${j}`; if (seen.has(k) || luck(i, j, 1) > share) continue; const p: Pt = [(i + 0.15 + luck(i, j, 2) * 0.7) * S, (j + 0.15 + luck(i, j, 3) * 0.7) * S]; let inside = false;
          for (const r of rings) for (let a = 0, b = r.length - 1; a < r.length; b = a++) if ((r[a][1] > p[1]) !== (r[b][1] > p[1]) && p[0] < ((r[b][0] - r[a][0]) * (p[1] - r[a][1])) / (r[b][1] - r[a][1]) + r[a][0]) inside = !inside;
          if (inside && !this.onRoad(p, 2.5)) seen.set(k, { x: p[0], y: p[1], size: 6 + luck(i, j, 4) * 6, palm: luck(i, j, 5) > 0.88, seed: luck(i, j, 6) });
        }
      }
    }
    const d = (t: Plant) => Math.hypot(t.x - mid[0], t.y - mid[1]); return [...seen.values()].sort((a, b) => d(a) - d(b)).slice(0, 6500);
  }
  /** Street lights along the bigger roads near `mid`. */
  private lights(mid: Pt, reach: number): Lamp[] {
    const out: Lamp[] = [], close = (p: Pt) => Math.abs(p[0] - mid[0]) < reach && Math.abs(p[1] - mid[1]) < reach;
    for (const p of this.net.pieces) {
      if (!p.mask || p.tunnel || p.uturn || p.closed || p.isNew || classInfo(p.cls).rank < 2.5 || !(close(p.line[0]) || close(p.line[p.line.length - 1]))) continue; const total = lineLength(p.line), l = this.lifted.get(p.key), half = this.half(p) + 1.2;
      for (let s = Math.min(18, total / 2), k = 0; s < total; s += 42, k++) { const a = cutLine(p.line, Math.max(0, s - 2))[2], b = cutLine(p.line, Math.min(total, s + 2))[2], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, side = p.dir ? -1 : k % 2 ? 1 : -1, u: Pt = [(-(b[1] - a[1]) / n) * side, ((b[0] - a[0]) / n) * side], q: Pt = [(a[0] + b[0]) / 2 + u[0] * (l ? half - 1.6 : half), (a[1] + b[1]) / 2 + u[1] * (l ? half - 1.6 : half)]; if (!l && this.onRoad(q, 0)) continue; out.push({ x: q[0], y: q[1], z: liftAt(l, q), turn: Math.atan2(-u[1], -u[0]) }); }
    }
    const d = (t: Lamp) => Math.hypot(t.x - mid[0], t.y - mid[1]), taken = new Set<string>();
    return out.filter((l) => { const i = Math.round(l.x / 16), j = Math.round(l.y / 16); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (taken.has(`${i + a},${j + b}`)) return false; taken.add(`${i},${j}`); return true; }).sort((a, b) => d(a) - d(b));
  }
  /** Colours the existing bridges by traffic. */
  private jams() {
    if (!this.kit || !this.solid) return; const sc = this.scene, out = new Map<string, [number, number]>();
    if (sc) { const L = sc.links.length, bin = Math.min(sc.bins - 1, Math.floor(this.time / 300)); for (let i = 0; i < L; i++) { const p = this.sceneNet!.pieces[sc.links[i].piece], v = sc.level[bin * L + i]; if (p.bridge && !p.isNew && v > (this.lens_ === 'changes' ? 2 : 0)) { const was = out.get(p.key) ?? [0, 0], k = +sc.links[i].back; was[k] = Math.max(was[k], v); out.set(p.key, was); } } }
    this.kit.layer.traffic(out); const c = this.map.getCenter(); if (this.map.getZoom() >= 15) this.holes(this.net.proj.to([c.lng, c.lat]), 1500);
  }
  private houses() {
    this.map.setLight({ anchor: 'viewport', color: '#fff', intensity: this.look.buildings === 'simple' ? 0.28 : 0.4, position: [1.15, 210, 30] });
    if (this.look.buildings === 'simple') this.settle(); this.near();
    const m = this.map, { buildings } = this.look, own = this.data.buildings.length > 0, show = (id: string, on: boolean) => m.getLayer(id) && m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    if (buildings === 'detailed' && this.solid && own && !m.getSource('houses')) {
      // The map has no real building heights, so every building gets the same low height.
      m.addSource('houses', { type: 'geojson', data: { type: 'FeatureCollection', features: this.data.buildings.map((r, id) => ({ type: 'Feature', id, properties: {}, geometry: { type: 'Polygon', coordinates: [[...r, r[0]]] } })) } as any, tolerance: 0.2 });
      m.addLayer({ id: 'houses', type: 'fill-extrusion', source: 'houses', minzoom: 14.8, paint: { 'fill-extrusion-color': '#ddd5cd', 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14.8, 0, 15.5, 7], 'fill-extrusion-vertical-gradient': true } }, 'doomed-3d'); this.sweep();
    }
    show('houses', buildings === 'detailed' && this.solid); show('buildings', buildings === 'detailed' || (buildings === 'simple' && !own)); m.setPaintProperty('buildings', 'fill-outline-color', buildings === 'detailed' ? '#bfb1a5' : '#dcdad4'); m.setPaintProperty('buildings', 'fill-color', buildings === 'detailed' ? '#d9d0c9' : '#e4e2dd');
    show('blocks', buildings === 'simple' && !this.photo); if (this.photo) show('buildings', false);
  }
  /** Cleared buildings disappear from the 3D view too. */
  private sweep() {
    const left: any = ['!', ['in', ['id'], ['literal', this.gone]]]; if (this.map.getLayer('houses')) this.map.setFilter('houses', this.gone.length ? left : null);
    if (this.map.getLayer('blocks')) { this.map.setFilter('blocks', this.gone.length ? left : null); } this.near();
  }
  /** Whether a line crosses a river or canal. */
  wet(line: Pt[]) { return line.some((p, i) => this.overWater(p) || (i > 0 && this.overWater([(p[0] + line[i - 1][0]) / 2, (p[1] + line[i - 1][1]) / 2]))); }
  private overWater = (p: Pt) => this.streams.some((l) => project(l, p).away < 14) || this.water.some(({ ring, box: b }) => {
    if (p[0] < b[0] || p[1] < b[1] || p[0] > b[2] || p[1] > b[3]) return false; let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > p[1]) !== (ring[j][1] > p[1]) && p[0] < ((ring[j][0] - ring[i][0]) * (p[1] - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) inside = !inside; return inside;
  });
  /** Heights of the two roads a new one joins. */
  private ends(e: Add): [number, number] { const on = (d: DrawPt) => { if (!d.on) return 0; const p = this.net.proj.to(d.p), q = /^n\d/.test(d.on) ? this.adds.find((k) => d.on!.startsWith(`n${k.e.id}`) && k.e.id !== e.id && raised(k.e.kind)) : null; return q ? heightOf(q.e.kind, lineLength(q.line), [0, 0])(project(q.line, p).along) : liftAt(this.lifted.get(d.on), p); }; return [on(e.pts[0]), on(e.pts[e.pts.length - 1])]; }
  /** Builds the raised roads in 3D, coloured by traffic when a result is shown. */
  private raise() {
    if (!this.solid || !this.kit) return; const { layer } = this.kit, sc = this.scene, worst = new Map<number, [number, number]>();
    if (sc) { const L = sc.links.length, bin = Math.min(sc.bins - 1, Math.floor(this.time / 300)); for (let i = 0; i < L; i++) { const w = -this.sceneNet!.pieces[sc.links[i].piece].way; if (w > 0 && Number.isInteger(w)) { const was = worst.get(w) ?? [0, 0], k = +sc.links[i].back; was[k] = Math.max(was[k], sc.level[bin * L + i]); worst.set(w, was); } } }
    const list: Deck[] = this.adds.filter((q) => raised(q.e.kind)).map(({ e, line }) => ({ id: e.id, kind: e.kind, line, half: this.deckHalf(e), lanes: e.lanes, ends: this.ends(e), from: [this.edge(e, line, 0), this.edge(e, line, 1)], beside: [this.beside(e, line, 0), this.beside(e, line, 1)], oneway: !!e.oneway, level: worst.get(e.id) ?? [0, 0], wet: this.overWater, clear: (p) => !this.onRoad(p, 0.6), colour: (e.kind === 'path' ? '#f3b1a8' : this.tone(this.rank(e))) }));
    const key = JSON.stringify(list.map((d) => [d.id, d.kind, d.line[0], d.line.length, d.line[d.line.length - 1], d.lanes, d.colour, d.level, d.ends, d.from])); if (key === this.colours) return; this.colours = key; layer.set(list, this.net.proj.from);
  }
  /** Plays the building works for one new road: piers, then the deck from both ends, then the arch. */
  construct(e: Add) {
    cancelAnimationFrame(this.works); const hit = this.adds.find((q) => q.e.id === e.id); if (!hit || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const total = lineLength(hit.line), t0 = performance.now(), long = 1800 + Math.min(2200, total); let drawn = -1;
    this.works3(hit, long);
    const others = this.fixed.filter((f) => f.properties.id !== e.id), step = (now: number) => {
      const k = Math.min(1, (now - t0) / long); if (this.kit && this.solid) this.kit.layer.grow(e.id, k);
      const n = Math.floor(k * 24); if (n !== drawn || k === 1) { drawn = n; const part = cutLine(hit.line, Math.max(1, total * k))[0]; this.put('edits', k === 1 ? this.fixed : [...others, ...this.road(e, part).map((f) => ({ ...f, properties: { ...f.properties, name: 'Building…' } }))]); }
      if (k < 1) this.works = requestAnimationFrame(step);
    }; this.works = requestAnimationFrame(step);
  }
  /** Diggers, scaffolding, a half-built pier and rubble stand around new works, and leave shortly after the road opens. */
  private packing = 0;
  private works3({ e, line }: { e: Add; line: Pt[] }, long: number) {
    if (!this.kit || !this.solid) return; const { layer } = this.kit, total = lineLength(line), half = this.deckHalf(e), out: Prop[] = [], beside = (s: number, k: number) => { const a = cutLine(line, Math.max(0, s - 2))[2], b = cutLine(line, Math.min(total, s + 2))[2], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u: Pt = [(b[0] - a[0]) / n, (b[1] - a[1]) / n]; return { x: (a[0] + b[0]) / 2 - u[1] * k, y: (a[1] + b[1]) / 2 + u[0] * k, turn: Math.atan2(u[1], u[0]) }; };
    const spots = e.kind === 'tunnel' ? [this.dug.get(e.id)?.mouths[0] ?? 0, this.dug.get(e.id)?.mouths[1] ?? total] : [total * 0.25, total * 0.7]; spots.forEach((s, i) => { const d = beside(s, (half + 7) * (i ? 1 : -1)); out.push({ model: 'w_excavator', ...d, turn: d.turn + (i ? -1.9 : 1.9) }); });
    if (raised(e.kind)) { out.push({ model: 'w_scaffolding', ...beside(total * 0.5, half + 2.5) }); if (e.kind !== 'path') out.push({ model: 'w_bridge_pier', ...beside(total * 0.4, -(half + 9)) }); }
    for (const s of [Math.min(10, total / 4), total - Math.min(10, total / 4)]) for (let i = 0; i < 4; i++) out.push({ model: 's_cone', ...beside(s + i * 2.5, (half + 1.2) * (s < total / 2 ? 1 : -1)), size: [1.5, 1.5, 1.5] });
    for (const r of this.razed.filter((r) => r.length && project(line, r[0]).away < half + 40).slice(0, 40)) out.push({ model: 'w_rubble', x: r.reduce((t, p) => t + p[0], 0) / r.length, y: r.reduce((t, p) => t + p[1], 0) / r.length, turn: r[0][0] % 6 });
    layer.props('works', out); clearTimeout(this.packing); this.packing = window.setTimeout(() => layer.props('works', []), long + 5000);
  }
  /** Turns the view to look down into a new tunnel's first opening. */
  peek(e: Add) { const d = this.dug.get(e.id), l = d && openings(d)[0]; if (!l || this.top) return; const n = lineLength(l), a = cutLine(l, n * 0.35)[2], m = l[l.length - 1]; this.map.easeTo({ center: this.net.proj.from(cutLine(l, n * 0.6)[2]), zoom: 18.7, pitch: 56, bearing: (Math.atan2(m[0] - a[0], m[1] - a[1]) * 180) / Math.PI + 14, duration: 1100 }); }
  /** The place to look at after building: for a tunnel its first way down, so people see it dive. */
  best(e: Add): Pt[] { const d = this.dug.get(e.id), l = d && openings(d)[0]; return l ?? this.adds.find((q) => q.e.id === e.id)?.line ?? []; }
  /** Side view of a road being drawn: metres up or down along it, and the roads it passes. */
  profile(pts: DrawPt[], road: Add): { total: number; line: [number, number][]; roof: [number, number] | null; /** Ends with no room for a way down. */ tight: [boolean, boolean]; /** The steepest part, in percent. */ steep: number; cross: { s: number; name: string; z: number }[] } | null {
    if (road.kind === 'road' || pts.length < 2) return null; const l = pts.map((d) => this.net.proj.to(d.p)), line = road.curve === false ? l : smooth(l), total = lineLength(line); if (total < 12) return null; const e = { ...road, pts }, dive = road.kind === 'tunnel' ? this.digOf(e, line) : null, up = dive ? (s: number) => (s < dive.start[0] || s > dive.start[1] ? 0 : -depthOf(dive, s)) : heightOf(road.kind, total, this.ends(e)), cross: { s: number; name: string; z: number }[] = [];
    for (const { p } of this.boxes) { if (!p.mask || !p.name || p.uturn || p.far || p.closed || p.isNew || classInfo(p.cls).rank < 2) continue; let run = 0; for (let i = 1; i < line.length; i++) { for (let j = 1; j < p.line.length; j++) { const x = crossing(line[i - 1], line[i], p.line[j - 1], p.line[j]); if (!x) continue; const s = run + Math.hypot(x[0] - line[i - 1][0], x[1] - line[i - 1][1]); if (s > 4 && s < total - 4 && !cross.some((c) => c.name === p.name && Math.abs(c.s - s) < 60)) cross.push({ s, name: p.name, z: p.tunnel && p.layer < 0 ? -5.6 : liftAt(this.lifted.get(p.key), x) }); } run += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); } }
    let steep = 0; const step = Math.max(4, total / 200); for (let q = 0; q + 12 <= total; q += step) if (!dive || (!roofed(dive, q) && !roofed(dive, q + 12))) steep = Math.max(steep, Math.abs(up(q + 12) - up(q)) / 0.12);
    return { total, steep, line: Array.from({ length: 49 }, (_, i) => [(total * i) / 48, up((total * i) / 48)]), roof: dive ? dive.mouths : null, tight: dive ? [dive.mouths[0] === dive.start[0], dive.mouths[1] === dive.start[1]] : [false, false], cross: cross.sort((a, b) => a.s - b.s) };
  }
  private fixed: Feature[] = [];
  cursor(c: string) { this.map.getCanvas().style.cursor = c; }
  remove() { cancelAnimationFrame(this.works); cancelAnimationFrame(this.wet_); this.pins.forEach((p) => p.remove()); this.map.remove(); }
  redraw() { this.traffic(); this.raise(); this.jams(); this.vehicles(); if (this.kit && this.solid && this.scene) this.map.triggerRepaint(); }
  private get metre() { const c = this.map.getCenter(); return (512 * 2 ** this.map.getZoom()) / (40075016 * Math.cos((c.lat * Math.PI) / 180)); }

  private layers() {
    const m = this.map, src = (id: string) => m.addSource(id, { type: 'geojson', data: collect([]) }), z = (a: number, b: number, c: number): any => ['interpolate', ['exponential', 1.4], ['zoom'], 11, a, 15, b, 18, c];
    ['routes', 'near', 'changes', 'traffic', 'edits', 'picked', 'magnet', 'sketch', 'alerts', 'doomed', 'cleared', 'blocks', 'island'].forEach(src);
    m.addLayer({ id: 'blocks', type: 'fill', source: 'blocks', minzoom: 14, paint: { 'fill-color': '#ddd4c9', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.45, 15.2, 1] } }, 'tunnel-case');
    m.addLayer({ id: 'cleared', type: 'fill', source: 'cleared', paint: { 'fill-color': '#e9e2d3', 'fill-outline-color': '#e9e2d3' } }, 'tunnel-case');
    m.addLayer({ id: 'cleared-edge', type: 'line', source: 'cleared', minzoom: 14.5, paint: { 'line-color': '#b9a98c', 'line-width': 1, 'line-dasharray': [2, 2] } }, 'tunnel-case');
    m.addLayer({ id: 'doomed', type: 'fill', source: 'doomed', paint: { 'fill-color': '#d02b2b', 'fill-opacity': 0.75, 'fill-outline-color': '#7d1712' } }, FIRST_LABEL);
    // Zoomed in, streets have their real width in metres, with lane lines.
    const metres = (v: any): any => ['interpolate', ['exponential', 2], ['zoom'], 15, ['*', v, 0.4325], 20, ['*', v, 13.84]], fade = (k: number): any => ['interpolate', ['linear'], ['zoom'], 15.4, 0, 16, k], wide = (id: string, filter: any, paint: any, layout: any = {}) => m.addLayer({ id, type: 'line', source: 'near', minzoom: 15.4, filter, layout: { 'line-join': 'round', ...layout }, paint } as any, 'rail');
    wide('near-case', ['has', 'w'], { 'line-color': CASE, 'line-width': metres(['+', ['get', 'w'], 1.6]), 'line-opacity': fade(1) }, { 'line-cap': 'round' }); wide('near-road', ['has', 'w'], { 'line-color': ROAD_FILL, 'line-width': metres(['get', 'w']), 'line-opacity': fade(1) }, { 'line-cap': 'round', 'line-sort-key': ['get', 'rank'] });
    wide('near-lane', ['==', ['get', 'mid'], false], { 'line-color': '#97a3af', 'line-width': metres(0.16), 'line-offset': metres(['get', 'off']), 'line-dasharray': [16, 22], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 16.4, 0, 17, 0.9] }); wide('near-mid', ['==', ['get', 'mid'], true], { 'line-color': '#c9a24a', 'line-width': metres(0.2), 'line-offset': metres(['get', 'off']), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 16.2, 0, 16.8, 1] });
    // Evening and night colours sit above the map and below the traffic, so traffic stays easy to read.
    m.addLayer({ id: 'dusk', type: 'background', layout: { visibility: 'none' }, paint: { 'background-color': '#1a2145', 'background-opacity': 0 } }, FIRST_LABEL);
    const line = (id: string, source: string, filter: any, paint: any, layout: any = {}) => m.addLayer({ id, type: 'line', source, ...(filter ? { filter } : {}), layout: { 'line-cap': 'round', 'line-join': 'round', ...layout }, paint } as any, FIRST_LABEL);
    // Slow is dashed and jammed is thick, so colour is never the only sign.
    // Which roads get more cars (solid, thicker for more) and which get fewer (dashed) than before a change.
    const grow = (a: number, b: number, c: number): any => ['interpolate', ['linear'], ['zoom'], 10, ['*', ['get', 'much'], a], 14, ['*', ['get', 'much'], b], 18, ['*', ['get', 'much'], c]], beside: any = ['interpolate', ['linear'], ['zoom'], 11, 0, 14, ['*', ['get', 'side'], 2.4], 18, ['*', ['get', 'side'], 7]];
    // Jeepney routes are dashed and orange, bus routes thin and blue; a thicker line has more routes.
    line('routes-bus', 'routes', ['==', ['get', 'bus'], true], { 'line-color': '#1257c9', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, ['*', ['get', 'wide'], 0.7], 17, ['*', ['get', 'wide'], 2]], 'line-opacity': 0.7 });
    line('routes-jeep', 'routes', ['==', ['get', 'bus'], false], { 'line-color': '#d4500a', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, ['*', ['get', 'wide'], 0.9], 17, ['*', ['get', 'wide'], 2.4]], 'line-dasharray': [2.2, 1] }, { 'line-cap': 'butt' });
    line('fewer', 'changes', ['==', ['get', 'more'], false], { 'line-color': '#0b8f7a', 'line-width': grow(2.6, 5, 10), 'line-offset': beside, 'line-opacity': 0.85, 'line-dasharray': [1.4, 1.1] }, { 'line-cap': 'butt' });
    line('more', 'changes', ['==', ['get', 'more'], true], { 'line-color': '#7a3be0', 'line-width': grow(4, 8, 17), 'line-offset': beside, 'line-opacity': 0.72 });
    // Traffic on each side of the road: thicker means worse, and slow roads also show their speed, so colour is never the only sign.
    const lane: any = ['interpolate', ['linear'], ['zoom'], 11, ['*', ['get', 'side'], 1.6], 14, ['*', ['get', 'side'], 3], 16, ['*', ['get', 'side'], 5.5], 18, ['*', ['get', 'side'], 13]];
    line('t-under', 'traffic', ['get', 'under'], { 'line-color': ['match', ['get', 'level'], 1, '#43ad72', 2, '#f0a71f', '#d8392e'], 'line-width': z(1.7, 3.6, 8), 'line-offset': lane, 'line-opacity': 0.75, 'line-dasharray': [1.6, 1.6] }, { 'line-cap': 'butt' });
    line('t1', 'traffic', ['all', ['!', ['get', 'under']], ['==', ['get', 'level'], 1]], { 'line-color': '#43ad72', 'line-width': z(1.7, 3.6, 9), 'line-offset': lane });
    line('t2', 'traffic', ['all', ['!', ['get', 'under']], ['==', ['get', 'level'], 2]], { 'line-color': '#f0a71f', 'line-width': z(2.5, 5, 13), 'line-offset': lane });
    line('t3-edge', 'traffic', ['all', ['!', ['get', 'under']], ['==', ['get', 'level'], 3]], { 'line-color': '#7f1712', 'line-width': z(4.4, 8, 18), 'line-offset': lane });
    line('t3', 'traffic', ['all', ['!', ['get', 'under']], ['==', ['get', 'level'], 3]], { 'line-color': '#d8392e', 'line-width': z(3, 6, 15), 'line-offset': lane });
    // New roads use the map's own road colours and widths, and slot in between its layers, so junctions open up like real ones.
    // A soft blue glow and a name in blue are the only signs that a road is new.
    for (const s of ['edits', 'sketch']) {
      const add = (id: string, before: string, filter: any[], paint: any, cap: 'butt' | 'round' = 'butt') => m.addLayer({ id: `${s}-${id}`, type: 'line', source: s, filter: ['all', ['has', 'part'], ...filter], layout: { 'line-cap': cap, 'line-join': 'round' }, paint } as any, before);
      const part = (...p: string[]) => ['in', ['get', 'part'], ['literal', p]], high = ['get', 'high'], path = ['get', 'path'], under = ['get', 'under'], plain = ['all', ['!', path], ['!', under]];
      add('glow', 'road-case', [part('all', 'changed')], { 'line-color': BLUE, 'line-opacity': 0.5, 'line-blur': 5, 'line-width': width(15) }, 'round');
      add('under-case', 'paths', [part('all'), under], { 'line-color': CASE, 'line-width': width(2), 'line-dasharray': [2, 1.5] }); add('under', 'paths', [part('all'), under], { 'line-color': FILL, 'line-opacity': 0.75, 'line-width': width() });
      add('case', 'road', [plain, part('end', 'link'), ['!', high]], { 'line-color': CASE, 'line-width': width(1.6) }); add('case-mid', 'road', [plain, part('mid', 'changed'), ['!', high]], { 'line-color': CASE, 'line-width': width(1.6) });
      add('end-case', 'road', [plain, part('end'), high], { 'line-color': '#444', 'line-width': width(3) }); add('end', 'road', [plain, part('end', 'link'), ['!', ['get', 'onto']]], { 'line-color': FILL, 'line-width': width() }, 'round');
      add('mid', 'rail', [plain, part('mid', 'changed'), ['!', high]], { 'line-color': FILL, 'line-width': width() }, 'round');
      add('end-high-case', 'bridge', [plain, part('end'), ['get', 'onto']], { 'line-color': '#444', 'line-width': width(3) }); add('end-high', 'bridge', [plain, part('end', 'link'), ['get', 'onto']], { 'line-color': FILL, 'line-width': width() }, 'round');
      add('shade', 'veil', [part('mid'), high], { 'line-color': '#000', 'line-opacity': 0.25, 'line-blur': 5, 'line-translate': [3, 6], 'line-width': width(4) });
      add('high-case', 'veil', [plain, part('mid'), high], { 'line-color': '#444', 'line-width': width(3) }); add('high', 'veil', [plain, part('mid'), high], { 'line-color': FILL, 'line-width': width() }, 'round');
      add('pit-case', 'veil', [part('pit')], { 'line-color': '#46525e', 'line-width': width(4) }); add('pit', 'veil', [part('pit')], { 'line-color': FILL, 'line-width': width() }); add('mouth', 'veil', [part('mouth')], { 'line-color': '#16222e', 'line-width': z(3, 5, 9) });
      add('path-case', 'veil', [part('all'), path], { 'line-color': '#444', 'line-width': z(4.5, 7, 13) }); add('path-bed', 'veil', [part('all'), path], { 'line-color': '#fff', 'line-width': z(3, 5, 10) }, 'round'); add('path', 'veil', [part('all'), path], { 'line-color': '#fa8072', 'line-width': z(1.4, 2.2, 4), 'line-dasharray': [2, 1.4] });
      if (s === 'edits') m.addLayer({ id: `${s}-name`, type: 'symbol', source: s, filter: ['==', ['get', 'part'], 'all'], layout: { 'symbol-placement': 'line-center', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 17, 14], 'text-max-angle': 60, 'text-allow-overlap': true }, paint: { 'text-color': '#0a3fb8', 'text-halo-color': '#fff', 'text-halo-width': 2 } });
    }
    m.addLayer({ id: 'speeds', type: 'symbol', source: 'traffic', minzoom: 12.5, filter: ['has', 'kmh'], layout: { 'symbol-placement': 'line-center', 'text-field': ['concat', ['to-string', ['get', 'kmh']], ' km/h'], 'text-font': ['Noto Sans Medium'], 'text-size': 12.5, 'text-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport', 'text-padding': 26, 'symbol-sort-key': ['get', 'kmh'], 'text-offset': [0, -1.1] }, paint: { 'text-color': ['case', ['==', ['get', 'level'], 3], '#a81d14', '#8a5200'], 'text-halo-color': '#fff', 'text-halo-width': 2.4 } });
    m.addLayer({ id: 'island', type: 'fill', source: 'island', paint: { 'fill-color': '#c9dcb7', 'fill-outline-color': '#8fa77c' } }, 't1');
    line('buslane', 'edits', ['==', ['get', 'as'], 'buslane'], { 'line-color': '#1257c9', 'line-width': z(1.4, 2.4, 6), 'line-dasharray': [3, 1.2], 'line-offset': ['interpolate', ['linear'], ['zoom'], 11, ['*', ['get', 'side'], 2.6], 14, ['*', ['get', 'side'], 5], 16, ['*', ['get', 'side'], 9], 18, ['*', ['get', 'side'], 21]] }, { 'line-cap': 'butt' });
    m.addLayer({ id: 'buslane-name', type: 'symbol', source: 'edits', minzoom: 13.5, filter: ['==', ['get', 'as'], 'buslane'], layout: { 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': 'BUS', 'text-font': ['Noto Sans Medium'], 'text-size': 12 }, paint: { 'text-color': '#1257c9', 'text-halo-color': '#fff', 'text-halo-width': 2 } });
    line('closed', 'edits', ['==', ['get', 'as'], 'closed'], { 'line-color': '#b3261e', 'line-width': z(3, 7, 13), 'line-dasharray': [0.6, 0.7] }, { 'line-cap': 'butt' });
    line('picked', 'picked', null, { 'line-color': BLUE, 'line-opacity': 0.5, 'line-width': z(7, 14, 26) });
    m.addLayer({ id: 'arrows', type: 'symbol', source: 'edits', minzoom: 12.5, filter: ['all', ['has', 'dir'], ['!=', ['get', 'part'], 'end'], ['!=', ['get', 'part'], 'mid']], layout: { 'symbol-placement': 'line', 'symbol-spacing': 60, 'text-field': '→', 'text-font': ['Noto Sans Medium'], 'text-size': 18, 'text-keep-upright': false, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#fff', 'text-halo-color': BLUE, 'text-halo-width': 1.5 } });
    m.addLayer({ id: 'blocks-3d', type: 'fill-extrusion', source: 'blocks', minzoom: 14.6, filter: ['!', ['get', 'small']], layout: { visibility: 'none' }, paint: { 'fill-extrusion-color': '#ece6de', 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14.6, 0, 15.2, 9], 'fill-extrusion-vertical-gradient': false } }, FIRST_LABEL);
    line('magnet-road', 'magnet', ['==', ['get', 'road'], true], { 'line-color': BLUE, 'line-opacity': 0.38, 'line-width': z(7, 14, 26) }); line('magnet-way', 'magnet', ['==', ['get', 'road'], false], { 'line-color': BLUE, 'line-width': 5, 'line-dasharray': [1, 0.6] }, { 'line-cap': 'butt' });
    m.addLayer({ id: 'magnet-ring', type: 'circle', source: 'magnet', filter: ['==', ['get', 'small'], false], paint: { 'circle-radius': 17, 'circle-color': BLUE, 'circle-opacity': 0.22, 'circle-stroke-color': BLUE, 'circle-stroke-width': 2.5 } }); m.addLayer({ id: 'magnet-dot', type: 'circle', source: 'magnet', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': BLUE, 'circle-stroke-width': 3.5 } });
    m.addLayer({ id: 'sketch-dots', type: 'circle', source: 'sketch', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': ['case', ['get', 'end'], 8, 4.5], 'circle-color': ['case', ['all', ['get', 'end'], ['!', ['get', 'on']]], '#ffd9a8', '#fff'], 'circle-stroke-color': BLUE, 'circle-stroke-width': ['case', ['get', 'end'], 3.5, 2.5] } });
    m.addLayer({ id: 'alerts', type: 'circle', source: 'alerts', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 3, 16, 7], 'circle-color': '#b3261e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
  }
  private async put(id: string, f: Feature[]) { await this.ready; (this.map.getSource(id) as gl.GeoJSONSource | undefined)?.setData(collect(f)); }
  private line(p: Piece, properties: Record<string, unknown>, back = false): Feature { const c = p.line.map(this.net.proj.from); return { type: 'Feature', properties, geometry: { type: 'LineString', coordinates: back ? c.reverse() : c } }; }

  /** One new road as map shapes: the whole line for glow and name, its two ends, and the part in between. */
  private onto(e: Add) { return [e.pts[0], e.pts[e.pts.length - 1]].map((d) => (d.on ? this.base.get(d.on) : undefined)); }
  private rank(e: Add) { const ranks = this.onto(e).flatMap((p) => (p ? [Math.floor(classInfo(p.cls).rank + 0.5)] : [])); return e.kind === 'skyway' ? 7 : Math.max(e.lanes >= 4 ? 4 : 3, Math.min(5, ranks.length ? Math.max(...ranks) : 4, e.lanes >= 4 ? 5 : 4)); }
  private road(e: Add, line: Pt[], bad = false): Feature[] {
    const net = this.net, onto = this.onto(e), total = lineLength(line); if (line.length < 2 || total < 2) return []; const high = e.kind === 'bridge' || e.kind === 'skyway' || e.kind === 'ramp';
    const props = { id: e.id, bad, rank: this.rank(e), link: e.kind === 'ramp', high, under: e.kind === 'tunnel', path: e.kind === 'path', name: `New ${e.kind === 'path' ? 'walk + bike bridge' : e.as ?? e.kind}`, ...(e.oneway ? { dir: 1 } : {}) };
    const f = (l: Pt[], part: string, more = {}): Feature => ({ type: 'Feature', properties: { ...props, part, onto: false, ...more }, geometry: { type: 'LineString', coordinates: l.map(net.proj.from) } }), trim = Math.min(total * 0.3, 22), out = [f(line, 'all')];
    const [a, rest] = cutLine(line, trim), [mid, b] = cutLine(rest, total - 2 * trim); out.push(f(a, 'end', { onto: !!onto[0]?.bridge }), f(mid, 'mid'), f(b, 'end', { onto: !!onto[1]?.bridge }));
    // A tunnel shows its open ways down as solid road, with a dark bar where the roof starts.
    if (e.kind === 'tunnel') for (const l of openings(this.digOf(e, line))) { const m = l[l.length - 1], q = l[l.length - 2], n = Math.hypot(m[0] - q[0], m[1] - q[1]) || 1, w = this.deckHalf(e) + 1.5, u: Pt = [(-(m[1] - q[1]) / n) * w, ((m[0] - q[0]) / n) * w]; out.push(f(l, 'pit', { wide: this.deckHalf(e) * 2 }), f([[m[0] - u[0], m[1] - u[1]], [m[0] + u[0], m[1] + u[1]]], 'mouth')); }
    return out;
  }
  /** `touched` are existing roads the idea changes. */
  setNet(net: Network, touched: Set<string> = new Set(), edits: Edit[] = []) {
    this.version++; this.net = net; this.lens = new Map(net.pieces.map((p) => [p, lineLength(p.line)])); for (const p of net.pieces) if (!p.isNew) this.base.set(p.key, p);
    this.boxes = net.pieces.map((p) => ({ p, box: [Math.min(...p.line.map((q) => q[0])), Math.min(...p.line.map((q) => q[1])), Math.max(...p.line.map((q) => q[0])), Math.max(...p.line.map((q) => q[1]))] }));
    if (!this.streams.length) this.streams = (this.data.rivers ?? []).map((l) => l.map(net.proj.to)); if (!this.water.length) this.water = this.data.water.map((r) => { const ring = r.map(net.proj.to), xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]); return { ring, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }; });
    cancelAnimationFrame(this.works); this.adds = edits.flatMap((e) => { if (e.type !== 'add') return []; const l = e.pts.map((d) => net.proj.to(d.p)); return [{ e, line: e.curve ? smooth(l) : l }]; }); this.dug = new Map(this.adds.filter((q) => q.e.kind === 'tunnel').map(({ e, line }) => [e.id, this.digOf(e, line)]));
    this.fixed = [
      ...this.adds.flatMap(({ e, line }) => this.road(e, line)),
      ...net.pieces.map((p) => (p.closed && !p.name && p.dir && p.line.length > 2 && lineLength(p.line) > 100 && turnsBack(p) ? { ...p, line: p.dir > 0 ? cutLine(p.line, lineLength(p.line) - 70)[1] : cutLine(p.line, 70)[0] } : p)).flatMap((p) => { const as = p.closed ? 'closed' : p.isNew ? (/^[jur]/.test(p.key) ? 'link' : '') : touched.has(p.key) ? 'changed' : ''; return !as ? [] : [this.line(p, as === 'link' ? { part: 'link', rank: 4, link: true, onto: p.bridge, high: false, path: false, under: false } : as === 'changed' ? { part: 'changed', rank: Math.max(Math.floor(classInfo(p.cls).rank + 0.5), p.lanes >= (p.dir ? 2 : 4) ? 4 : 0), link: p.cls.endsWith('_link'), onto: false, high: false, path: false, under: p.bridge || p.tunnel, ...(p.dir ? { dir: 1 } : {}) } : { as }, p.dir < 0)]; }),
      ...net.pieces.flatMap((p) => (!p.bus ? [] : p.dir ? [this.line(p, { as: 'buslane', side: 0.55 }, p.dir < 0)] : [this.line(p, { as: 'buslane', side: 1 }), this.line(p, { as: 'buslane', side: 1 }, true)])),
    ]; this.fill('island', net.rounds.map(({ at, size }) => { const r = size - (size >= 18 ? 3.4 : 2.2); return Array.from({ length: 40 }, (_, i): Pt => [at[0] + Math.cos((i / 40) * Math.PI * 2) * r, at[1] + Math.sin((i / 40) * Math.PI * 2) * r]); })); this.put('edits', this.fixed); this.raise(); this.near(); if (this.lines) this.routes();
  }
  /** Whether real jeepney and bus routes are drawn on the roads. */
  lines = false;
  routes() { this.put('routes', !this.lines ? [] : this.net.pieces.flatMap((p) => { if (p.way <= 0 || !p.mask || p.uturn) return []; const all = routesOn(p.way), jeep = all.filter((r) => !r[1]).length, bus = all.length - jeep, wide = (n: number) => 1 + Math.min(3, Math.log2(n + 1)); return [...(bus ? [this.line(p, { bus: true, wide: wide(bus) + (jeep ? 1.4 : 0) })] : []), ...(jeep ? [this.line(p, { bus: false, wide: wide(jeep) })] : [])]; })); }
  pick(set: Iterable<Piece>) { this.put('picked', [...set].map((p) => this.line(p, {}))); }
  /** Preview of the road being drawn, looking just as it will when built, with dots to drag. */
  sketch(pts: DrawPt[], grab: DrawPt[] = pts, road?: Add, bad = false) {
    this.dots = grab.map((d) => d.p);
    this.put('sketch', [...(road ? this.road(road, smooth(road.pts.map((d) => this.net.proj.to(d.p))), bad) : []), ...pts.map((d, i) => ({ type: 'Feature' as const, properties: { on: !!d.on, end: i === 0 || i === pts.length - 1 }, geometry: { type: 'Point' as const, coordinates: d.p } }))]);
  }
  /** Buildings in the way (red), and ground already cleared. Both in metres. */
  doomed(shapes: Pt[][]) { this.fill('doomed', shapes); }
  private razed: Pt[][] = [];
  cleared(ids: number[], shapes: Pt[][]) { this.razed = shapes; if (!this.data.buildings.length) { this.lost = shapes; this.vanish(); this.near(); this.fill('cleared', shapes); return; } if (ids.length === this.gone.length && ids.every((k, i) => k === this.gone[i])) return; this.gone = ids; this.sweep(); this.fill('cleared', shapes); }
  private fill(id: string, shapes: Pt[][]) { this.put(id, shapes.map((s) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...s, s[0]].map(this.net.proj.from)] } }))); }
  /** Pixels for each metre. */
  get scale() { return this.metre; }
  /** Where a place is on screen, in pixels from the map's corner. */
  screen(p: Pt) { const q = this.map.project(this.net.proj.from(p)); return [q.x, q.y] as Pt; }
  onMove: () => void = () => {};
  get zoom() { return this.map.getZoom(); }
  zoomTo(p: Pt) { this.map.easeTo({ center: this.net.proj.from(p), zoom: 14.6, duration: 500 }); }
  alerts(pts: Pt[]) { this.put('alerts', pts.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: this.net.proj.from(p) } }))); }
  setPins(list: Pin[]) {
    this.pins.forEach((p) => p.remove());
    this.pins = list.map((q) => { const e = document.createElement(q.go ? 'button' : 'div'); e.className = q.soft ? 'pin soft-pin' : 'pin'; e.innerHTML = q.icon; if (!q.go) e.setAttribute('role', 'img'); e.setAttribute('aria-label', q.label); if (q.go) { e.title = `${q.label}. Click to delete it.`; for (const k of ['pointerdown', 'mousedown', 'touchstart', 'dblclick'] as const) e.addEventListener(k, (v) => v.stopPropagation()); e.addEventListener('click', (v) => { v.stopPropagation(); q.go!(); }); } return new gl.Marker({ element: e }).setLngLat(q.p).addTo(this.map); });
  }
  focus(pts: Pt[], bottom = 40, close = 16.6) {
    if (!pts.length) return; const b = new gl.LngLatBounds(); pts.forEach((p) => b.extend(this.net.proj.from(p))); this.map.fitBounds(b, { padding: { top: 40, left: 40, right: 40, bottom }, maxZoom: close, pitch: this.solid && !this.top ? TILT : 0, duration: 900 });
  }
  /** Closest road to a tap, within a finger's width. */
  hit(at: Pt, ok: (p: Piece) => boolean, reach = 22) { return this.aloft(at, ok) ?? this.level(at, ok, reach); }
  /** Shows where a new road will click into place: a ring on the spot, and the road it joins lit up. `to` draws the way across for a U-turn. */
  magnet(at: Pt | null, piece?: Piece, to?: Pt | null) {
    const p = this.net.proj.from, key = at ? `${at}${to}` : ''; if (key === this.held) return; this.held = key; if (!at) { this.put('magnet', []); return; }
    this.put('magnet', [...(piece ? [{ type: 'Feature' as const, properties: { road: true }, geometry: { type: 'LineString' as const, coordinates: piece.line.map(p) } }] : []), ...(to && Math.hypot(to[0] - at[0], to[1] - at[1]) > 1 ? [{ type: 'Feature' as const, properties: { road: false }, geometry: { type: 'LineString' as const, coordinates: [p(at), p(to)] } }, { type: 'Feature' as const, properties: { small: true }, geometry: { type: 'Point' as const, coordinates: p(to) } }] : []), { type: 'Feature' as const, properties: { small: false }, geometry: { type: 'Point' as const, coordinates: p(at) } }]);
  }
  private held = '';
  /** Raised roads are drawn above the ground, so in 3D they are found by where they appear on the screen. `at` is the ground point under the pointer. */
  private aloft(at: Pt, ok: (p: Piece) => boolean): { piece: Piece; at: Pt; score: number } | null {
    const lean = (this.map.getPitch() * Math.PI) / 180; if (!this.solid || lean < 0.1 || this.map.getZoom() < 14.6) return null;
    const see = (p: Pt) => { const q = this.map.project(this.net.proj.from(p)); return [q.x, q.y] as Pt; }, me = see(at), turn = (this.map.getBearing() * Math.PI) / 180, R = 350; let best: { piece: Piece; at: Pt; score: number } | null = null;
    for (const { p, box } of this.boxes) {
      if (!(p.bridge || p.way < 0) || at[0] < box[0] - R || at[0] > box[2] + R || at[1] < box[1] - R || at[1] > box[3] + R || !ok(p)) continue;
      const len = lineLength(p.line), n = Math.max(1, Math.ceil(len / 15)), line: Pt[] = []; let wide = 0, high = 0;
      for (let i = 0; i <= n; i++) { const q = cutLine(p.line, (len * i) / n)[2], h = this.above(p, q), a = see(q), b = see([q[0] + 10 * Math.cos(turn), q[1] - 10 * Math.sin(turn)]), k = Math.hypot(b[0] - a[0], b[1] - a[1]) / 10; line.push([a[0], a[1] - h * k * Math.sin(lean)]); wide = Math.max(wide, k); high = Math.max(high, h); }
      if (high < 2.5) continue; const r = project(line, me); if (r.away > Math.max(14, this.half(p) * wide + 6)) continue;
      let run = 0, i = 0; while (i < n - 1) { const d = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]); if (run + d >= r.along) break; run += d; i++; } const d = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]) || 1, share = Math.max(0, Math.min(1, (i + (r.along - run) / d) / n));
      const score = r.away - (p.isNew ? 4 : 0); if (!best || score < best.score) best = { piece: p, at: cutLine(p.line, len * share)[2], score };
    }
    return best;
  }
  private level(at: Pt, ok: (p: Piece) => boolean, pixels: number) {
    const reach = pixels / this.metre, big = Math.min(reach, 22 / this.metre); let best: { piece: Piece; at: Pt; score: number } | null = null;
    for (const { p, box } of this.boxes) {
      if (at[0] < box[0] - reach || at[0] > box[2] + reach || at[1] < box[1] - reach || at[1] > box[3] + reach || !ok(p)) continue;
      const r = project(p.line, at); if (r.away > reach) continue;
      const score = r.away - classInfo(p.cls).rank * big * 0.06 - (p.isNew ? big * 0.3 : 0); if (!best || score < best.score) best = { piece: p, at: r.at, score };
    }
    return best;
  }
  /** Whether traffic is shown quietly while someone builds: only slow and jammed roads are coloured, and the map keeps its colours. */
  setScene(scene: Scene | null, net: Network | null, quietly = false) {
    if (scene !== this.scene) this.placedAt = -99; this.scene = scene; this.sceneNet = net; this.shown = '';
    this.ready.then(() => { this.map.setLayoutProperty('veil', 'visibility', scene && !quietly ? 'visible' : 'none'); if (!scene) this.put('traffic', []); this.redraw(); });
  }
  /** Marks the roads that carry clearly more or fewer cars than `base`. Small differences are left out, because they are mostly chance. Returns how many of each. */
  changes(base: { scene: Scene; net: Network } | null): { more: number; fewer: number } {
    const sc = this.scene, net = this.sceneNet, seen = { more: 0, fewer: 0 }; if (!base || !sc || !net) { this.put('changes', []); return seen; }
    const add = (m: Map<string, { cars: number; len: number }>, n: Network, s: Scene) => s.links.forEach((l, i) => { const p = n.pieces[l.piece], k = `${p.key}|${l.back}`, len = this.lens.get(p) ?? lineLength(p.line), was = m.get(k); if (was) { was.cars += s.cars[i] * len; was.len += len; } else m.set(k, { cars: s.cars[i] * len, len }); });
    const before = new Map<string, { cars: number; len: number }>(); add(before, base.net, base.scene); const mean = (k: string) => { const v = before.get(k); return v && v.len ? v.cars / v.len : 0; }, out: Feature[] = [], done = new Set<string>();
    sc.links.forEach((l, i) => { const p = net.pieces[l.piece], k = `${p.key}|${l.back}`, was = mean(k), diff = sc.cars[i] - was; done.add(k); if (p.uturn || Math.abs(diff) < Math.max(90, was * 0.15)) return; const more = diff > 0; seen[more ? 'more' : 'fewer']++; out.push(this.line(p, { more, much: Math.min(1, 0.35 + Math.abs(diff) / 1400), side: p.dir ? 0 : 1 }, l.back)); });
    // Directions that no longer exist, such as the other side of a road that is now one-way.
    base.scene.links.forEach((l, i) => { const p = base.net.pieces[l.piece], k = `${p.key}|${l.back}`; if (done.has(k) || base.scene.cars[i] < 90) return; seen.fewer++; out.push(this.line(p, { more: false, much: Math.min(1, 0.35 + base.scene.cars[i] / 1400), side: p.dir ? 0 : 1 }, l.back)); });
    this.put('changes', out); return seen;
  }
  /** What the coloured roads mean: the traffic itself, or what changed since before. */
  private lens_: 'traffic' | 'changes' = 'traffic';
  lensOn(v: 'traffic' | 'changes') { this.lens_ = v; this.shown = ''; this.traffic(); this.jams(); }
  private traffic() {
    const sc = this.scene; if (!sc) return;
    const L = sc.links.length, bin = Math.min(sc.bins - 1, Math.floor(this.time / 300)), key = `${bin},${this.map.getZoom() < 13 ? 0 : this.map.getZoom() < 15 ? 1 : 2},${this.lens_}`; if (key === this.shown) return; this.shown = key;
    const out: Feature[] = [];
    // Free-flowing side streets stay plain, so the map stays calm.
    const least = this.map.getZoom() < 13 ? 4 : this.map.getZoom() < 15 ? 3 : 2;
    for (let i = 0; i < L; i++) { const level = sc.level[bin * L + i] || (sc.cars[i] ? 1 : 0); if (!level) continue; const l = sc.links[i], p = this.sceneNet!.pieces[l.piece]; if (p.far) continue; if (level === 1 && classInfo(p.cls).rank < least) continue; const kmh = sc.speed[bin * L + i]; out.push(this.line(p, { level, side: p.dir ? 0 : 1, up: p.bridge, under: p.tunnel && p.layer < 0, ...(level > 1 && (this.lens.get(p) ?? lineLength(p.line)) > 45 ? { kmh } : {}) }, l.back)); }
    this.put('traffic', this.lens_ === 'changes' ? out.filter((f) => f.properties.level === 3) : out);
  }
  private vehicles() {
    const c = this.over, r = this.map.getContainer(), d = Math.min(2, devicePixelRatio || 1), w = r.clientWidth, h = r.clientHeight, g = this.g;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); const sc = this.scene; this.arrows(w, h, d); if (this.kit) { this.strollers(this.solid ? w : 0); const c = this.map.getCenter(); this.kit.layer.trains(this.solid && this.map.getZoom() >= 15 && !this.mood.hide.includes('trains') ? coaches(this.rail, performance.now() / 1000, this.net.proj.to([c.lng, c.lat]), Math.min(1600, w / this.metre + 200)) : []); } if (this.mood.rain && this.solid) this.rain(w, h, d); if (!sc) { this.kit?.layer.cars([]); return; }
    const net = this.sceneNet!, k = this.metre, near = k > 0.95 || (this.solid && k > 0.5); if (!near) { this.kit?.layer.cars([]); return; }
    const lean = (this.map.getPitch() * Math.PI) / 180, squash = Math.cos(lean), kit = this.solid && this.map.getZoom() >= NEAR ? this.kit : null;
    const mine = new Map(kit ? this.adds.filter((q) => raised(q.e.kind)).map((q) => [q.e.id, { line: q.line, up: heightOf(q.e.kind, lineLength(q.line), this.ends(q.e)) }]) : []);
    const high = !!kit && this.map.getZoom() >= 15, rise = (p: Piece, q: Pt) => { const up = p.way < 0 ? mine.get(-p.way) : undefined; return up ? up.up(project(up.line, q).along) : high ? liftAt(this.lifted.get(p.key), q) : 0; };
    const full = !!kit && this.map.getZoom() >= 14.9, cars: Car[] = [], size = Math.min(3, Math.max(1.25, 2.4 / k));
    // Each vehicle in the test stands for several real ones. Up close they are all drawn, a few seconds apart, so roads look as busy as the test says.
    const middle = this.map.getCenter(), eye = net.proj.to([middle.lng, middle.lat]), wide = (w / k) * (this.solid ? 1.5 : 0.8), copies = k > 0.6 ? Math.max(1, Math.min({ low: 4, medium: 12, high: 16 }[this.mood.quality], Math.round(sc.each))) : 1;
    // First, who is on which road now.
    const kinds = sc.moving.map((m) => m.v); // the extra vehicles drawn with each one are a mix, where the road allows them
    const roads = new Map<number, { i: number; v: number; t: number; a: number; b: number }[]>(), close = sc.links.map((l) => { if (net.pieces[l.piece].far) return false; const q = net.pieces[l.piece].line[0]; return Math.hypot(q[0] - eye[0], q[1] - eye[1]) <= wide + (this.lens.get(net.pieces[l.piece]) ?? 0); });
    sc.moving.forEach((m, n) => {
      const at = m.at, last = at.length - 1; if (!at[last] || this.time < at[0] || this.time - copies * 7 - 5 >= at[last]) return;
      for (let copy = 0; copy < copies; copy++) {
        const t = this.time - copy * 7 - (n % 5); if (t < at[0] || t >= at[last]) continue; let lo = 0, hi = last; while (hi - lo > 1) { const q = (lo + hi) >> 1; if (at[q] <= t) lo = q; else hi = q; }
        const l = m.path[lo]; if (close[l]) (roads.get(l) ?? roads.set(l, []).get(l)!).push({ i: n * 17 + copy, v: copy && net.pieces[sc.links[l].piece].mask & (1 << kinds[(n + copy * 37) % kinds.length]) ? kinds[(n + copy * 37) % kinds.length] : m.v, t, a: at[lo], b: at[lo + 1] });
      }
    });
    // Then where each one is. On a free road they simply drive. On a slow one they drive up to the queue, stop behind the one ahead, and move up when it leaves.
    const step = this.time - this.placedAt, before = step >= 0 && step < 25 ? this.placed : null, now = new Map<number, [number, number]>(); this.placed = now; this.placedAt = this.time;
    for (const [link, list] of roads) {
      const l = sc.links[link], p = net.pieces[l.piece], len = this.lens.get(p) ?? lineLength(p.line), room = Math.floor((this.half(p) * (p.dir ? 2 : 1) - 0.4) / (2.5 * size)), lanes = Math.max(1, Math.min(room, Math.round(p.dir ? p.lanes : p.lanes / 2))), pace = Math.max(3, (p.speed * 0.8) / 3.6), full_ = new Float64Array(lanes + 1); list.sort((x, y) => x.b - y.b); // whoever leaves first is in front
      for (const { i, v, t, a, b } of list) {
        const slim = v === 5 && lanes > 1, lane = slim ? lanes : i % lanes, long = (full ? kit!.layer.long(v, i) : SIZE[v][0]) * size, stop = len - 2 - full_[lane] - long / 2, gone = t - a, held = b - a > Math.max(6, (len / pace) * 1.4); if (full_[lane] > 0 && stop < long / 2) continue; full_[lane] += long + (slim ? 0.6 : 1.6) * size; // no room left on this short road, so it waits out of sight
        let s = Math.max(Math.min(1, len / 2), Math.min(stop, held ? gone * pace : (gone / Math.max(1, b - a)) * len)); const old = before?.get(i); if (old && old[0] === link) s = Math.max(old[1], Math.min(s, old[1] + pace * 1.3 * Math.max(0, step))); now.set(i, [link, s]);
        const along = l.back ? len - s : s, off = slim ? this.inLane(p, (i % (lanes - 1)) + 0.5, lanes) : this.inLane(p, i % lanes, lanes);
        const q = cutLine(p.line, Math.max(0, along - 1.5))[2], r = cutLine(p.line, Math.min(len, along + 1.5))[2], a1 = this.map.project(net.proj.from(q)); if (a1.x < -30 || a1.y < -30 || a1.x > w + 30 || a1.y > h + 30) continue;
        const turn = Math.atan2(r[1] - q[1], r[0] - q[0]) + (l.back ? Math.PI : 0), at = cutLine(p.line, along)[2], dive = this.diveOf(p); let sunk = 0;
        if (full && (dive || (p.tunnel && p.layer < 0))) { const s = dive ? alongOf(dive, at) : 0; if (!dive || roofed(dive, s)) continue; if (s > dive.start[0] && s < dive.start[1]) sunk = depthOf(dive, s); } // out of sight under its roof
        if (full) { cars.push({ v, seed: i, far: this.mood.quality === 'low' || size * k < 3 || Math.hypot(q[0] - eye[0], q[1] - eye[1]) > 320, x: (q[0] + r[0]) / 2 + Math.sin(turn) * off, y: (q[1] + r[1]) / 2 - Math.cos(turn) * off, z: sunk ? -sunk : rise(p, at), turn, size }); continue; }
        const b1 = this.map.project(net.proj.from(r)), ang = Math.atan2((b1.y - a1.y) / squash, b1.x - a1.x) + (l.back ? Math.PI : 0), x = (a1.x + b1.x) / 2, y = (a1.y + b1.y) / 2 - rise(p, at) * k * Math.sin(lean), z = Math.max(1, 1.9 / k) * k * d;
        g.setTransform(d, 0, 0, d, 0, 0); g.translate(x - Math.sin(ang) * off * k, y + Math.cos(ang) * off * k * squash); g.scale(1, squash); g.rotate(ang); g.scale(z / d, z / d); g.globalAlpha = p.tunnel && p.layer < 0 ? 0.35 : 1; this.vehicle(v, i); g.globalAlpha = 1;
      }
    }
    this.kit?.layer.cars(cars);
  }
  /** A few long arrows that glide with the traffic: fast where it flows, almost still in a jam. They shrink away at the end of a road and are left out on tight bends. Before a test, one-way streets show still arrows in 3D. */
  /** How far arrows have glided, in screen pixels. Kept apart from the clock, so they stay calm at any speed. */
  drift = 0;
  private arrows(w: number, h: number, d: number) {
    const zoom = this.map.getZoom(), sc = this.scene, k = this.metre, deep = this.solid && this.kit && zoom >= 14.9 ? this.kit.layer : null; if (!this.net || zoom < 11.2 || (!sc && !deep)) { this.kit?.layer.flow([]); return; }
    const c = this.map.getCenter(), net = sc ? this.sceneNet! : this.net, mid = net.proj.to([c.lng, c.lat]), reach = (w / k) * 0.75, gap = Math.max(90, 330 / k), rank = zoom < 13 ? 5 : zoom < 15 ? 4 : zoom < 16.4 ? 3 : 2, out: { x: number; y: number; z: number; turn: number; size: number; level: number }[] = [], size = Math.max(1, Math.min(6, 4.8 / k)), long = 11 * (deep ? size : 4.4 / k);
    const lane = (zoom < 14 ? 1.6 + Math.max(0, zoom - 11) * 0.467 : zoom < 16 ? 3 + (zoom - 14) * 1.25 : 5.5 + Math.min(2, zoom - 16) * 3.75) / k; // the middle of the coloured band
    const add = (p: Piece, back: boolean, level: number) => {
      if (p.closed || p.tunnel || p.uturn || (deep && this.sunk.has(p.key)) || classInfo(p.cls).rank < rank || out.length > 800) return; const a = p.line[0], b = p.line[p.line.length - 1], len = this.lens.get(p) ?? lineLength(p.line); if (len < long * 0.6 || Math.min(Math.hypot(a[0] - mid[0], a[1] - mid[1]), Math.hypot(b[0] - mid[0], b[1] - mid[1])) > reach + 60) return;
      if (len < gap) { const n = Math.sin(a[0] * 12.9898 + a[1] * 78.233) * 43758.5453; if (n - Math.floor(n) > len / gap) return; } // many short pieces in a row would crowd the road
      const run = sc ? (this.drift * [0, 1, 0.4, 0.08][level]) / k : 0, n = Math.max(1, Math.round(len / gap)), step = len / n, shift = ((run % step) + step) % step, side = p.dir ? 0 : lane;
      for (let i = 0; i < n; i++) { const s = (i * step + (sc ? shift : step / 2)) % len, along = back ? len - s : s, fit = Math.min(1, (Math.min(s, len - s) * 2) / long); if (fit < 0.25) continue; const half = (long * fit) / 2, q = cutLine(p.line, Math.max(0, along - half))[2], r = cutLine(p.line, Math.min(len, along + half))[2], m = cutLine(p.line, along)[2]; if (Math.hypot((q[0] + r[0]) / 2 - m[0], (q[1] + r[1]) / 2 - m[1]) > Math.max(1.5, 2.5 / k)) continue; const turn = Math.atan2(r[1] - q[1], r[0] - q[0]) + (back ? Math.PI : 0), x = (q[0] + r[0]) / 2, y = (q[1] + r[1]) / 2, off = side; out.push({ x: x + Math.sin(turn) * off, y: y - Math.cos(turn) * off, z: this.above(p, [x, y]), turn, size: size * fit, level }); }
    };
    if (sc) { const L = sc.links.length, bin = Math.min(sc.bins - 1, Math.floor(this.time / 300)); for (let i = 0; i < L; i++) { const v = sc.level[bin * L + i]; if (v) add(net.pieces[sc.links[i].piece], sc.links[i].back, v); } } else for (const p of net.pieces) if (p.dir && p.mask) add(p, p.dir < 0, 1);
    if (deep) return deep.flow(out); this.kit?.layer.flow([]); const g = this.g, squash = Math.cos((this.map.getPitch() * Math.PI) / 180), spin = (this.map.getBearing() * Math.PI) / 180;
    for (const a of out) { const q = this.map.project(net.proj.from([a.x, a.y])); if (q.x < -10 || q.y < -10 || q.x > w + 10 || q.y > h + 10) continue; g.setTransform(d, 0, 0, d, 0, 0); g.translate(q.x, q.y); g.scale(1, squash); g.rotate(-a.turn - spin); const f = (a.size / size) * 4.4; g.scale(f, f); g.beginPath(); g.moveTo(-5.5, -0.32); g.lineTo(3, -0.32); g.lineTo(3, -1.15); g.lineTo(5.5, 0); g.lineTo(3, 1.15); g.lineTo(3, 0.32); g.lineTo(-5.5, 0.32); g.closePath(); g.lineJoin = 'round'; g.strokeStyle = ['', '#1c6b40', '#8f5a00', '#7f1712'][a.level]; g.lineWidth = 0.75; g.stroke(); g.fillStyle = '#fff'; g.fill(); }
  }
  /** Where each vehicle was drawn last: its road, and metres along it. */
  private placed = new Map<number, [number, number]>(); private placedAt = -99;
  /** Metres right of the middle line for a vehicle in lane `i` of `n`, always inside the road as it is drawn. */
  private inLane(p: Piece, i: number, n: number) { const half = Math.max(1.5, this.half(p) - 0.4), t = (i + 0.5) / n; return p.dir ? (t * 2 - 1) * half : t * half; }
  /** Height of a road above the ground at a place, for new and existing bridges. */
  private above(p: Piece, q: Pt) { if (p.way < 0) { const a = this.adds.find((k) => k.e.id === -p.way); return a && raised(a.e.kind) ? heightOf(a.e.kind, lineLength(a.line), this.ends(a.e))(project(a.line, q).along) : 0; } return this.solid && this.map.getZoom() >= 15 ? liftAt(this.lifted.get(p.key), q) : 0; }
  private rain(w: number, h: number, d: number) {
    const g = this.g, t = performance.now() / 1000; g.setTransform(d, 0, 0, d, 0, 0); g.strokeStyle = this.mood.hour === 'day' ? 'rgba(70,96,128,.34)' : 'rgba(205,218,255,.36)'; g.lineWidth = 1.1; g.beginPath();
    for (let i = 0; i < 240; i++) { const a = (i * 0.61803) % 1, b = (i * 0.75487) % 1, fast = 1.5 + ((i * 0.317) % 1), y = ((b + t * fast) % 1) * (h + 60) - 30, x = ((a + t * 0.05) % 1) * (w + 60) - y * 0.12, l = 9 + fast * 7; g.moveTo(x, y); g.lineTo(x - l * 0.12, y + l); } g.stroke();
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
}

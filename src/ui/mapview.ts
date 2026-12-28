import * as gl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { Protocol } from 'pmtiles';
import type { DrawPt, Edit, MapData, Pt } from '../sim/types';
import { classInfo } from '../sim/assumptions';
import { cutLine, lineLength, project, smooth } from '../sim/geo';
import type { Network, Piece } from '../sim/network';
import type { Scene } from '../sim/compare';
import { CASE, FILL as ROAD_FILL, FIRST_LABEL, mapStyle, width, CLEAN, CLEAN_CASE, CLEAN_FILL } from './style';
import type { Car, Deck, DeckLayer } from './deck';
import { tidy, type Home } from './homes';

gl.setWorkerUrl(workerUrl);
gl.addProtocol('pmtiles', new Protocol().tile);
const CAR_COLOURS = ['#33506b', '#7a4b94', '#1f7f86', '#54606b'];
const SIZE: Pt[] = [[4.4, 1.9], [7, 2.2], [11, 2.7], [9, 2.6], [2.8, 1.5], [2.1, 0.8]]; // length, width in metres
const BLUE = '#0b57ff', BAD = '#e4483d', TILT = 55, NEAR = 14.6;
const FILL: any = ['case', ['==', ['get', 'bad'], true], BAD, ROAD_FILL]; // red while something is in the way
const DECK_FILL: Record<number, string> = { 7: '#e892a2', 5: '#fcd6a4', 4: '#f7fabf', 3: '#ffffff' }, LEVEL = ['', '#2f9e5b', '#f08c00', '#d02b2b'];
type Add = Extract<Edit, { type: 'add' }>;
/** How the map looks. It never changes a test result. */
export interface Look { buildings: 'simple' | 'detailed' | 'none'; roads: 'plain' | 'map' | 'lanes' }
export interface Pin { p: Pt; icon: string; label: string }
type Feature = { type: 'Feature'; properties: Record<string, unknown>; geometry: { type: 'LineString' | 'Point' | 'Polygon'; coordinates: any } };
const collect = (features: Feature[]) => ({ type: 'FeatureCollection' as const, features }) as any;

/** The map: an open-source MapLibre base with our own changes, traffic and vehicles on top. */
export class MapView {
  readonly map: gl.Map; private over: HTMLCanvasElement; private g: CanvasRenderingContext2D; private ready: Promise<void>; private pins: gl.Marker[] = [];
  private net!: Network; private boxes: { p: Piece; box: number[] }[] = []; private shown = ''; private lens = new Map<Piece, number>(); private base = new Map<string, Piece>();
  scene: Scene | null = null; sceneNet: Network | null = null; time = 0; onTap: (p: Pt) => void = () => {};
  /** Called while a dot is dragged; `done` is true when it is let go. */
  onDrag: (i: number, p: Pt, done: boolean) => void = () => {}; onHover: (p: Pt | null, x: number, y: number) => void = () => {}; onBox: (a: Pt, b: Pt) => void = () => {};
  /** What a press on the map does: move the map, start a road when `grabs` says so, or draw a box. */
  mode: 'move' | 'build' | 'box' = 'move'; grabs: (p: Pt) => boolean = () => false; private dots: Pt[] = []; private quiet = 0;

  /** True while the map is tilted and shown in 3D. */
  solid = false; private three: Promise<{ layer: DeckLayer; heightOf: typeof import('./deck').heightOf; raised: typeof import('./deck').raised }> | null = null; private kit: Awaited<NonNullable<MapView['three']>> | null = null;
  private streams: Pt[][] = []; private adds: { e: Add; line: Pt[] }[] = []; private water: { ring: Pt[]; box: number[] }[] = []; private colours = ''; private works = 0; private gone: number[] = []; private look: Look = { buildings: 'simple', roads: 'map' }; private colour = new Map<string, any>();

  constructor(host: HTMLElement, private data: MapData, file: string) {
    const [s, w, n, e] = data.bbox, pad = 0.02;
    this.map = new gl.Map({ container: host, style: mapStyle(file), bounds: [w, s, e, n], fitBoundsOptions: { padding: 0 }, maxBounds: [w - pad, s - pad, e + pad, n + pad], maxZoom: 19.5, dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false });
    this.map.touchZoomRotate.disableRotation(); this.map.addControl(new gl.AttributionControl({ compact: false }), 'bottom-right');
    if (data.detail === 'major') this.map.jumpTo({ center: [121.045, 14.575], zoom: 11.6 }); else this.map.jumpTo({ center: [(w + e) / 2, (s + n) / 2], zoom: 14.2 });
    this.over = document.createElement('canvas'); this.over.className = 'vehicles'; host.append(this.over); this.g = this.over.getContext('2d')!;
    this.dragging();
    this.map.on('click', (ev) => { if (performance.now() > this.quiet) this.onTap(this.net.proj.to([ev.lngLat.lng, ev.lngLat.lat])); });
    this.map.on('render', () => this.vehicles()); this.map.on('moveend', () => this.near());
    this.ready = new Promise((done) => this.map.once('style.load', () => { this.layers(); done(); }));
  }
  private dragging() {
    const m = this.map, c = m.getCanvasContainer(), box = document.createElement('div'); box.className = 'marquee'; box.hidden = true; m.getContainer().append(box);
    type Drag = { how: 'dot' | 'road' | 'box' | 'pan'; i: number; from: Pt; at: Pt; moved: boolean }; let d: Drag | null = null;
    const at = (e: MouseEvent): Pt => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, ground = (q: Pt) => { const p = m.unproject(q); return this.net.proj.to([p.lng, p.lat]); };
    const dot = (q: Pt, reach: number) => { let b = -1, far = reach; this.dots.forEach((p, k) => { const o = m.project(p), e = Math.hypot(o.x - q[0], o.y - q[1]); if (e < far) { far = e; b = k; } }); return b; };
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) { d = null; box.hidden = true; m.dragPan.enable(); return; } const q = at(e), i = dot(q, e.pointerType === 'mouse' ? 13 : 24);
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
  async tilt(on: boolean, look?: Pt[]) {
    this.solid = on; await this.ready; const m = this.map, flat = m.getStyle().layers.map((l) => l.id).filter((id) => /^edits-(high|high-case)$/.test(id));
    if (look?.length) this.focus(look); else m.easeTo({ pitch: on ? TILT : 0, duration: 900 });
    if (on) {
      if (!m.getLayer('doomed-3d')) m.addLayer({ id: 'doomed-3d', type: 'fill-extrusion', source: 'doomed', paint: { 'fill-extrusion-color': BAD, 'fill-extrusion-height': 9 } }, FIRST_LABEL);
      this.three ??= import('./deck').then(({ DeckLayer, heightOf, raised }) => { const layer = new DeckLayer(); m.addLayer(layer, FIRST_LABEL); layer.load(new URL('./', location.href.split('#')[0]).href).catch((e) => console.warn('3D vehicles could not be loaded', e)); this.kit = { layer, heightOf, raised }; layer.locate(this.net.proj.from); return this.kit; });
      await this.three; if (!this.solid) return;
    }
    if (this.kit) m.setLayoutProperty('decks', 'visibility', on ? 'visible' : 'none'); if (m.getLayer('doomed-3d')) m.setLayoutProperty('doomed-3d', 'visibility', on ? 'visible' : 'none'); this.houses();
    for (const id of flat) m.setLayerZoomRange(id, 0, on ? NEAR : 24); m.setFilter('edits-glow', ['all', ['has', 'part'], ['in', ['get', 'part'], ['literal', ['all', 'changed']]], ...(on ? [['!', ['get', 'high']]] : [])] as any); this.colours = ''; this.raise();
  }
  /** Changes how buildings and roads are drawn. */
  async dress(look: Look) {
    this.look = { ...look }; await this.ready; const m = this.map, full = JSON.stringify(ROAD_FILL), mine = JSON.stringify(FILL), edge = JSON.stringify(CASE);
    for (const l of m.getStyle().layers) {
      if (l.type !== 'line') continue; const was = this.colour.get(l.id) ?? l.paint?.['line-color'], k = JSON.stringify(was); if (k !== full && k !== mine && k !== edge) continue; this.colour.set(l.id, was);
      m.setPaintProperty(l.id, 'line-color', look.roads !== 'plain' ? was : k === edge ? CLEAN_CASE : k === full ? CLEAN_FILL : ['case', ['==', ['get', 'bad'], true], BAD, CLEAN_FILL]);
    }
    for (const [id, paint] of Object.entries(CLEAN)) if (m.getLayer(id)) for (const [k, v] of Object.entries(paint)) { const key = `${id} ${k}`; if (!this.first.has(key)) this.first.set(key, m.getPaintProperty(id, k as any)); m.setPaintProperty(id, k as any, (look.roads === 'plain' ? v : this.first.get(key)) as any); }
    m.setLayoutProperty('road-names', 'text-size', ['interpolate', ['linear'], ['zoom'], 12, look.roads === 'plain' ? 11 : 10, 17, look.roads === 'plain' ? 15 : 13]);
    if (!m.getLayer('middle')) m.addLayer({ id: 'middle', type: 'line', source: 'map', 'source-layer': 'roads', minzoom: 15.2, filter: ['all', ['!', ['has', 'oneway']], ['!', ['has', 'wip']], ['!', ['has', 'tunnel']], ['>=', ['get', 'rank'], 2]], paint: { 'line-color': '#8a7a5c', 'line-width': ['interpolate', ['linear'], ['zoom'], 15.2, 0.6, 18, 2], 'line-dasharray': [6, 5] } } as any, 'veil');
    m.setLayoutProperty('middle', 'visibility', look.roads === 'lanes' ? 'visible' : 'none'); this.colours = ''; this.houses(); this.raise();
  }
  /** Paint as the style file has it, kept so the full-colour look can come back. */
  private first = new Map<string, unknown>();
  private town: Home[] | null = null;
  /** The simple look: works out the tidy buildings once, then shows them. */
  private settle() {
    if (this.town || !this.data.buildings.length) return; this.town = tidy(this.data.buildings.map((b) => b.map(this.net.proj.to)));
    this.put('blocks', this.town.map((h) => ({ type: 'Feature', id: h.id, properties: { small: h.small }, geometry: { type: 'Polygon', coordinates: [[...h.ring, h.ring[0]].map(this.net.proj.from)] } })));
  }
  private near = () => {
    if (!this.kit) return; const m = this.map, on = this.solid && this.look.buildings === 'simple' && !!this.town && m.getZoom() >= 15; if (!on) { this.kit.layer.homes([], [0, 0]); return; }
    const c = m.getCenter(), mid = this.net.proj.to([c.lng, c.lat]), out = new Set(this.gone), w = m.getContainer().clientWidth, reach = Math.min(2600, (w / this.metre) * 1.15), list = this.town!.filter((h) => h.small && Math.abs(h.x - mid[0]) < reach && Math.abs(h.y - mid[1]) < reach && !out.has(h.id)); this.kit.layer.locate(this.net.proj.from); this.kit.layer.homes(list, mid);
  };
  private houses() {
    this.map.setLight({ anchor: 'viewport', color: '#fff', intensity: this.look.buildings === 'simple' ? 0.28 : 0.4, position: [1.15, 210, 30] });
    if (this.look.buildings === 'simple') this.settle(); this.near();
    const m = this.map, { buildings } = this.look, own = this.data.buildings.length > 0, show = (id: string, on: boolean) => m.getLayer(id) && m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    if (buildings === 'detailed' && this.solid && own && !m.getSource('houses')) {
      // The map has no real building heights, so every building gets the same low height.
      m.addSource('houses', { type: 'geojson', data: { type: 'FeatureCollection', features: this.data.buildings.map((r, id) => ({ type: 'Feature', id, properties: {}, geometry: { type: 'Polygon', coordinates: [[...r, r[0]]] } })) } as any, tolerance: 0.2 });
      m.addLayer({ id: 'houses', type: 'fill-extrusion', source: 'houses', minzoom: 14.8, paint: { 'fill-extrusion-color': '#ddd5cd', 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14.8, 0, 15.5, 7], 'fill-extrusion-vertical-gradient': true } }, 'doomed-3d'); this.sweep();
    }
    show('houses', buildings === 'detailed' && this.solid); show('buildings', buildings === 'detailed' || (buildings === 'simple' && !own)); m.setPaintProperty('buildings', 'fill-outline-color', buildings === 'detailed' ? '#bfb1a5' : '#e3dcd3'); m.setPaintProperty('buildings', 'fill-color', buildings === 'detailed' ? '#d9d0c9' : '#e3dcd3');
    show('blocks', buildings === 'simple'); show('blocks-3d', buildings === 'simple' && this.solid);
  }
  /** Cleared buildings disappear from the 3D view too. */
  private sweep() {
    const left: any = ['!', ['in', ['id'], ['literal', this.gone]]]; if (this.map.getLayer('houses')) this.map.setFilter('houses', this.gone.length ? left : null);
    if (this.map.getLayer('blocks')) { this.map.setFilter('blocks', this.gone.length ? left : null); this.map.setFilter('blocks-3d', ['all', ['!', ['get', 'small']], left]); } this.near();
  }
  /** Whether a line crosses a river or canal. */
  wet(line: Pt[]) { return line.some((p, i) => this.overWater(p) || (i > 0 && this.overWater([(p[0] + line[i - 1][0]) / 2, (p[1] + line[i - 1][1]) / 2]))); }
  private overWater = (p: Pt) => this.streams.some((l) => project(l, p).away < 14) || this.water.some(({ ring, box: b }) => {
    if (p[0] < b[0] || p[1] < b[1] || p[0] > b[2] || p[1] > b[3]) return false; let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > p[1]) !== (ring[j][1] > p[1]) && p[0] < ((ring[j][0] - ring[i][0]) * (p[1] - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) inside = !inside; return inside;
  });
  private ends(e: Add): [boolean, boolean] { const on = (d: DrawPt) => !!(d.on && (this.base.get(d.on)?.bridge || this.adds.some((q) => d.on!.startsWith(`n${q.e.id}:`) && q.e.kind === 'skyway'))); return [on(e.pts[0]), on(e.pts[e.pts.length - 1])]; }
  /** Builds the raised roads in 3D, coloured by traffic when a result is shown. */
  private raise() {
    if (!this.solid || !this.kit) return; const { layer, raised } = this.kit, sc = this.scene, worst = new Map<number, number>();
    if (sc) { const L = sc.links.length, bin = Math.min(sc.bins - 1, Math.floor(this.time / 300)); for (let i = 0; i < L; i++) { const w = -this.sceneNet!.pieces[sc.links[i].piece].way; if (w > 0) worst.set(Math.floor(w), Math.max(worst.get(Math.floor(w)) ?? 0, sc.level[bin * L + i])); } }
    const list: Deck[] = this.adds.filter((q) => raised(q.e.kind)).map(({ e, line }) => ({ id: e.id, kind: e.kind, line, lanes: e.lanes, high: this.ends(e), wet: this.overWater, colour: LEVEL[worst.get(e.id) ?? 0] || (e.kind === 'path' ? '#f3b1a8' : this.look.roads === 'plain' ? (this.rank(e) >= 7 ? '#5d6b7e' : this.rank(e) >= 5 ? '#98a5b3' : '#b1bcc7') : DECK_FILL[this.rank(e)]) }));
    const key = JSON.stringify(list.map((d) => [d.id, d.kind, d.line[0], d.line.length, d.line[d.line.length - 1], d.lanes, d.colour])); if (key === this.colours) return; this.colours = key; layer.set(list, this.net.proj.from);
  }
  /** Plays the building works for one new road: piers, then the deck from both ends, then the arch. */
  construct(e: Add) {
    cancelAnimationFrame(this.works); const hit = this.adds.find((q) => q.e.id === e.id); if (!hit || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const total = lineLength(hit.line), t0 = performance.now(), long = 1800 + Math.min(2200, total); let drawn = -1;
    const others = this.fixed.filter((f) => f.properties.id !== e.id), step = (now: number) => {
      const k = Math.min(1, (now - t0) / long); if (this.kit && this.solid) this.kit.layer.grow(e.id, k);
      const n = Math.floor(k * 24); if (n !== drawn || k === 1) { drawn = n; const part = cutLine(hit.line, Math.max(1, total * k))[0]; this.put('edits', k === 1 ? this.fixed : [...others, ...this.road(e, part).map((f) => ({ ...f, properties: { ...f.properties, name: 'Building…' } }))]); }
      if (k < 1) this.works = requestAnimationFrame(step);
    }; this.works = requestAnimationFrame(step);
  }
  private fixed: Feature[] = [];
  cursor(c: string) { this.map.getCanvas().style.cursor = c; }
  remove() { cancelAnimationFrame(this.works); this.pins.forEach((p) => p.remove()); this.map.remove(); }
  redraw() { this.traffic(); this.raise(); this.vehicles(); if (this.kit && this.solid && this.scene) this.map.triggerRepaint(); }
  private get metre() { const c = this.map.getCenter(); return (512 * 2 ** this.map.getZoom()) / (40075016 * Math.cos((c.lat * Math.PI) / 180)); }

  private layers() {
    const m = this.map, src = (id: string) => m.addSource(id, { type: 'geojson', data: collect([]) }), z = (a: number, b: number, c: number): any => ['interpolate', ['exponential', 1.4], ['zoom'], 11, a, 15, b, 18, c];
    ['traffic', 'edits', 'picked', 'sketch', 'alerts', 'doomed', 'cleared', 'blocks'].forEach(src);
    m.addLayer({ id: 'blocks', type: 'fill', source: 'blocks', minzoom: 14, paint: { 'fill-color': '#ddd4c9', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.45, 15.2, 1] } }, 'tunnel-case');
    m.addLayer({ id: 'cleared', type: 'fill', source: 'cleared', paint: { 'fill-color': '#e9e2d3', 'fill-outline-color': '#e9e2d3' } }, 'tunnel-case');
    m.addLayer({ id: 'cleared-edge', type: 'line', source: 'cleared', minzoom: 14.5, paint: { 'line-color': '#b9a98c', 'line-width': 1, 'line-dasharray': [2, 2] } }, 'tunnel-case');
    m.addLayer({ id: 'doomed', type: 'fill', source: 'doomed', paint: { 'fill-color': '#d02b2b', 'fill-opacity': 0.75, 'fill-outline-color': '#7d1712' } }, FIRST_LABEL);
    const line = (id: string, source: string, filter: any, paint: any, layout: any = {}) => m.addLayer({ id, type: 'line', source, ...(filter ? { filter } : {}), layout: { 'line-cap': 'round', 'line-join': 'round', ...layout }, paint } as any, FIRST_LABEL);
    const off: any = ['interpolate', ['linear'], ['zoom'], 11, 0, 13, ['*', ['get', 'side'], 1.8], 16, ['*', ['get', 'side'], 5]];
    // Slow is dashed and jammed is thick, so colour is never the only sign.
    line('t1', 'traffic', ['==', ['get', 'level'], 1], { 'line-color': '#2f9e5b', 'line-width': z(1, 2.4, 5), 'line-offset': off, 'line-opacity': 0.5 });
    line('t2', 'traffic', ['==', ['get', 'level'], 2], { 'line-color': '#f08c00', 'line-width': z(2, 4.5, 8), 'line-offset': off, 'line-dasharray': [2.2, 1.2] }, { 'line-cap': 'butt' });
    line('t3', 'traffic', ['==', ['get', 'level'], 3], { 'line-color': '#d02b2b', 'line-width': z(3, 7, 12), 'line-offset': off });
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
      add('path-case', 'veil', [part('all'), path], { 'line-color': '#444', 'line-width': z(4.5, 7, 13) }); add('path-bed', 'veil', [part('all'), path], { 'line-color': '#fff', 'line-width': z(3, 5, 10) }, 'round'); add('path', 'veil', [part('all'), path], { 'line-color': '#fa8072', 'line-width': z(1.4, 2.2, 4), 'line-dasharray': [2, 1.4] });
      if (s === 'edits') m.addLayer({ id: `${s}-name`, type: 'symbol', source: s, filter: ['==', ['get', 'part'], 'all'], layout: { 'symbol-placement': 'line-center', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 17, 14], 'text-max-angle': 60, 'text-allow-overlap': true }, paint: { 'text-color': '#0a3fb8', 'text-halo-color': '#fff', 'text-halo-width': 2 } });
    }
    line('closed', 'edits', ['==', ['get', 'as'], 'closed'], { 'line-color': '#b3261e', 'line-width': z(3, 7, 13), 'line-dasharray': [0.6, 0.7] }, { 'line-cap': 'butt' });
    line('picked', 'picked', null, { 'line-color': BLUE, 'line-opacity': 0.5, 'line-width': z(7, 14, 26) });
    m.addLayer({ id: 'arrows', type: 'symbol', source: 'edits', minzoom: 12.5, filter: ['all', ['has', 'dir'], ['!=', ['get', 'part'], 'end'], ['!=', ['get', 'part'], 'mid']], layout: { 'symbol-placement': 'line', 'symbol-spacing': 60, 'text-field': '→', 'text-font': ['Noto Sans Medium'], 'text-size': 18, 'text-keep-upright': false, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#fff', 'text-halo-color': BLUE, 'text-halo-width': 1.5 } });
    m.addLayer({ id: 'blocks-3d', type: 'fill-extrusion', source: 'blocks', minzoom: 14.6, filter: ['!', ['get', 'small']], layout: { visibility: 'none' }, paint: { 'fill-extrusion-color': '#ece6de', 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14.6, 0, 15.2, 9], 'fill-extrusion-vertical-gradient': false } }, FIRST_LABEL);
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
    const props = { id: e.id, bad, rank: this.rank(e), link: e.kind === 'ramp', high, under: e.kind === 'tunnel', path: e.kind === 'path', name: `New ${e.kind === 'path' ? 'walk + bike bridge' : e.kind}`, ...(e.oneway ? { dir: 1 } : {}) };
    const f = (l: Pt[], part: string, more = {}): Feature => ({ type: 'Feature', properties: { ...props, part, onto: false, ...more }, geometry: { type: 'LineString', coordinates: l.map(net.proj.from) } }), trim = Math.min(total * 0.3, 22), out = [f(line, 'all')];
    const [a, rest] = cutLine(line, trim), [mid, b] = cutLine(rest, total - 2 * trim); out.push(f(a, 'end', { onto: !!onto[0]?.bridge }), f(mid, 'mid'), f(b, 'end', { onto: !!onto[1]?.bridge })); return out;
  }
  /** `touched` are existing roads the idea changes. */
  setNet(net: Network, touched: Set<string> = new Set(), edits: Edit[] = []) {
    this.net = net; this.lens = new Map(net.pieces.map((p) => [p, lineLength(p.line)])); for (const p of net.pieces) if (!p.isNew) this.base.set(p.key, p);
    this.boxes = net.pieces.map((p) => ({ p, box: [Math.min(...p.line.map((q) => q[0])), Math.min(...p.line.map((q) => q[1])), Math.max(...p.line.map((q) => q[0])), Math.max(...p.line.map((q) => q[1]))] }));
    if (!this.streams.length) this.streams = (this.data.rivers ?? []).map((l) => l.map(net.proj.to)); if (!this.water.length) this.water = this.data.water.map((r) => { const ring = r.map(net.proj.to), xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]); return { ring, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }; });
    cancelAnimationFrame(this.works); this.adds = edits.flatMap((e) => { if (e.type !== 'add') return []; const l = e.pts.map((d) => net.proj.to(d.p)); return [{ e, line: e.curve ? smooth(l) : l }]; });
    this.fixed = [
      ...this.adds.flatMap(({ e, line }) => this.road(e, line)),
      ...net.pieces.flatMap((p) => { const as = p.closed ? 'closed' : p.isNew ? (/^[ju]/.test(p.key) ? 'link' : '') : touched.has(p.key) ? 'changed' : ''; return !as ? [] : [this.line(p, as === 'link' ? { part: 'link', rank: 4, link: true, onto: p.bridge, high: false, path: false, under: false } : as === 'changed' ? { part: 'changed', rank: Math.max(Math.floor(classInfo(p.cls).rank + 0.5), p.lanes >= (p.dir ? 2 : 4) ? 4 : 0), link: p.cls.endsWith('_link'), onto: false, high: false, path: false, under: p.bridge || p.tunnel, ...(p.dir ? { dir: 1 } : {}) } : { as }, p.dir < 0)]; }),
    ]; this.put('edits', this.fixed); this.raise();
  }
  pick(set: Iterable<Piece>) { this.put('picked', [...set].map((p) => this.line(p, {}))); }
  /** Preview of the road being drawn, looking just as it will when built, with dots to drag. */
  sketch(pts: DrawPt[], grab: DrawPt[] = pts, road?: Add, bad = false) {
    this.dots = grab.map((d) => d.p);
    this.put('sketch', [...(road ? this.road(road, smooth(road.pts.map((d) => this.net.proj.to(d.p))), bad) : []), ...pts.map((d, i) => ({ type: 'Feature' as const, properties: { on: !!d.on, end: i === 0 || i === pts.length - 1 }, geometry: { type: 'Point' as const, coordinates: d.p } }))]);
  }
  /** Buildings in the way (red), and ground already cleared. Both in metres. */
  doomed(shapes: Pt[][]) { this.fill('doomed', shapes); }
  cleared(ids: number[], shapes: Pt[][]) { if (ids.length === this.gone.length && ids.every((k, i) => k === this.gone[i])) return; this.gone = ids; this.sweep(); this.fill('cleared', shapes); }
  private fill(id: string, shapes: Pt[][]) { this.put(id, shapes.map((s) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...s, s[0]].map(this.net.proj.from)] } }))); }
  get zoom() { return this.map.getZoom(); }
  zoomTo(p: Pt) { this.map.easeTo({ center: this.net.proj.from(p), zoom: 14.6, duration: 500 }); }
  alerts(pts: Pt[]) { this.put('alerts', pts.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: this.net.proj.from(p) } }))); }
  setPins(list: Pin[]) {
    this.pins.forEach((p) => p.remove());
    this.pins = list.map((q) => { const e = document.createElement('div'); e.className = 'pin'; e.innerHTML = q.icon; e.setAttribute('role', 'img'); e.setAttribute('aria-label', q.label); return new gl.Marker({ element: e }).setLngLat(q.p).addTo(this.map); });
  }
  focus(pts: Pt[], bottom = 40) {
    if (!pts.length) return; const b = new gl.LngLatBounds(); pts.forEach((p) => b.extend(this.net.proj.from(p))); this.map.fitBounds(b, { padding: { top: 90, left: 50, right: 50, bottom }, maxZoom: 16.6, pitch: this.solid ? TILT : 0, duration: 900 });
  }
  /** Closest road to a tap, within a finger's width. */
  hit(at: Pt, ok: (p: Piece) => boolean) {
    const reach = 22 / this.metre; let best: { piece: Piece; at: Pt; score: number } | null = null;
    for (const { p, box } of this.boxes) {
      if (at[0] < box[0] - reach || at[0] > box[2] + reach || at[1] < box[1] - reach || at[1] > box[3] + reach || !ok(p)) continue;
      const r = project(p.line, at); if (r.away > reach) continue;
      const score = r.away - classInfo(p.cls).rank * reach * 0.06 - (p.isNew ? reach * 0.3 : 0); if (!best || score < best.score) best = { piece: p, at: r.at, score };
    }
    return best;
  }
  setScene(scene: Scene | null, net: Network | null) {
    this.scene = scene; this.sceneNet = net; this.shown = '';
    this.ready.then(() => { this.map.setLayoutProperty('veil', 'visibility', scene ? 'visible' : 'none'); if (!scene) this.put('traffic', []); this.redraw(); });
  }
  private traffic() {
    const sc = this.scene; if (!sc) return;
    const L = sc.links.length, bin = Math.min(sc.bins - 1, Math.floor(this.time / 300)), key = `${bin}`; if (key === this.shown) return; this.shown = key;
    const out: Feature[] = [];
    for (let i = 0; i < L; i++) { const level = sc.level[bin * L + i]; if (!level) continue; const l = sc.links[i], p = this.sceneNet!.pieces[l.piece]; out.push(this.line(p, { level, side: p.dir ? 0 : 1 }, l.back)); }
    this.put('traffic', out);
  }
  private vehicles() {
    const c = this.over, r = this.map.getContainer(), d = Math.min(2, devicePixelRatio || 1), w = r.clientWidth, h = r.clientHeight, g = this.g;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); const sc = this.scene; if (!sc) { this.kit?.layer.cars([], [0, 0]); return; }
    const net = this.sceneNet!, k = this.metre, near = k > 0.95, t = this.time, lean = (this.map.getPitch() * Math.PI) / 180, squash = Math.cos(lean), kit = this.solid && this.map.getZoom() >= NEAR ? this.kit : null;
    const lifts = new Map(kit ? this.adds.filter((q) => kit.raised(q.e.kind)).map((q) => [q.e.id, { line: q.line, up: kit.heightOf(q.e.kind, lineLength(q.line), this.ends(q.e)) }]) : []);
    const full = !!kit && this.map.getZoom() >= 15.4, cars: Car[] = [], size = Math.min(2.8, Math.max(1.4, 2.4 / k));
    sc.moving.forEach((m, i) => {
      const at = m.at, last = at.length - 1; if (!at[last] || t < at[0] || t >= at[last]) return;
      let lo = 0, hi = last; while (hi - lo > 1) { const q = (lo + hi) >> 1; if (at[q] <= t) lo = q; else hi = q; }
      const l = sc.links[m.path[lo]], p = net.pieces[l.piece], len = this.lens.get(p) ?? lineLength(p.line), s = Math.max(0, Math.min(1, (t - at[lo]) / Math.max(1, at[lo + 1] - at[lo]))) * len, along = l.back ? len - s : s;
      const a = this.map.project(net.proj.from(cutLine(p.line, Math.max(0, along - 1.5))[2])); if (a.x < -30 || a.y < -30 || a.x > w + 30 || a.y > h + 30) return;
      const b = this.map.project(net.proj.from(cutLine(p.line, Math.min(len, along + 1.5))[2])), ang = Math.atan2((b.y - a.y) / squash, b.x - a.x) + (l.back ? Math.PI : 0), up = p.way < 0 ? lifts.get(-p.way) : undefined, x = (a.x + b.x) / 2, y = (a.y + b.y) / 2 - (up ? up.up(project(up.line, cutLine(p.line, along)[2]).along) * k * Math.sin(lean) : 0);
      if (full) {
        const [q, r] = [cutLine(p.line, Math.max(0, along - 1.5))[2], cutLine(p.line, Math.min(len, along + 1.5))[2]], turn = Math.atan2(r[1] - q[1], r[0] - q[0]) + (l.back ? Math.PI : 0), n = Math.max(1, Math.round(p.dir ? p.lanes : p.lanes / 2)), off = (p.dir ? ((i % n) - (n - 1) / 2) * 3 : 1.6 + (i % n) * 3) * Math.min(1.3, size);
        cars.push({ model: m.v === 0 ? (i % 9 === 0 ? 3 : i % 3) : 3 + m.v, x: (q[0] + r[0]) / 2 + Math.sin(turn) * off, y: (q[1] + r[1]) / 2 - Math.cos(turn) * off, z: up ? up.up(project(up.line, cutLine(p.line, along)[2]).along) : 0, turn, size }); return;
      }
      if (!near) { g.setTransform(d, 0, 0, d, 0, 0); g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fillStyle = m.v === 1 ? '#c98a00' : '#1f2d3a'; g.fill(); g.lineWidth = 0.8; g.strokeStyle = '#fff'; g.stroke(); return; }
      const lanes = Math.max(1, Math.round(p.dir ? p.lanes : p.lanes / 2)), side = p.dir ? ((i % lanes) - (lanes - 1) / 2) * 3 : 1.6 + (i % lanes) * 3, z = Math.max(1, 1.9 / k) * k * d;
      g.setTransform(d, 0, 0, d, 0, 0); g.translate(x - Math.sin(ang) * side * k, y + Math.cos(ang) * side * k * squash); g.scale(1, squash); g.rotate(ang); g.scale(z / d, z / d); this.vehicle(m.v, i);
    });
    const mid = this.map.getCenter(); if (kit || this.kit) this.kit!.layer.cars(cars, net.proj.to([mid.lng, mid.lat]));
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

import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
// Colours come from OpenStreetMap Carto, the standard openstreetmap.org style (CC0, public domain).
type E = ExpressionSpecification;
const LAND = '#f2efe9', WATER = '#aad3df';
const byRank = (c: Record<number, string>, other: string): E => ['match', ['get', 'rank'], ...Object.entries(c).flatMap(([k, v]) => [+k, v]), other] as unknown as E;
export const FILL = byRank({ 7: '#e892a2', 6: '#f9b29c', 5: '#fcd6a4', 4: '#f7fabf', 3: '#ffffff', 2: '#ffffff', 1: '#ffffff' }, '#ffffff');
export const CASE = byRank({ 7: '#dc2a67', 6: '#c84e2f', 5: '#a06b00', 4: '#707d05', 3: '#8f8f8f' }, '#bbbbbb');
/** The clean look, like an architect's site plan: warm white ground, white streets with a fine edge, and cooler, deeper blue-greys for bigger roads. Our own colours. */
export const CLEAN_FILL = byRank({ 7: '#8797ad', 6: '#a7b4c5', 5: '#c6d0da', 4: '#dde3e9', 3: '#ffffff', 2: '#ffffff' }, '#ffffff'), CLEAN_CASE = '#c2c8cd';
export const CLEAN: Record<string, Record<string, unknown>> = {
  ground: { 'background-color': '#f1f0ec' }, land: { 'fill-color': ['match', ['get', 'kind'], ['park', 'green', 'wood', 'pitch'], '#d5dfcd', ['campus', 'hospital', 'shops', 'industry', 'airport', 'sand'], '#e9e8e3', '#f1f0ec'] },
  water: { 'fill-color': '#b4cdd8' }, streams: { 'line-color': '#b4cdd8' }, paths: { 'line-color': '#c9c2b4' }, veil: { 'background-color': '#f1f0ec' },
  'road-names': { 'text-color': '#414a54' }, 'water-names': { 'text-color': '#2f7fa6' }, spots: { 'text-color': ['match', ['get', 'kind'], 'park', '#4d8453', 'hospital', '#b4483f', '#7d8790'] }, districts: { 'text-color': '#75828f' }, cities: { 'text-color': '#38566f' },
  blocks: { 'fill-color': '#e0ded9' }, 'blocks-3d': { 'fill-extrusion-color': '#eef0f0' },
};
/** The top view: colours as seen from the air. Drawn by us from the map, not taken from any photo. */
export const AIR_FILL = byRank({ 7: '#6a6d71', 6: '#707377', 5: '#777a7d', 4: '#7f8184', 3: '#8a8b8c', 2: '#949491' }, '#9d9b95'), AIR_CASE = '#b3ada0';
export const AIR: Record<string, Record<string, unknown>> = {
  ground: { 'background-color': '#aeaa98' }, land: { 'fill-color': ['match', ['get', 'kind'], ['park', 'green'], '#7f9465', 'wood', '#5f7a4f', 'pitch', '#7fa066', 'sand', '#d2c39b', ['campus', 'hospital', 'shops', 'industry', 'airport'], '#b5b0a2', '#aeaa98'] },
  water: { 'fill-color': '#5d7a72' }, streams: { 'line-color': '#5d7a72' }, paths: { 'line-color': '#c8bfa8' }, veil: { 'background-color': '#8f8d82' }, blocks: { 'fill-color': '#a39e91' }, 'near-lane': { 'line-color': '#e9e7df' },
};
/** Road width in pixels by zoom, one value per rank; `add` widens it for the outline. */
export const width = (add = 0): E => {
  const at = (w: number[]) => { const m = byRank(Object.fromEntries(w.map((v, i) => [7 - i, v as unknown as string])), w[6] as unknown as string) as unknown as E; return ['+', add, ['*', m, ['case', ['==', ['get', 'link'], true], 0.6, 1]]] as unknown as E; };
  return ['interpolate', ['exponential', 1.4], ['zoom'], 8, at([1.2, 0.9, 0.5, 0.3, 0.2, 0.1, 0.1]), 11, at([3, 2.6, 2, 1.4, 0.8, 0.4, 0.2]), 13, at([5.5, 5, 4.5, 4, 3, 1.4, 0.8]), 15, at([10, 9, 9, 8, 7, 4.5, 2.5]), 17, at([20, 18, 18, 17, 15, 11, 6]), 19, at([44, 40, 40, 36, 32, 26, 14])] as unknown as E;
};
const text = (o: object) => ({ 'text-font': ['Noto Sans Regular'], 'text-field': ['get', 'name'], ...o }) as any;
const halo = (c: string, w = 1.6) => ({ 'text-color': c, 'text-halo-color': 'rgba(255,255,255,.85)', 'text-halo-width': w }) as any;

export function mapStyle(file: string): StyleSpecification {
  const base = new URL('./', location.href.split('#')[0]).href, src = 'map';
  const road = (id: string, filter: any, casing: boolean, extra: any = {}): LayerSpecification => ({ id, type: 'line', source: src, 'source-layer': 'roads', filter, minzoom: casing ? 11 : 7,
    layout: { 'line-cap': extra.butt ? 'butt' : 'round', 'line-join': 'round', 'line-sort-key': ['get', 'rank'] }, paint: { 'line-color': casing ? (extra.dark ? '#444' : CASE) : extra.white ? '#fff' : FILL, 'line-width': width(casing ? (extra.dark ? 3 : 1.6) : 0), ...(extra.dash ? { 'line-dasharray': extra.dash } : {}), ...(extra.fade ? { 'line-opacity': extra.fade } : {}) } });
  const open = ['!', ['has', 'wip']], ground = ['all', open, ['!', ['has', 'bridge']], ['!', ['has', 'tunnel']]], bridge = ['all', open, ['has', 'bridge']], tunnel = ['all', open, ['has', 'tunnel']];
  return {
    version: 8, glyphs: `${base}fonts/{fontstack}/{range}.pbf`,
    sources: { [src]: { type: 'vector', url: `pmtiles://${base}map/${file}.pmtiles`, attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>' } },
    layers: [
      { id: 'ground', type: 'background', paint: { 'background-color': LAND } },
      { id: 'land', type: 'fill', source: src, 'source-layer': 'land', paint: { 'fill-color': ['match', ['get', 'kind'], 'park', '#c8facc', 'green', '#cdebb0', 'wood', '#add19e', 'pitch', '#88e0be', 'sand', '#f5e9c6', 'campus', '#ffffe5', 'hospital', '#ffffe5', 'shops', '#ffd6d1', 'industry', '#ebdbe8', 'airport', '#dadae0', LAND], 'fill-opacity': ['match', ['get', 'kind'], ['shops', 'industry'], 0.55, 0.9] } },
      { id: 'streams', type: 'line', source: src, 'source-layer': 'streams', paint: { 'line-color': WATER, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 14, 2, 17, 5] } },
      { id: 'water', type: 'fill', source: src, 'source-layer': 'water', paint: { 'fill-color': WATER } },
      { id: 'buildings', type: 'fill', source: src, 'source-layer': 'buildings', minzoom: 14, paint: { 'fill-color': '#d9d0c9', 'fill-outline-color': '#bfb1a5', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.4, 15.5, 1] } },
      road('tunnel-case', tunnel, true, { dash: [2, 1.5], butt: true }), road('tunnel', tunnel, false, { fade: 0.55 }),
      { id: 'paths', type: 'line', source: src, 'source-layer': 'paths', minzoom: 14.5, paint: { 'line-color': '#fa8072', 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 0.9, 18, 2], 'line-dasharray': [2, 2] } },
      road('road-case', ground, true), road('road', ground, false),
      // Under construction: dashes in the road's colour, as on openstreetmap.org.
      road('wip-bed', ['has', 'wip'], false, { butt: true, white: true }), road('wip', ['has', 'wip'], false, { butt: true, dash: [1.4, 1] }),
      { id: 'rail', type: 'line', source: src, 'source-layer': 'rail', paint: { 'line-color': '#707070', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 16, 3] } },
      { id: 'rail-dash', type: 'line', source: src, 'source-layer': 'rail', minzoom: 13, paint: { 'line-color': '#fff', 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.6, 16, 1.6], 'line-dasharray': [5, 5] } },
      road('bridge-case', bridge, true, { dark: true, butt: true }), road('bridge', bridge, false),
      // Hidden until a result is shown; then it calms the map so traffic colours stand out.
      { id: 'veil', type: 'background', layout: { visibility: 'none' }, paint: { 'background-color': '#f4f2ed', 'background-opacity': 0.68 } },
      { id: 'oneway', type: 'symbol', source: src, 'source-layer': 'roads', minzoom: 15.5, filter: ['has', 'oneway'], layout: text({ 'symbol-placement': 'line', 'symbol-spacing': 130, 'text-field': '→', 'text-size': 15, 'text-keep-upright': false, 'text-font': ['Noto Sans Medium'], 'text-allow-overlap': true }), paint: { 'text-color': '#6b6b7a' } },
      { id: 'road-names', type: 'symbol', source: src, 'source-layer': 'roads', minzoom: 11.5, filter: ['all', ['has', 'name'], ['any', ['>=', ['get', 'rank'], 5], ['all', ['>=', ['zoom'], 13], ['>=', ['get', 'rank'], 3]], ['>=', ['zoom'], 15.2]]] as any,
        layout: text({ 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 17, 13], 'symbol-sort-key': ['-', ['get', 'rank']], 'text-max-angle': 30, 'text-padding': 6 }), paint: halo('#333') },
      { id: 'water-names', type: 'symbol', source: src, 'source-layer': 'streams', minzoom: 12, filter: ['all', ['has', 'name'], ['==', ['get', 'kind'], 'river']], layout: text({ 'symbol-placement': 'line', 'text-size': 11.5, 'text-letter-spacing': 0.08 }), paint: halo('#4d80b3') },
      { id: 'spots', type: 'symbol', source: src, 'source-layer': 'spots', minzoom: 12.5, layout: text({ 'text-size': 11, 'text-max-width': 8, 'symbol-sort-key': ['-', ['get', 'size']], 'text-padding': 8 }),
        paint: { ...halo('#555'), 'text-color': ['match', ['get', 'kind'], 'park', '#2f7a35', 'hospital', '#bf0000', 'station', '#7981b0', 'shops', '#ac39ac', 'airport', '#8461c4', '#6b5a2a'] } },
      { id: 'districts', type: 'symbol', source: src, 'source-layer': 'places', minzoom: 11, maxzoom: 15.5, filter: ['!', ['in', ['get', 'kind'], ['literal', ['locality', 'region']]]], layout: text({ 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 10.5, 15, 13], 'text-max-width': 7, 'text-padding': 14, 'symbol-sort-key': ['match', ['get', 'kind'], 'macrohood', 0, 'neighborhood', 1, 2] }), paint: halo('#777') },
      { id: 'cities', type: 'symbol', source: src, 'source-layer': 'places', maxzoom: 14, filter: ['all', ['==', ['get', 'kind'], 'locality'], ['!', ['in', 'Boundary', ['get', 'name']]]], layout: text({ 'text-font': ['Noto Sans Medium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 9, 12, 13, 17], 'text-max-width': 7, 'text-padding': 10 }), paint: halo('#222', 2) },
    ],
  };
}
export const FIRST_LABEL = 'oneway';

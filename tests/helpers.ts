import type { MapData, MapRoad, Pt } from '../src/sim/types';
/** Made-up test roads on a metre grid. Never shipped as map data. */
export const at = (x: number, y: number): Pt => [121 + x / (111320 * Math.cos((14 * Math.PI) / 180)), 14 + y / 110574];
export function fakeMap(roads: { id: number; pts: [number, number][]; name?: string; cls?: string; oneway?: number; lanes?: number; bridge?: boolean }[], half = 2000): MapData {
  const nodes: Pt[] = [], idx = new Map<string, number>();
  const id = (p: [number, number], own: string) => { const k = `${p}${own}`; if (!idx.has(k)) idx.set(k, nodes.push(at(...p)) - 1); return idx.get(k)!; };
  const list: MapRoad[] = roads.map((r) => ({ id: r.id, name: r.name ?? null, ref: null, class: r.cls ?? 'secondary', oneway: r.oneway ?? 0, lanes: r.lanes ?? 2, speed: 40,
    bridge: !!r.bridge, tunnel: false, layer: r.bridge ? 1 : 0, access: null, foot: null, bicycle: null, nodes: r.pts.map((p) => id(p, '')) }));
  const [w, s] = at(-half, -half), [e, n] = at(half, half);
  return { version: 1, id: 'fake', name: 'Fake', bbox: [s, w, n, e], detail: 'full', attribution: '', osmTimestamp: null, nodes, signals: [], roads: list, restrictions: [], buildings: [], water: [], zones: [] };
}

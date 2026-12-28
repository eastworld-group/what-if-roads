import type { MapData } from './sim/types';
/** Jeepney (0) and bus (1) routes from OpenStreetMap, and which of them use each road, by OpenStreetMap way number. Roads whose own number differs from that are listed as "o" and our number. */
export interface Routes { routes: [string, number][]; ways: Record<string, number[]> }
let asked: Promise<Routes | null> | null = null, have: Routes | null = null;
const read = async () => { const r = await fetch('./data/routes.json'); if (!r.ok) throw new Error(String(r.status)); return (have = (await r.json()) as Routes); };
/** Adds the number of jeepney routes on each road to a map. Without the list, the map still works. */
export function addRoutes(map: MapData, list: Routes): MapData { return { ...map, jeeps: new Map(Object.entries(list.ways).map(([w, l]) => [w, l.filter((i) => !list.routes[i][1]).length] as [string, number]).filter((e) => e[1])) }; }
export async function withRoutes(map: MapData): Promise<MapData> { asked ??= read().catch((e) => { console.warn('Jeepney routes could not be loaded', e); asked = null; return null; }); const l = await asked; return l ? addRoutes(map, l) : map; }
/** Names of the routes on a road, by our road number. */
export const routesOn = (way: number, kind?: number) => (have?.ways[`o${way}`] ?? have?.ways[Math.floor(way / 1000)] ?? []).map((i) => have!.routes[i]).filter((r) => kind === undefined || r[1] === kind);

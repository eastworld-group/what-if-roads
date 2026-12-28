export type Pt = [number, number];
export interface MapRoad {
  id: number; name: string | null; ref: string | null; class: string; oneway: number;
  lanes: number | null; speed: number | null; bridge: boolean; tunnel: boolean; layer: number;
  access: string | null; foot: string | null; bicycle: string | null; nodes: number[];
}
export interface MapData {
  version: number; id: string; name: string; bbox: number[]; detail: string; attribution: string;
  osmTimestamp: string | null; nodes: Pt[]; signals: number[]; roads: MapRoad[];
  restrictions: { from: number; via: number; to: number; rule: string }[];
  buildings: Pt[][]; water: Pt[][];
  /** lon, lat, people, businesses for each square of the map */
  zones: [number, number, number, number][];
}
/** Building outlines are stored as small steps; turn them back into points. */
export function openMap(raw: any): MapData {
  return { ...raw, buildings: raw.buildings.map((f: number[]) => { const out: Pt[] = []; let x = 0, y = 0; for (let i = 0; i < f.length; i += 2) out.push([(x += f[i]) / 1e5, (y += f[i + 1]) / 1e5]); return out; }) };
}
export const VEHICLES = ['car', 'jeepney', 'bus', 'truck', 'tricycle', 'motorcycle'] as const;
export type Vehicle = (typeof VEHICLES)[number];
export const bit = (v: Vehicle) => 1 << VEHICLES.indexOf(v);
export const ALL_VEHICLES = (1 << VEHICLES.length) - 1;

/** A drawn point, in lon/lat. `on` is the key of the road section it snapped to. */
export interface DrawPt { p: Pt; on?: string }
/** A section key ("wayId:index", or "n<edit id>" for a drawn road), or "road:<name>" for a whole named road. */
export type Target = string;
export type Edit =
  | { id: number; type: 'add'; kind: 'road' | 'bridge' | 'path'; pts: DrawPt[]; lanes: number; speed: number; oneway?: boolean; mask?: number }
  | { id: number; type: 'oneway'; target: Target; dir: 1 | -1 }
  | { id: number; type: 'uturn'; at: DrawPt }
  | { id: number; type: 'close'; target: Target }
  | { id: number; type: 'lanes'; target: Target; lanes: number }
  | { id: number; type: 'limit'; target: Target; mask: number };

export interface Trip { from: number; to: number; depart: number; vehicle: number; through: boolean; u: number }

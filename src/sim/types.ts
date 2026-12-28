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
  /** Centre lines of rivers and canals. */
  rivers?: Pt[][];
  /** How many jeepney routes use each road, by its OpenStreetMap number. */
  jeeps?: Map<string, number>;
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
/** A section key ("wayId:index", or "n<edit id>" for a drawn road), "road:<name>" for a whole named road, or "in:<place>" for every street in a city ("in:" alone is the whole map). */
export type Target = string;
/** Bridges, tunnels, skyways and walking bridges join only at their two ends. A ramp may join a skyway partway along. */
export const KINDS = ['road', 'bridge', 'tunnel', 'skyway', 'ramp', 'path'] as const;
export type Kind = (typeof KINDS)[number];
export const LOOKS_AS = ['underpass', 'avenue'] as const;
export type Look = (typeof LOOKS_AS)[number];
export type Edit =
  | { id: number; type: 'add'; kind: Kind; pts: DrawPt[]; lanes: number; speed: number; oneway?: boolean; mask?: number; curve?: boolean; /** What it was built as, for its name only. */ as?: Look }
  | { id: number; type: 'oneway'; target: Target; dir: 1 | -1 }
  | { id: number; type: 'uturn'; at: DrawPt }
  | { id: number; type: 'close'; target: Target }
  /** Replaces a street-level junction with a one-way ring, `size` metres from its middle. */
  | { id: number; type: 'roundabout'; at: DrawPt; size: number }
  /** Gives one lane each way to buses and jeepneys only. */
  | { id: number; type: 'buslane'; target: Target }
  /** Loading bays: jeepneys stop off the road, so they no longer block a lane. */
  | { id: number; type: 'bays'; target: Target }
  /** Twice the weight for this road at its traffic lights, taken from the roads that cross it. */
  | { id: number; type: 'green'; target: Target }
  /** Number coding for private cars: lifted, or stricter (odd and even days). Today's rule is already in every test. */
  | { id: number; type: 'coding'; rule: 'none' | 'strict' }
  /** Clears the buildings inside a box: west, south, east, north. */
  | { id: number; type: 'clear'; box: [number, number, number, number] }
  | { id: number; type: 'block'; at: DrawPt }
  | { id: number; type: 'light'; at: DrawPt; on: boolean }
  /** Green seconds at a traffic light: for the biggest road, and for each other road or for people crossing. */
  | { id: number; type: 'timer'; at: DrawPt; main: number; side: number; /** Name of the biggest road there. */ road: string | null }
  | { id: number; type: 'ban'; from: Target; to: Target }
  | { id: number; type: 'speed'; target: Target; speed: number }
  | { id: number; type: 'lanes'; target: Target; lanes: number }
  | { id: number; type: 'limit'; target: Target; mask: number };

export interface Trip { from: number; to: number; depart: number; vehicle: number; through: boolean; u: number }

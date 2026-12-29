// Every number here is an assumption, not a measurement. The site shows this list to visitors.
export interface ClassInfo { lanes: number; speed: number; rank: number; perLane: number }
const c = (lanes: number, speed: number, rank: number, perLane: number): ClassInfo => ({ lanes, speed, rank, perLane });
/** Default lanes are totals for a two-way road. Used only where OpenStreetMap has no value. */
const CLASSES: Record<string, ClassInfo> = {
  motorway: c(6, 80, 7, 2000), trunk: c(8, 60, 6, 1800), primary: c(4, 50, 5, 1700), secondary: c(4, 40, 4, 1600),
  tertiary: c(2, 40, 3, 1500), unclassified: c(2, 30, 2, 1200), residential: c(2, 25, 1, 900),
  living_street: c(2, 15, 0, 600), service: c(2, 15, 0, 600),
};
export const PATH_CLASSES = new Set(['footway', 'cycleway', 'path', 'pedestrian', 'steps']);
export function classInfo(cls: string): ClassInfo {
  if (cls.endsWith('_link')) {
    const b = CLASSES[cls.slice(0, -5)] ?? CLASSES.unclassified;
    return { ...b, lanes: 1, speed: Math.min(40, b.speed), rank: b.rank - 0.5 };
  }
  return CLASSES[cls] ?? CLASSES.unclassified;
}
// Order follows VEHICLES: car, jeepney, bus, truck, tricycle, motorcycle

export const CAR_SPACE = [1, 1.5, 2.5, 2.5, 0.8, 0.25]; // road space compared with one car
export const PEOPLE = [1.7, 12, 35, 1.2, 2.5, 1.2];
export const TOP_SPEED = [100, 50, 60, 60, 30, 80];
// MMDA's EDSA count of 1 December 2026 was about 52% cars and 45% motorcycles. Other shares are assumed.
export const MIX_THROUGH = [0.47, 0.03, 0.02, 0.06, 0, 0.42];
export const MIX_LOCAL = [0.42, 0.04, 0.01, 0.02, 0.08, 0.43];
export const TRIPS_PER_PERSON = 0.018; // vehicle trips started per resident in the busiest hour, before the share below
/** Even without a queue, city drivers are slower than the limit: parked cars, loading, people crossing. Expressways are not affected. */
export const STREET_PACE = 0.8;
/** Times of day. `busy` is the share of the most trips an hour could have, and `out` the share of local trips that go from homes to jobs rather than back.
 *  The evening rush was set so that cars on the road average near the 15 to 19 km/h published for Manila's rush hour in 2025 (check it with npm run pace). The other hours are guesses beside it. */
export interface When { id: string; name: string; at: string; busy: number; out: number; sky: 'day' | 'sunset' | 'night' }
export const TIMES: When[] = [
  { id: 'morning', name: 'Morning rush', at: '7 AM', busy: 0.66, out: 0.8, sky: 'day' }, { id: 'noon', name: 'Midday', at: '12 noon', busy: 0.46, out: 0.5, sky: 'day' },
  { id: 'evening', name: 'Evening rush', at: '6 PM', busy: 0.7, out: 0.25, sky: 'sunset' }, { id: 'late', name: 'Late evening', at: '10 PM', busy: 0.25, out: 0.2, sky: 'night' }, { id: 'midnight', name: 'Midnight', at: '12 midnight', busy: 0.07, out: 0.35, sky: 'night' },
];
/** The map of all Metro Manila has main roads only, so they also carry trips that small streets would take. */
export const MAIN_ONLY = 1.3;
/** Towns outside Metro Manila get a lighter rush hour. This is a guess. */
export const OUTSIDE = 0.65;
export const RUSH = TIMES[2];
/** How full roads entering the map are in the busy hour, by size. MMDA's counts put EDSA close to full, while small streets are not. */
export const EDGE_USE = (rank: number) => (rank >= 6 ? 0.95 : rank >= 5 ? 0.65 : rank >= 4 ? 0.25 : 0.12);
/** A big road that leaves the map again within this share of the map's width only cuts a corner of it. This share of its cars stay on it. Both are guesses. */
export const CLIP_M = 0.45, CLIP_STAY = 0.85;
/** Share of cars entering on an expressway that cross the whole map, and of those, the share that stay on it. A guess: people pay the toll to go far. */
export const EXPRESS = 0.75;
/** Roads that carry traffic across the city are close to full where they enter a map, whatever class the map gives them. Several change their name on the way. */
export const GREAT: Record<string, string> = { EDSA: 'EDSA', 'Commonwealth Avenue': 'Commonwealth', 'Quezon Avenue': 'Quezon', 'Carlos P. Garcia Avenue': 'C-5', 'E. Rodriguez Jr. Avenue': 'C-5', 'Katipunan Avenue': 'C-5', 'Roxas Boulevard': 'Roxas', 'North Luzon Expressway': 'NLEX', 'South Luzon Expressway': 'SLEX', Skyway: 'Skyway' };
/** How full they are there in the busiest hour. Expressways charge a toll, so they keep the usual share. */
export const GREAT_USE = 1.2;
/** Share of passing traffic that stays on the great road it came in on. */
export const STAY = 0.4;
/** Usual lanes on one side of well-known wide avenues, used until the map has real lane counts. Rounded, and narrower in places. */
export const WIDE: Record<string, number> = { EDSA: 5, 'Commonwealth Avenue': 7, 'Elliptical Road': 7, 'Quezon Avenue': 4, 'North Luzon Expressway': 4, 'South Luzon Expressway': 4, 'Roxas Boulevard': 4 };
export const TRIP_REACH_M = 4000;      // how quickly distant places become less likely

/** On a road packed bumper to bumper, cars crawl at this much below their usual speed. In between, speed falls evenly as the road fills. */
export const CROWD = 0.85;
/** OpenStreetMap cuts junctions into pieces a few metres long. Real cars do not wait on them one by one, so each piece has room for at least this many cars. */
export const LEAST_ROOM = 40;
/** How much drivers avoid small streets: time there counts this much more when they choose a route. */
export const SMALL_STREET = 1.6;
export const JAM_SPACE_M = 7;        // metres of lane per queued car
/** Jeepneys that stop to load block part of the lane beside the kerb. The size of the loss follows the bus-blockage rule of the US Highway Capacity Manual: 14.4 seconds of a lane for each stop. */
export const JEEPS_PER_ROUTE = 10;     // jeepneys an hour in one direction for each mapped route: a guess
export const kerbLoss = (routes: number) => (routes > 0 ? Math.min(1, 0.1 + (14.4 * Math.min(250, routes * JEEPS_PER_ROUTE)) / 3600) : 0);
/** Number coding keeps cars with two of the ten last digits off the road each weekday. The odd-even rule would keep half of them off. */
export const CODED = 0.2, ODD_EVEN = 0.5;
/** Seconds lost at each change of light: yellow, and a moment when all sides have red. */
export const CHANGE_S = 5;
export const SIGNAL_CYCLE = 100;     // seconds
export const UTURN_DELAY = 15;       // seconds
/** Changes that should do nothing still move the result by about 1% on a test day, so a difference below this many percent is not called better or worse. */
export const REAL_CHANGE = 3;
export const JUNCTION_M = 60;        // lights this close together, along the way driven, belong to one junction
export const TURN_BEYOND = 2400;     // metres driven to turn back past the edge of the map
export const UTURN_CAPACITY = 450;   // cars an hour
export const LEFT_TURN = 5, RIGHT_TURN = 2;
export const STUCK_AFTER = 180;      // seconds before a fully blocked vehicle squeezes through
export const WALK_KPH = 4.5, BIKE_KPH = 13;

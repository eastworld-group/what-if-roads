// Every number here is an assumption, not a measurement. The site shows this list to visitors.
export interface ClassInfo { lanes: number; speed: number; rank: number; perLane: number }
const c = (lanes: number, speed: number, rank: number, perLane: number): ClassInfo => ({ lanes, speed, rank, perLane });
/** Default lanes are totals for a two-way road. Used only where OpenStreetMap has no value. */
const CLASSES: Record<string, ClassInfo> = {
  motorway: c(6, 80, 7, 2000), trunk: c(6, 60, 6, 1800), primary: c(4, 50, 5, 1700), secondary: c(4, 40, 4, 1600),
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
export const CAR_SPACE = [1, 1.5, 2.5, 2.5, 0.8, 0.35]; // road space compared with one car
export const PEOPLE = [1.7, 12, 35, 1.2, 2.5, 1.2];
export const TOP_SPEED = [100, 50, 60, 60, 30, 80];
// MMDA's EDSA count of 1 December 2026 was about 52% cars and 45% motorcycles. Other shares are assumed.
export const MIX_THROUGH = [0.47, 0.03, 0.02, 0.06, 0, 0.42];
export const MIX_LOCAL = [0.42, 0.04, 0.01, 0.02, 0.08, 0.43];
export const TRIPS_PER_PERSON = 0.022; // vehicle trips started per resident in the busy hour
export const TRIP_REACH_M = 6000;      // how quickly distant places become less likely

export const JAM_SPACE_M = 7;        // metres of lane per queued car
export const SIGNAL_CYCLE = 100;     // seconds
export const UTURN_DELAY = 15;       // seconds
export const UTURN_CAPACITY = 450;   // cars an hour
export const LEFT_TURN = 5, RIGHT_TURN = 2;
export const STUCK_AFTER = 180;      // seconds before a fully blocked vehicle squeezes through
export const WALK_KPH = 4.5, BIKE_KPH = 13;

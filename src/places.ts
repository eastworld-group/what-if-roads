import list from './places.json';
import type { Pt } from './sim/types';
/** Real city outlines from OpenStreetMap, so "everything in Makati" means the city itself. */
export interface Place { name: string; also: string[]; rings: Pt[][] }
export const PLACES = list as unknown as Place[];
export const placeNamed = (name: string) => PLACES.find((p) => p.name === name) ?? null;
export function inside(rings: Pt[][], [x, y]: Pt): boolean {
  let odd = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd; }
  return odd;
}
/** How much of a place a map covers, from 0 to 1. `box` is south, west, north, east. */
export function covered(place: Place, box: number[]): number {
  const all = place.rings.flat(), w = Math.min(...all.map((p) => p[0])), e = Math.max(...all.map((p) => p[0])), s = Math.min(...all.map((p) => p[1])), n = Math.max(...all.map((p) => p[1])); let total = 0, on = 0;
  for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) { const p: Pt = [w + ((i + 0.5) / 40) * (e - w), s + ((j + 0.5) / 40) * (n - s)]; if (inside(place.rings, p)) { total++; if (p[1] >= box[0] && p[1] <= box[2] && p[0] >= box[1] && p[0] <= box[3]) on++; } }
  return total ? on / total : 0;
}

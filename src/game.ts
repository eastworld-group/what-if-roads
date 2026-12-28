import type { Edit, Kind } from './sim/types';
import type { Network, Piece } from './sim/network';
import { lineLength } from './sim/geo';

/** The city game: five years, a budget, and a city that gets busier each year. Prices are made up for the game. They are not quotes for real projects. */
export const FIRST = 2027, YEARS = 5, GROWTH = 1.03, START = 3000, INCOME = 1500;
export interface Year { year: number; change: number; support: number; sure: boolean }
export interface Game { area: string; year: number; /** Millions of pesos spent in earlier years. */ paid: number; /** What stood at the end of last year. It is already paid for. */ built: Edit[]; past: Year[]; over: boolean }
export const newGame = (area: string): Game => ({ area, year: FIRST, paid: 0, built: [], past: [], over: false });
export const busier = (g: Game | null) => (g ? GROWTH ** (Math.min(g.year, FIRST + YEARS - 1) - FIRST) : 1);

/** Millions of pesos for each lane, each kilometre. */
const LANE: Record<Kind, number> = { road: 60, bridge: 300, skyway: 400, tunnel: 800, ramp: 300, path: 150 };
const EACH: Partial<Record<Edit['type'], number>> = { timer: 1, light: 10, roundabout: 40, uturn: 15, block: 1, ban: 1, clear: 0, coding: 0 }, KM: Partial<Record<Edit['type'], number>> = { buslane: 15, bays: 40, green: 5, speed: 1, oneway: 5, limit: 2, close: 2 };
const HOME = 6;
const roads = (net: Network, t: string): Piece[] => net.pieces.filter((p) => p.mask > 0 && !p.isNew && !p.uturn && (t.startsWith('in:') ? true : t.startsWith('road:') ? p.name === t.slice(5) : p.key === t));
/** The game price of one change, in millions. `net` is the map without changes. */
export function price(e: Edit, net: Network): number {
  if (e.type === 'add') { const l = e.pts.map((d) => net.proj.to(d.p)); return Math.max(5, (lineLength(l) / 1000) * LANE[e.kind] * (e.kind === 'path' ? 1 : e.lanes)); }
  if (e.type === 'lanes') return Math.max(2, roads(net, e.target).reduce((s, p) => s + (lineLength(p.line) / 1000) * (e.lanes > p.lanes ? (e.lanes - p.lanes) * 120 : (p.lanes - e.lanes) * 10), 0));
  if ('target' in e) return Math.max(1, (roads(net, e.target).reduce((s, p) => s + lineLength(p.line), 0) / 1000) * (KM[e.type] ?? 1));
  return EACH[e.type] ?? 1;
}
const same = (a: Edit, b: Edit) => a.id === b.id && JSON.stringify(a) === JSON.stringify(b);
/** Money left, in millions. Homes cleared this year are paid for too. */
export function money(g: Game, edits: Edit[], net: Network, homes: number, homesBefore: number) {
  const fresh = edits.filter((e) => !g.built.some((b) => same(b, e))); return START + INCOME * (g.year - FIRST) - g.paid - spent(fresh, net) - Math.max(0, homes - homesBefore) * HOME;
}
export const spent = (list: Edit[], net: Network) => list.reduce((s, e) => s + price(e, net), 0);

export interface Reason { why: string; by: number }
/** How people feel, from 0 to 100, and why. `change` is how much longer trips are than if nothing had been done, in percent. */
export function support(edits: Edit[], net: Network, homes: number, change: number): { score: number; reasons: Reason[] } {
  const n = (f: (e: Edit) => boolean) => edits.filter(f).length, km = edits.reduce((s, e) => s + (e.type === 'oneway' ? roads(net, e.target).reduce((t, p) => t + lineLength(p.line), 0) / 1000 : 0), 0), coding = edits.find((e) => e.type === 'coding');
  const all: [string, number][] = [
    [change < 0 ? 'Shorter trips' : 'Longer trips', Math.max(-30, Math.min(20, -change * 1.5))], ['Homes cleared', -Math.min(40, homes * 0.15)], ['Roads closed', -Math.min(15, n((e) => e.type === 'close') * 3)], ['Streets made one-way', -Math.min(20, km)], ['Vehicles banned from roads', -Math.min(10, n((e) => e.type === 'limit') * 3)],
    ['Walking and cycling bridges', Math.min(6, n((e) => e.type === 'add' && e.kind === 'path') * 3)], ['Loading bays for jeepneys', Math.min(4, n((e) => e.type === 'bays') * 2)], ['Bus lanes', Math.min(4, n((e) => e.type === 'buslane') * 2)], [coding?.type === 'coding' && coding.rule === 'none' ? 'Number coding lifted' : 'Odd-even number coding', !coding ? 0 : coding.type === 'coding' && coding.rule === 'none' ? 8 : -40],
  ];
  const reasons = all.map(([why, by]) => ({ why, by: Math.round(by) })).filter((r) => r.by); return { score: Math.max(0, Math.min(100, 70 + reasons.reduce((s, r) => s + r.by, 0))), reasons };
}

export interface Goal { text: string; done: boolean }
export const goals = (change: number, happy: number, homes: number): Goal[] => [{ text: 'Trips at least 3% shorter than doing nothing', done: change <= -3 }, { text: 'Trips at least 8% shorter', done: change <= -8 }, { text: 'Support of 60% or more', done: happy >= 60 }, { text: 'No more than 50 buildings cleared', done: homes <= 50 }];
/** The final mark. Shorter trips count most, and the other goals decide the rest. */
export function mark(change: number, happy: number, homes: number): string {
  if (change > 3) return 'F'; const n = goals(change, happy, homes).filter((g) => g.done).length; return change <= -12 && n === 4 ? 'A+' : n === 4 ? 'A' : change > -3 ? (n >= 2 && change <= 0 ? 'C' : 'D') : n === 3 ? 'B' : 'C';
}
export const pesos = (m: number) => `${m < 0 ? '−' : ''}₱${Math.abs(m) >= 1000 ? `${(Math.abs(m) / 1000).toFixed(1)} billion` : `${Math.round(Math.abs(m))} million`}`;

const KEY = 'game';
export function saved(): Game | null { try { const g = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return g && typeof g.area === 'string' && Number.isInteger(g.year) && g.year >= FIRST && g.year <= FIRST + YEARS && Array.isArray(g.built) && Array.isArray(g.past) && Number.isFinite(g.paid) ? g : null; } catch { return null; } }
export function keepGame(g: Game | null) { try { if (g) localStorage.setItem(KEY, JSON.stringify(g)); else localStorage.removeItem(KEY); } catch { /* storage is off */ } }

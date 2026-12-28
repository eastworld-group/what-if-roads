import { ALL_VEHICLES, KINDS, LOOKS_AS, type DrawPt, type Edit } from './sim/types';
import areas from '../scripts/areas.json';
import { spotBox } from './region';
/** Limits on a shared idea, so a link from a stranger cannot freeze the page. */
const LONGEST = 60000, MOST_POINTS = 1500, MARGIN = 0.02;
export interface Idea { area: string; edits: Edit[]; map?: string | null }
/** The whole idea lives in the link itself. Nothing is sent to a server. */
export function encodeIdea(idea: Idea): string {
  const round = (d: DrawPt): DrawPt => ({ ...d, p: [+d.p[0].toFixed(6), +d.p[1].toFixed(6)] });
  const edits = idea.edits.map((e) => (e.type === 'add' ? { ...e, pts: e.pts.map(round) } : 'at' in e ? { ...e, at: round(e.at) } : e));
  const bytes = new TextEncoder().encode(JSON.stringify([1, idea.area, idea.map ?? null, edits]));
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const int = (v: unknown, lo: number, hi: number): number => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('bad number'); return Math.round(Math.min(hi, Math.max(lo, v))); };
const text = (v: unknown): string => { if (typeof v !== 'string' || v.length > 200) throw new Error('bad text'); return v; };
const pt = (d: any): DrawPt => {
  const [x, y] = d.p; if (!(Math.abs(x) <= 180 && Math.abs(y) <= 90)) throw new Error('bad place');
  return d.on === undefined ? { p: [x, y] } : { p: [x, y], on: text(d.on) };
};
/** Links come from strangers, so every value is checked. */
export function decodeIdea(code: string): Idea | null {
  if (code.length > LONGEST) return null;
  try {
    const bytes = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const [version, area, map, list] = JSON.parse(new TextDecoder().decode(bytes));
    if (version !== 1 || !Array.isArray(list) || list.length > 200) return null;
    const home = areas.find((a) => a.id === area)?.bbox ?? (typeof area === 'string' ? spotBox(area) : null), near = ([x, y]: number[]) => { if (home && !(y >= home[0] - MARGIN && y <= home[2] + MARGIN && x >= home[1] - MARGIN && x <= home[3] + MARGIN)) throw new Error('outside the map'); }; let points = 0;
    const edits = list.map((e: any): Edit => {
      const id = int(e.id, 1, 1e6), dir = e.dir === -1 ? -1 : 1;
      switch (e.type) {
        case 'add': if (!KINDS.includes(e.kind) || e.pts.length < 2 || e.pts.length > 200) throw new Error('bad road');
          return { id, type: 'add', kind: e.kind, pts: e.pts.map(pt), lanes: int(e.lanes, 1, 12), speed: int(e.speed, 5, 100), oneway: !!e.oneway, ...(e.curve ? { curve: true } : {}), ...(LOOKS_AS.includes(e.as) ? { as: e.as } : {}), ...(e.mask === undefined ? {} : { mask: int(e.mask, 1, ALL_VEHICLES) }) };
        case 'oneway': return { id, type: 'oneway', target: text(e.target), dir };
        case 'uturn': return { id, type: 'uturn', at: pt(e.at) };
        case 'block': return { id, type: 'block', at: pt(e.at) };
        case 'light': return { id, type: 'light', at: pt(e.at), on: !!e.on };
        case 'timer': return { id, type: 'timer', at: pt(e.at), main: int(e.main, 5, 180), side: int(e.side, 5, 180), road: e.road === null || e.road === undefined ? null : text(e.road) };
        case 'ban': return { id, type: 'ban', from: text(e.from), to: text(e.to) };
        case 'speed': return { id, type: 'speed', target: text(e.target), speed: int(e.speed, 5, 120) };
        case 'clear': { const b = (e.box as unknown[]).map((v) => { if (typeof v !== 'number' || Math.abs(v) > 180) throw new Error('bad place'); return v; }); if (b.length !== 4) throw new Error('bad place'); return { id, type: 'clear', box: b as [number, number, number, number] }; }
        case 'roundabout': return { id, type: 'roundabout', at: pt(e.at), size: int(e.size, 12, 40) };
        case 'bays': case 'green': return { id, type: e.type, target: text(e.target) };
        case 'coding': return { id, type: 'coding', rule: e.rule === 'none' ? 'none' : 'strict' };
        case 'buslane': return { id, type: 'buslane', target: text(e.target) };
        case 'close': return { id, type: 'close', target: text(e.target) };
        case 'lanes': return { id, type: 'lanes', target: text(e.target), lanes: int(e.lanes, 1, 12) };
        case 'limit': return { id, type: 'limit', target: text(e.target), mask: int(e.mask, 1, ALL_VEHICLES) };
        default: throw new Error('unknown change');
      }
    });
    for (const e of edits) { if (e.type === 'add') { points += e.pts.length; e.pts.forEach((d) => near(d.p)); } else if ('at' in e) near(e.at.p); else if (e.type === 'clear') { near(e.box.slice(0, 2)); near(e.box.slice(2)); } } if (points > MOST_POINTS) return null;
    return { area: text(area), map: typeof map === 'string' && map.length < 60 ? map : null, edits };
  } catch { return null; }
}

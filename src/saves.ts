import { decodeIdea, type Idea } from './share';

/** Ideas someone saved. They stay in this browser only. Each is kept as its code, so it is checked again whenever it is opened. */
export interface Save { name: string; code: string; place: string; result: string; when: number }
const KEY = 'ideas', MOST = 60;
export function saves(): Save[] {
  try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(l) ? l.filter((s) => s && [s.name, s.code, s.place, s.result].every((v) => typeof v === 'string') && typeof s.when === 'number').slice(0, MOST) : []; } catch { return []; }
}
const write = (l: Save[]) => { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, MOST))); return true; } catch { return false; } };
/** Newest first. Saving the same idea again replaces the older copy. */
export const save = (s: Save) => write([s, ...saves().filter((o) => o.code !== s.code)]);
export const forget = (code: string) => write(saves().filter((s) => s.code !== code));

const START = 'WIR-';
export const asCode = (packed: string) => START + packed;
/** Reads a pasted code or a whole link. Null when it is neither, or is broken. */
export function fromCode(text: string): Idea | null {
  const t = text.trim().replace(/\s+/g, ''), i = t.indexOf('#i='), raw = i >= 0 ? t.slice(i + 3) : t.startsWith(START) ? t.slice(START.length) : null; return raw ? decodeIdea(raw) : null;
}
export const looksLikeCode = (text: string) => { const t = text.trim(); return t.startsWith(START) || t.includes('#i='); };

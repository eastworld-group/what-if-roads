import { ALL_VEHICLES, type Edit, type Pt } from './sim/types';
import { alongRoad, type Network, type Piece } from './sim/network';
import { lineLength } from './sim/geo';
import { PLACES, covered } from './places';
import { middle as centre, spotAt, spotBox } from './region';
import { openings, turnsOff } from './turns';

/** What was understood. `missed` says, in plain words, what was not. Everything runs in the browser: there is no AI service behind this. */
export interface Answer { edits: Edit[]; missed: string[] }

export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`"“”]/g, '').replace(/[–—]/g, '-').replace(/c[ -]?5\b/g, 'c-5').replace(/\bave\b\.?/g, 'avenue').replace(/\bst\b\.?(?! *(luke|joseph|jude|paul|peter|mary))/g, 'street').replace(/\brd\b\.?/g, 'road').replace(/\bblvd\b\.?/g, 'boulevard').replace(/\bhwy\b\.?/g, 'highway').replace(/\bexpy\b\.?/g, 'expressway').replace(/\s+/g, ' ').trim();
/** Everyday names, and the name written on the map. */
const NICK: [string, string][] = [['c-5', 'Carlos P. Garcia Avenue'], ['c-5', 'E. Rodriguez Jr. Avenue'], ['cp garcia', 'Carlos P. Garcia Avenue'], ['buendia', 'Senator Gil J. Puyat Avenue'], ['gil puyat', 'Senator Gil J. Puyat Avenue'], ['slex', 'South Luzon Expressway'], ['nlex', 'North Luzon Expressway'], ['epifanio de los santos avenue', 'EDSA'], ['commonwealth', 'Commonwealth Avenue'], ['katipunan', 'Katipunan Avenue'], ['ortigas', 'Ortigas Avenue'], ['ayala', 'Ayala Avenue'], ['shaw', 'Shaw Boulevard'], ['pasong tamo', 'Chino Roces Avenue'], ['taft', 'Taft Avenue']];
const KIND = /(?: extension)? (?:avenue|street|road|boulevard|drive|highway|expressway|lane|circle|parkway)$/;
/** Words that are part of an instruction, never a road name by themselves. */
const COMMON = new Set('one two way ways lane lanes road roads street streets main all everything everyone north south east west light service access park school market church first second third old new center central circle speed limit bridge tunnel private public city metro manila philippines makati taguig pasig pasay mandaluyong marikina caloocan malabon navotas valenzuela pateros bus busway truck jeep car cars avenue extension rotonda'.split(' '));
const NUMBER: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10, isang: 1, dalawang: 2, tatlong: 3, apat: 4 };
const WORD: [RegExp, number][] = [[/\b(private (car|vehicle)s?|cars?|kotse|sedans?|suvs?)\b/, 0], [/\b(jeep(ney)?s?|dyip)\b/, 1], [/\b(bus(es)?)\b/, 2], [/\b(trucks?|trak|lorr(y|ies))\b/, 3], [/\b(tricycles?|trikes?|traysikel)\b/, 4], [/\b(motorcycles?|motorbikes?|motor(s|siklo)?)\b/, 5]];

const has = (text: string, name: string) => { const i = text.search(new RegExp(`(^|[^a-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`)); return i < 0 ? -1 : text[i] === name[0] && (i === 0 || !/[a-z0-9]/.test(text[i - 1])) && text.startsWith(name, i) ? i : i + 1; };

/** Every road name on a map, longest first, with the short forms people use. */
function names(length: Map<string, number>): [string, string][] {
  const out = new Map<string, string>(), short = new Map<string, string>(); for (const n of length.keys()) if (plain(n).length > 2) out.set(plain(n), n);
  for (const [n, len] of length) { const s = plain(n).replace(KIND, ''); if (s === plain(n) || s.length < 4 || COMMON.has(s) || out.has(s) || /^\d/.test(s) && !/(st|nd|rd|th)$/.test(s)) continue; const was = short.get(s); if (!was || length.get(was)! < len) short.set(s, n); }
  for (const [s, n] of short) out.set(s, n); for (const [s, n] of [...NICK].reverse()) if (length.has(n) && !length.has(s)) out.set(s, n);
  return [...out].sort((a, b) => b[0].length - a[0].length);
}
const lengths = (net: Network) => { const out = new Map<string, number>(); for (const p of net.pieces) if (p.name && p.mask > 0 && !p.isNew) out.set(p.name, (out.get(p.name) ?? 0) + lineLength(p.line)); return out; };
/** The map that suits a request best, or null to stay. `index` holds metres of each road on each map. */
export function bestMap(words: string, index: Record<string, Record<string, number>>, areas: { id: string; bbox: number[]; detail: string }[], here: string): string | null {
  const t = ` ${plain(words).replace(/\n/g, ' ')} `, size = (a: { bbox: number[] }) => (a.bbox[2] - a.bbox[0]) * (a.bbox[3] - a.bbox[1]), full = areas.filter((a) => a.detail === 'full').sort((a, b) => size(a) - size(b)), now = areas.find((a) => a.id === here) ?? { id: here, detail: 'full', bbox: spotBox(here) ?? areas[0].bbox };
  const all = new Map<string, number>(); for (const a of areas) for (const [n, m] of Object.entries(index[a.id] ?? {})) all.set(n, Math.max(all.get(n) ?? 0, m));
  let rest = t; const roads: string[] = []; for (const [n, name] of names(all)) { const i = has(rest, n); if (i >= 0) { roads.push(name); rest = rest.slice(0, i) + ' # ' + rest.slice(i + n.length); } }
  // Only the roads being changed matter. "To Ayala" is where the traffic heads, and that may be a place on any map.
  const holds = (a: { id: string }) => (roads.length ? roads.reduce((s, n) => s + (index[a.id]?.[n] ?? 0) / all.get(n)!, 0) / roads.length : 0);
  if (roads.length) { const good = full.filter((a) => holds(a) >= 0.85); if (now.detail === 'full' && holds(now) >= 0.85) return null; if (good.length) return good[0].id; return holds(now) >= 0.3 || now.id === areas[0].id ? null : areas[0].id; }
  const place = PLACES.find((p) => [p.name, ...p.also].some((n) => has(t, plain(n)) >= 0)); if (!place) return null;
  if (now.detail === 'full' && covered(place, now.bbox) >= 0.85) return null; const good = full.find((a) => covered(place, a.bbox) >= 0.85); if (!good && place.name !== 'BGC') { const spot = spotAt(centre(place.name)), box = spotBox(spot); if (box && covered(place, box) >= 0.85) return spot === here ? null : spot; }
  const wide = good ?? areas.find((a) => covered(place, a.bbox) >= 0.85); return wide && wide.id !== here ? wide.id : null;
}
const middle = (ps: Piece[]): Pt => { const all = ps.flatMap((p) => p.line); return [all.reduce((s, p) => s + p[0], 0) / all.length, all.reduce((s, p) => s + p[1], 0) / all.length]; };

/** Turns sentences like "make McKinley Road one-way to Ayala" into changes on the map. One request per line, or joined with "then" or commas. */
export function ask(words: string, net: Network, firstId: number): Answer {
  const list = names(lengths(net)), edits: Edit[] = [], missed: string[] = [];
  let id = firstId, before: string[] = [];
  const DOT = '\u0001', parts = words.slice(0, 4000).replace(/\b([A-Z]|Jr|Sr|St|Sta|Sto|Sen|Gen|Dr|Pres|Gov|Ave|Blvd|Rd)\.(?=\s+\S)/g, `$1${DOT}`).split(/\n|;|\.(?=\s|$)|\bthen\b|,?\s+(?:and|tapos|at)\s+(?=(?:make|close|block|ban|set|no|remove|limit|turn|allow|only|bawal|isara|gawing)\b)|,\s*(?=(?:make|close|block|ban|set|no|remove|limit|turn|allow|only|bawal|isara|gawing)\b)/i).map((s) => s.replaceAll(DOT, '.').replace(/^[\s\-*•\d.)]+(?=[a-z])/i, '').trim()).filter((s) => s.length > 2);
  const byName = (n: string) => net.pieces.filter((p) => p.name === n && p.mask > 0 && !p.isNew);
  for (const raw of parts.slice(0, 40)) {
    let t = ` ${plain(raw).replace(/one[\s-]*way|1[\s-]way|onewy|isang daan/g, 'oneway').replace(/two[\s-]*way|2[\s-]way/g, 'twoway')} `; const said = `“${raw.length > 60 ? `${raw.slice(0, 57)}…` : raw}”`;
    // Turns: "no right turn from Ayala Avenue into Makati Avenue", "no U-turns on EDSA".
    const roadsIn = (part: string) => { let rest = ` ${part} `; const got: { name: string; at: number }[] = []; for (const [n, name] of list) { const i = has(rest, n); if (i >= 0) { got.push({ name, at: i }); rest = rest.slice(0, i) + '#'.repeat(n.length) + rest.slice(i + n.length); } } return got.sort((a, b) => a.at - b.at).map((g) => g.name); };
    if (/\bu[\s-]?turns?\b/.test(t) && /\b(no|ban|remove|close|block|bawal|isara|stop)\b/.test(t)) {
      const on = roadsIn(t), all = openings(net).filter((o) => on.includes(o.road)); if (!on.length) missed.push(`${said}: say which road, for example “no U-turns on EDSA”.`); else if (!all.length) missed.push(`${said}: no U-turn openings are mapped on ${on[0]} here.`);
      for (const o of all.slice(0, 60)) edits.push({ id: id++, type: 'close', target: o.piece.key }); continue;
    }
    const side = t.match(/\b(left|right|kaliwa|kanan)\b/), noTurn = side && /\b(turns?|turning|liko|kumaliwa|kumanan)\b|\b(bawal|no) (kaliwa|kanan)\b/.test(t) && /\b(no|ban|bans|bawal|without|remove|stop|prohibit)\b/.test(t);
    if (noTurn) {
      const [head, ...tail] = t.split(/\b(?:into|onto|to|papuntang?)\b/), a = roadsIn(head), b = roadsIn(tail.join(' ')), which = /left|kaliwa/.test(side![0]) ? 'left' : 'right';
      if (!a.length) { missed.push(`${said}: say which road drivers come from, for example “no right turn from Ayala Avenue into Makati Avenue”.`); continue; }
      const pairs = turnsOff(net, byName(a[0]), which, b.length ? (p) => p.name === b[0] : undefined); if (!pairs.length) missed.push(`${said}: there is no ${which} turn there to ban.`); else if (pairs.length > 60) missed.push(`${said}: that is ${pairs.length} turns, so only the first 60 are banned.`);
      for (const [from, to] of pairs.slice(0, 60)) edits.push({ id: id++, type: 'ban', from, to }); continue;
    }
    // A destination, as in "one-way to Ayala", is where traffic heads. It is not a road to change.
    let heading: Pt | null = null, turn: [number, number] | null = null;
    const compass = t.match(/\b(north|south|east|west)(?:[\s-]*(east|west))?(?:bound|wards?)?\b/); if (compass && /oneway/.test(t) && /\b(to|towards?|going|heading|bound|papuntang?|pa)\b|bound|ward/.test(t)) { const v: Record<string, Pt> = { north: [0, 1], south: [0, -1], east: [1, 0], west: [-1, 0] }, a = v[compass[1]], b = compass[2] ? v[compass[2]] : [0, 0]; turn = [a[0] + b[0], a[1] + b[1]]; t = t.replace(/\b(to|towards?|going|heading)?\s*(the )?(north|south|east|west)([\s-]*(east|west))?(bound|wards?)?\b/, ' '); }
    const goal = /oneway/.test(t) ? t.match(/\b(?:to|towards?|going to|heading to|papuntang?)\s+(?:the )?(.+)$/) : null;
    if (goal && !turn) {
      const g = ` ${goal[1]} `, place = PLACES.find((p) => [p.name, ...p.also].some((n) => has(g, plain(n)) >= 0)), road = list.find(([n]) => has(g, n) >= 0);
      const mid = road ? middle(byName(road[1])) : place ? net.proj.to([place.rings[0].reduce((s, p) => s + p[0], 0) / place.rings[0].length, place.rings[0].reduce((s, p) => s + p[1], 0) / place.rings[0].length]) : null;
      if (mid && t.slice(0, goal.index).trim() !== 'oneway') { heading = mid; t = `${t.slice(0, goal.index)} `; }
    }
    // Which roads
    const targets: string[] = []; let rest = t; const everything = /\b(everything|every|all|whole|entire|lahat|buong)\b/.test(t) && !/\ball of\b/.test(t), spots: string[] = [];
    for (const p of PLACES) for (const n of [p.name, ...p.also].map(plain).sort((a, b) => b.length - a.length)) if (has(rest, n) >= 0 && (everything || new RegExp(`(in|of|sa|inside|across) (the )?${n.replace(/\./g, '\\.')}`).test(rest))) { spots.push(p.name); rest = rest.replace(n, ' '); break; }
    for (const [n, name] of list) { const i = has(rest, n); if (i < 0 || targets.includes(`road:${name}`)) continue; targets.push(`road:${name}`); rest = rest.slice(0, i) + ' # ' + rest.slice(i + n.length); }
    if (!targets.length) for (const p of PLACES) if (!spots.includes(p.name) && [p.name, ...p.also].some((n) => has(rest, plain(n)) >= 0)) spots.push(p.name);
    if (!targets.length && spots.length) { for (const s of spots) targets.push(`in:${s}`); }
    else if (!targets.length && everything) targets.push('in:');
    if (!targets.length && before.length && /\b(it|them|that|this|same|dito|doon)\b/.test(rest)) targets.push(...before);
    // What to do
    const does: ((target: string) => Edit | null)[] = [], vehicles = WORD.reduce((m, [re, v]) => (re.test(rest) ? m | (1 << v) : m), 0), n = (m: RegExpMatchArray | null) => (m ? NUMBER[m[1]] ?? +m[1] : NaN);
    const speed = n(rest.match(/(\d{1,3})\s*(?:km|kph|kmh|kilomet)/) ?? rest.match(/speed(?: limit)?(?: of| to| at|:)?\s*(\d{1,3})/)), more = n(rest.match(/\badd (\d|one|two|three|four)(?: more| extra)? lanes?/) ?? (/\badd (a|an|another|1 more)(?: more| extra)? lane/.test(rest) ? ['', '1'] as any : null)), wide = n(rest.match(/(\d{1,2}|one|two|three|four|five|six|eight|ten)[\s-]*lanes?\b/));
    if (/twoway/.test(rest) || /\b(not|no|remove|undo)\b.{0,12}oneway/.test(rest)) { missed.push(`${said}: roads cannot be switched to two-way yet. Undo takes back a one-way change.`); continue; }
    if (/oneway/.test(rest)) does.push((target) => {
      let dir: 1 | -1 = /\b(reverse|opposite|other way|baliktad)\b/.test(rest) ? -1 : 1;
      if (target.startsWith('road:') && (heading || turn)) { const r = alongRoad(byName(target.slice(5))), v = [r.end[0] - r.start[0], r.end[1] - r.start[1]]; dir = turn ? (v[0] * turn[0] + v[1] * turn[1] >= 0 ? 1 : -1) : Math.hypot(r.end[0] - heading![0], r.end[1] - heading![1]) <= Math.hypot(r.start[0] - heading![0], r.start[1] - heading![1]) ? 1 : -1; }
      return { id: id++, type: 'oneway', target, dir };
    });
    if (speed >= 5 && speed <= 120) does.push((target) => ({ id: id++, type: 'speed', target, speed }));
    if (more) does.push((target) => { if (target.startsWith('in:')) return null; const ps = byName(target.slice(5)), sum = new Map<number, number>(); for (const p of ps) sum.set(p.lanes, (sum.get(p.lanes) ?? 0) + lineLength(p.line)); const now = [...sum].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 2; return { id: id++, type: 'lanes', target, lanes: Math.min(12, now + more) }; });
    else if (wide >= 1 && wide <= 12) does.push((target) => ({ id: id++, type: 'lanes', target, lanes: wide }));
    if (vehicles) { const only = /\b(only|lang|lamang|exclusive)\b/.test(rest), ban = /\b(no|ban|bans|banned|bawal|without|remove|keep|limit|close[ds]?|block|prohibit|stop)\b/.test(rest); if (only || ban) { const m = only ? vehicles : ALL_VEHICLES & ~vehicles; if (m) does.push((target) => ({ id: id++, type: 'limit', target, mask: m })); } }
    else if (/\b(close[ds]?|block(ed)?|shut|isara|car[\s-]?free|no vehicles|pedestrian|remove)\b/.test(rest)) does.push((target) => (target.startsWith('in:') ? null : { id: id++, type: 'close', target }));
    if (!does.length) { missed.push(/\b(bridge|tunnel|skyway|flyover|ramp|u-?turn|connect|traffic light|new road|build)\b/.test(rest) ? `${said}: to place something new, pick its tool under Build and drag it on the map.` : `${said}: say what to change, such as one-way, close, no trucks, no right turn, 2 lanes or 30 km/h.`); if (targets.length) before = targets; continue; }
    if (!targets.length) { const who = raw.match(/\b(?:[A-Z0-9][\w.'’ñÑ-]*\s+){0,5}(?:Avenue|Ave|Street|St|Road|Rd|Boulevard|Blvd|Drive|Highway|Expressway)\b/)?.[0]; missed.push(`${said}: ${who ? `${who.replace(/^(Make|Close|Block|Set|Ban)\s+/, '')} is not on this map` : 'no road or city here has that name'}. Check the spelling, or pick another area at the top.`); continue; }
    before = targets; for (const target of targets) for (const go of does) { const e = go(target); if (e) edits.push(e); else missed.push(`${said}: name the roads to close or widen, not a whole city.`); }
  }
  return { edits, missed: [...new Set(missed)] };
}

/** Text to give to any AI, so it can plan and answer in sentences this page understands. Nothing is sent anywhere by the page itself. */
export function brief(net: Network, area: string, wish: string): string {
  const roads = [...lengths(net)].sort((a, b) => b[1] - a[1]).slice(0, 120).map(([n]) => n);
  return `I am using What If Roads, a sandbox for testing road changes in the Philippines. My map is: ${area}.\nWhat I want: ${wish || '(ask me what I want to fix)'}\n\nAnswer only with instructions, one per line, no other text. Use only these forms:\nMake <road> one-way to <north, south, east, west, or a place>\nMake everything in <city> one-way\nClose <road>\nNo trucks on <road> (also cars, jeepneys, buses, tricycles, motorcycles)\nOnly buses on <road>\nSet <road> to <number> lanes\nSet <road> to <number> km/h\nNo right turn from <road> into <road> (also left)\nNo U-turns on <road>\n\nRoads on my map: ${roads.join(', ')}.\nCities: ${PLACES.map((p) => p.name).join(', ')}.`;
}

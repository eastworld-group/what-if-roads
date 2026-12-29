import { CHANGE_S, REAL_CHANGE, classInfo, RUSH, TIMES, type When } from './sim/assumptions';
import './style.css';
import areas from '../scripts/areas.json';
import { ALL_VEHICLES, VEHICLES, bit, openMap, type DrawPt, type Edit, type Kind, type Look as Look_, type MapData, type Pt } from './sim/types';
import { LIGHT_M, alongRoad, buildNetwork, type Network, type Piece } from './sim/network';
import { buildFlow, cutOff } from './sim/junctions';
import { bearing, cutLine, lineLength, project } from './sim/geo';
import { ask, bestMap, brief } from './ask';
import { Land, boxOf, type Leg } from './land';
import { summarise, type Day, type Live, type Report, type Result, type Scene } from './sim/compare';
import type { Ask, Tell } from './sim/worker';
import { find, inMetro, loadSpot, middle, spotAt, spotBox, spotName, type Found } from './region';
import { PLACES } from './places';
import { FIRST, YEARS, busier, goals, keepGame, mark, money, newGame, pesos, price, saved, spent, support, type Game } from './game';
import { routesOn, withRoutes } from './routes';
import { decodeIdea, encodeIdea } from './share';
import { asCode, forget, fromCode, looksLikeCode, save, saves } from './saves';
import { EXAMPLES, type Example } from './examples';
import { across, openings, sameSide, turnsOff } from './turns';
import { NEAR, projects, type Project } from './project';
import { Sound } from './ui/sound';
import { canRecord, record } from './ui/clip';
import { MapView, type Look, type Pin } from './ui/mapview';
import type { Extra, Mood } from './ui/deck';
import { ICON } from './ui/icons';
import { tilesNear } from './ui/footprints';

declare const __BUILD__: string;
const app = document.getElementById('app')!;
type Child = Node | string | null | false;
function h(tag: string, props: Record<string, any> = {}, ...kids: Child[]): HTMLElement {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : v !== undefined && v !== false && e.setAttribute(k, String(v));
  e.append(...kids.filter((k): k is Node | string => k !== null && k !== false && k !== '')); return e;
}
const button = (label: string, go: () => void, props: Record<string, any> = {}) => h('button', { type: 'button', onclick: go, ...props }, label);
const glyph = (name: keyof typeof ICON) => { const s = h('span', { class: 'ico', 'aria-hidden': 'true' }); s.innerHTML = ICON[name]; return s; };
const iconButton = (name: keyof typeof ICON, label: string, go: () => void) => h('button', { type: 'button', class: 'round', 'aria-label': label, title: label, onclick: go }, glyph(name));
const LABEL: Record<string, string> = { car: 'Private cars', jeepney: 'Jeepneys', bus: 'Buses', truck: 'Trucks', tricycle: 'Tricycles', motorcycle: 'Motorcycles' };

type Tool = Kind | 'uturn' | 'light' | 'block' | 'close' | 'oneway' | 'lanes' | 'speed' | 'limit' | 'ban' | 'nolight' | 'clear' | 'nouturn' | 'moveuturn' | 'roundabout' | 'buslane' | 'bays' | 'green' | 'coding' | 'timer';
/** Buttons that start another tool with other settings. */
type Extra_ = Look_ | 'wider';
const AS: Record<Extra_, { tool: Tool; name: string; lanes: number; speed: number; tip: string }> = {
  underpass: { tool: 'tunnel', name: 'Underpass', lanes: 2, speed: 40, tip: 'A short tunnel. Click before the junction, then after it, and the road dips under.' },
  avenue: { tool: 'road', name: 'Avenue', lanes: 6, speed: 50, tip: 'A wide road, three lanes each way. It makes a junction with every street-level road it crosses.' },
  wider: { tool: 'lanes', name: 'Wider road', lanes: 0, speed: 0, tip: 'Click a road to give it one more lane each way.' } };
const NAME: Record<Tool, string> = { road: 'Road', bridge: 'Bridge', tunnel: 'Tunnel', skyway: 'Skyway', ramp: 'Ramp', path: 'Walk + bike bridge', uturn: 'U-turn slot', light: 'Traffic light', block: 'Block a spot', close: 'Block a road', oneway: 'One-way', lanes: 'Lanes', speed: 'Speed limit', limit: 'Limit vehicles', ban: 'Ban a turn', nolight: 'Remove light', clear: 'Clear buildings', nouturn: 'Remove U-turn', moveuturn: 'Move U-turn', roundabout: 'Roundabout', buslane: 'Bus lane', bays: 'Loading bays', green: 'Longer green', coding: 'Number coding', timer: 'Light timer' };
/** The two shelves of the dock, sorted by what people want to do. */
const GROUPS: [string, [string, (Tool | Extra_)[]][]][] = [
  ['Build', [['On the ground', ['road', 'avenue', 'wider', 'buslane', 'bays']], ['Go over', ['bridge', 'skyway', 'ramp', 'path']], ['Go under', ['tunnel', 'underpass']], ['At a junction', ['roundabout', 'light', 'uturn']]]],
  ['Change', [['A road', ['oneway', 'lanes', 'speed', 'limit', 'close', 'block']], ['At a junction', ['timer', 'green', 'ban', 'nouturn', 'moveuturn', 'nolight']], ['Everywhere', ['coding', 'clear']]]]];
/** One line on each tool, shown while the pointer is on its button. */
const HINT: Partial<Record<Tool | Extra_, string>> = { timer: 'Sets how many seconds a traffic light stays green for each road.', bays: 'Jeepneys stop beside the road, so they no longer block a lane.', green: 'Gives a road more green time at its lights. Roads that cross it get less.', coding: 'Lifts number coding, or makes it stricter.', light: 'Adds a traffic light at a junction.', uturn: 'Lets drivers turn back here.', roundabout: 'Turns a junction into a one-way ring, with no traffic light.', buslane: 'Keeps one lane each way for buses and jeepneys.', oneway: 'Makes a road one-way, or turns its direction around.', lanes: 'Adds or removes lanes.', speed: 'Changes the speed limit.', limit: 'Chooses which vehicles may use a road.', close: 'Closes a road to all vehicles.', block: 'Blocks one exact spot.', ban: 'Stops drivers turning from one road into another.', nouturn: 'Closes a U-turn slot.', moveuturn: 'Moves a U-turn slot.', nolight: 'Removes a traffic light.', clear: 'Clears buildings to make room.' };
const BUILD: Record<Kind, { lanes: number; speed: number; oneway: boolean; tip: string }> = {
  road: { lanes: 2, speed: 40, oneway: false, tip: 'It makes a junction with every street-level road it crosses.' }, bridge: { lanes: 2, speed: 50, oneway: false, tip: 'It passes over other roads and joins only at its two ends.' },
  tunnel: { lanes: 4, speed: 60, oneway: false, tip: 'The road ramps down, passes under everything, and comes back up at the other end.' }, skyway: { lanes: 4, speed: 80, oneway: false, tip: 'It passes over everything. Use the Ramp tool to connect it along the way.' },
  ramp: { lanes: 1, speed: 40, oneway: true, tip: 'Click the skyway or bridge, then the road it should reach. It is one-way.' }, path: { lanes: 1, speed: 15, oneway: false, tip: 'For people walking or cycling. It joins only at its two ends.' } };
const cutAt = (l: Pt[], s: number) => cutLine(l, s)[2];
const isKind = (t: Tool): t is Kind => t in BUILD;
const compass = (a: Pt, b: Pt) => ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'][(Math.round(bearing(a, b) / (Math.PI / 4)) + 8) % 8];

const slot = h('main', { class: 'sandbox' }), picker = h('select', { 'aria-label': 'Go to an area', onchange: () => open((picker as HTMLSelectElement).value) }, ...areas.map((a) => h('option', { value: a.id }, a.name)), h('optgroup', { label: 'Every street in' }, ...PLACES.filter((p) => !['BGC', 'Santa Rosa'].includes(p.name)).map((p) => h('option', { value: spotAt(middle(p.name)) }, p.name)).sort((a, b) => a.textContent!.localeCompare(b.textContent!)))) as HTMLSelectElement;
/** The list also shows a spot someone opened by searching or zooming in. */
const pickSpot = (id: string) => { picker.querySelector('option[data-spot]')?.remove(); if (![...picker.options].some((o) => o.value === id)) picker.prepend(h('option', { value: id, 'data-spot': '' }, spotName(id))); picker.value = id; };
/** Search for any street or city. Choosing one opens every street around it. */
const hits = h('ul', { class: 'hits', role: 'listbox', id: 'hits', hidden: true }), seek = h('input', { type: 'search', placeholder: 'Find any street', 'aria-label': 'Find any street or city in Metro Manila', autocomplete: 'off', role: 'combobox', 'aria-controls': 'hits', 'aria-expanded': 'false' }) as HTMLInputElement;
let wanted = 0, first: Found | null = null;
const visit = (f: Found) => { hits.hidden = true; seek.value = ''; seek.blur(); void goTo(f.at); };
const lookUp = async () => {
  const mine = ++wanted; let got: Found[] = []; try { got = await find(seek.value); } catch (e) { console.warn(e); } if (mine !== wanted) return; first = got[0] ?? null; hits.hidden = !seek.value.trim(); seek.setAttribute('aria-expanded', String(!hits.hidden));
  hits.replaceChildren(...(got.length ? got.map((f) => h('li', { role: 'option' }, h('button', { type: 'button', onclick: () => visit(f) }, h('b', {}, f.name), h('span', {}, f.town)))) : [h('li', { class: 'soft' }, 'No street or city with that name in Metro Manila.')]));
};
seek.addEventListener('input', () => void lookUp()); seek.addEventListener('keydown', (e) => { if (e.key === 'Enter' && first) visit(first); if (e.key === 'Escape') { hits.hidden = true; seek.blur(); } }); document.addEventListener('pointerdown', (e) => { if (!finder.contains(e.target as Node)) hits.hidden = true; });
const finder = h('div', { class: 'finder' }, seek, hits);
const about = h('dialog', { class: 'about', 'aria-labelledby': 'about-title' }, h('h2', { id: 'about-title' }, 'About What If Roads'),
  h('p', {}, 'Free to use, with no sign-up and no ads. Change the roads, run the same trips before and after, and see what might happen. Results are estimates from a simple model, not a traffic study.'),
  h('h3', {}, 'Made with open data and open-source tools'), h('ul', {}, ...['Roads, buildings, parks and names: © OpenStreetMap contributors (ODbL), prepared by Overture Maps Foundation', 'Bus stops, train lines, stations, and jeepney and bus routes: © OpenStreetMap contributors (ODbL)', 'Place of the sun: SunCalc (BSD)', 'Satellite photo: contains modified Copernicus Sentinel data 2024–2026, blended by us from clear days', 'Map colours: OpenStreetMap Carto (CC0)', 'Where people live: Meta and CIESIN High Resolution Settlement Layer (CC BY 4.0)', 'Where businesses are: Overture Places, counted per map square', 'Map engine: MapLibre GL and PMTiles (BSD)', 'Map tiles: Tippecanoe (BSD)', '3D vehicles and trees: made for this site', '3D view: three.js (MIT). Building heights are real where OpenStreetMap has them; the rest are drawn low. Bridge heights, trees, street lights and lit windows are only for looks', 'Lettering: Overpass (SIL Open Font Licence)', 'Sounds: Freesound recordings by Tadina, Rubaoliva, sbda, SieuAmThanh, Jummit and Rob_Marion (all CC0)', 'Icons: Lucide (ISC). Lettering: Noto Sans (OFL)'].map((t) => h('li', {}, t))),
  button('Close', () => (about as HTMLDialogElement).close(), { class: 'main' }));
let greet = false; /** The city game being played, if any. */ let game: Game | null = null;
let current: { see(at: Pt): boolean; close(): void; share(): void; load(e: Example): void; tell(words: string): void; play(): void } | null = null;
/** Maps where the goals were checked and can be reached. */
const PLAYABLE = ['makati', 'ortigas-c5'];
async function playGame() { if (picker.value !== PLAYABLE[0]) await open(PLAYABLE[0]); if (picker.value === PLAYABLE[0]) current?.play(); }
/** The mark: a road that bends into a question mark. */
const brand = h('div', { class: 'brand' }); brand.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M11 14.5a9 9 0 1 1 13.6 7.7C21.4 24 20 25.6 20 29" fill="none" stroke="#16222e" stroke-width="8.5" stroke-linecap="round"/><path d="M11 14.5a9 9 0 1 1 13.6 7.7C21.4 24 20 25.6 20 29" fill="none" stroke="#fff" stroke-width="1.3" stroke-dasharray="3 2.6"/><circle cx="20" cy="36.2" r="3.4" fill="#ffd11a" stroke="#16222e" stroke-width="1.4"/></svg>'; brand.append(h('strong', {}, 'What If Roads'), picker);
app.append(h('header', { class: 'site' }, brand, finder, h('span', { class: 'gap' }), button('About', () => (about as HTMLDialogElement).showModal(), { class: 'plain about-open' }), button('Share', () => current?.share())), slot, about);

/** Opens a ready-made idea, changing the area first if needed. */
async function openExample(e: Example) { if (picker.value !== e.area) await open(e.area); if (picker.value === e.area) current?.load(e); }

/** Metres of each road on each map, read the first time someone types a request. */
let index: Record<string, Record<string, number>> | null = null;
/** Does what a sentence asks: opens the right map, makes the changes and runs the test. */
async function request(words: string, hasEdits: boolean): Promise<string | null> {
  try { index ??= await (await fetch('./data/names.json')).json(); } catch (e) { console.warn(e); }
  const id = index && bestMap(words, index, areas, picker.value); if (id && id !== picker.value) { if (hasEdits) return id; await open(id); if (picker.value !== id) return null; } current?.tell(words); return null;
}

/** Shows a place with all its streets: on this map when it covers the place, otherwise on a new one. */
async function goTo(at: Pt) { if (!current?.see(at)) { await open(spotAt(at)); current?.see(at); } }

async function open(id: string, edits: Edit[] = [], mapDate?: string | null, notice?: string) {
  document.body.classList.remove('playing'); game = null; // the game belongs to one map; it can be continued there
  slot.classList.remove('greeting'); // leaving the welcome screen for another place must bring the buttons back
  if (spotBox(id)) {
    current?.close(); current = null; pickSpot(id); slot.replaceChildren(h('p', { class: 'loading', role: 'status' }, 'Loading every street here…')); const mine = id;
    try { const map = await withRoutes(await loadSpot(id)); if (picker.value === mine) current = sandbox(map, edits, mapDate, notice); } catch (e) { console.error(e); if (picker.value === mine) slot.replaceChildren(h('p', { class: 'loading', role: 'alert' }, 'These streets could not be loaded. Check your connection and reload the page.')); } return;
  }
  const area = areas.find((a) => a.id === id) ?? areas[0]; if (area.id !== id) { edits = []; notice = 'That link points to an area this site does not have, so here is Metro Manila.'; }
  current?.close(); current = null; picker.value = area.id; picker.querySelector('option[data-spot]')?.remove(); slot.replaceChildren(h('p', { class: 'loading', role: 'status' }, `Loading the roads of ${area.name}…`));
  try {
    const r = await fetch(`./data/${area.id}.json`); if (!r.ok) throw new Error(String(r.status));
    current = sandbox(await withRoutes(openMap(await r.json())), edits, mapDate, notice);
  } catch (e) { console.error(e); slot.replaceChildren(h('p', { class: 'loading', role: 'alert' }, `The roads of ${area.name} could not be loaded. Check your connection and reload the page.`)); }
}

/** Things in the 3D view that anyone can switch off. */
const EXTRAS: [Extra, string][] = [['trees', 'Trees'], ['trains', 'Trains'], ['people', 'People'], ['lights', 'Street lights'], ['shadows', 'Shadows'], ['names', 'Names']];
/** The city starts at the visitor's own time of day. */
const hourNow = (): Mood['hour'] => { const t = new Date().getHours(); return t >= 6 && t < 17 ? 'day' : t >= 17 && t < 19 ? 'sunset' : 'night'; };
/** A safe first choice of 3D detail for this computer. */
function startQuality(): Mood['quality'] {
  const n = navigator as Navigator & { deviceMemory?: number }; if ((n.hardwareConcurrency ?? 8) < 4 || (n.deviceMemory ?? 8) < 4 || matchMedia('(pointer: coarse)').matches) return 'low';
  try { const g = document.createElement('canvas').getContext('webgl')!, x = g.getExtension('WEBGL_debug_renderer_info'), name = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return 'low'; } catch { return 'low'; } return 'medium';
}

function sandbox(map: MapData, edits: Edit[], mapDate?: string | null, notice?: string) {
  let net: Network = buildNetwork(map, edits); const baseNet = buildNetwork(map), baseFlow = buildFlow(baseNet), stale = !!mapDate && mapDate !== map.osmTimestamp;
  let past: Edit[][] = [], future: Edit[][] = [], tool: Tool | null = null, style: Extra_ | null = null, ring = 20, stops: DrawPt[] = [], legs: Leg[] = [], tip: DrawPt | null = null, ghost: Leg | null = null, straight = false, lanes = 2, speed = 40, mask = ALL_VEHICLES, oneway = false, whole = false, chosen: Piece | null = null, cut = 0, when: When = RUSH, dir: 1 | -1 = 1;
  let story: Example | null = null;
  let result: Result | null = null, workers: Worker[] = [], frame = 0, side: 'before' | 'after' = 'after', playing = true;
  /** One worker for each test day. They start as soon as the map opens and follow every change, so traffic is always live and a result is often ready before anyone asks. */
  let crew: Worker[] = [], ahead = '', turn_ = 0, days: Day[] = [], parts: number[] = [], today: Live | null = null, live: Live | null = null, track: number[] = [], broken = ''; const DAYS = 3;
  const fire = () => { crew.forEach((w) => w.terminate()); crew = []; };
  const end = () => { workers = []; };
  const say = (w: Worker, m: Ask) => w.postMessage(m);
  /** Sends the newest idea to every test day. Work on an older idea is dropped. */
  const follow = () => { turn_++; days = []; parts = new Array(DAYS).fill(0); live = null; track = []; broken = ''; crew.forEach((w) => say(w, { edits, turn: turn_ })); };
  const prepare = () => {
    const more = busier(game), now = `${when.id} ${more}`; if (crew.length && ahead === now) return; fire(); ahead = now; today = null;
    crew = Array.from({ length: DAYS }, (_, day) => {
      const w = new Worker(new URL('./sim/worker.ts', import.meta.url), { type: 'module' }), fail = (m: string) => { broken = m; if (workers.length) { end(); panel(); } meter(); };
      w.onerror = (e) => fail(e.message || 'the page ran out of room');
      w.onmessage = ({ data }: MessageEvent<Tell>) => {
        if ('error' in data) return fail(data.error); if ('today' in data) { today = data.today; if (!result) flow(); return meter(); } if (data.turn !== turn_) return;
        if ('live' in data) { live = data.live; track.push(live.after); if (!result) flow(); } else if ('day' in data) { days.push(data.day); parts[day] = 1; } else parts[day] = data.share;
        if (days.length === DAYS && workers.length) return reveal(); meter();
      };
      say(w, { map: { ...map, buildings: [], water: [], rivers: [] }, busy: when.busy * more, out: when.out, day }); return w;
    }); follow();
  };
  const host = h('div', { class: 'gl' }), box = h('section', { class: 'panel', 'aria-label': 'Toolbox' }), key = h('div', { class: 'key', hidden: true }), clockText = h('div', { class: 'clock', hidden: true }), bubble = h('div', { class: 'bubble', hidden: true, 'aria-hidden': 'true' }), guide = h('div', { class: 'guide', hidden: true, role: 'status' });
  const undo = iconButton('undo', 'Undo', () => { if (stops.length) { stops.pop(); legs.pop(); ghost = tip = null; sketch(); return panel(); } const p = past.pop(); if (p) { future.push(edits); edits = p; changed(); } });
  const redo = iconButton('redo', 'Redo', () => { const p = future.pop(); if (p) { past.push(edits); edits = p; changed(); } });
  const reset = iconButton('trash', 'Reset: remove all changes', () => { if (edits.length || stops.length) { if (edits.length) past.push(edits); future = []; edits = []; stop(); changed(); toast('All changes removed. Undo brings them back.'); } });
  /** How the map looks is remembered for the next visit. `tilt` stays unset until someone chooses, so new bridges may open in 3D by themselves. */
  const look: Look & { tilt?: boolean; top?: boolean; aerial?: boolean; photo?: boolean; hour: Mood['hour']; rain: boolean; hide: Extra[]; sound?: boolean; quality?: Mood['quality'] } = { buildings: 'simple', roads: 'plain', hour: hourNow(), rain: false, hide: [] }; try { const s = JSON.parse(localStorage.getItem('look') ?? '{}'); if (['simple', 'detailed', 'none'].includes(s.buildings)) look.buildings = s.buildings; if (['plain', 'map', 'lanes'].includes(s.roads)) look.roads = s.roads; if (typeof s.tilt === 'boolean') look.tilt = s.tilt; if (['day', 'sunset', 'night'].includes(s.hour)) look.hour = s.hour; if (['low', 'medium', 'high'].includes(s.quality)) look.quality = s.quality; look.rain = s.rain === true; look.top = s.top === true; look.photo = s.photo === true; look.aerial = s.aerial === true; look.sound = s.sound === true; if (Array.isArray(s.hide)) look.hide = EXTRAS.map((e) => e[0]).filter((e) => s.hide.includes(e)); } catch { /* storage is off */ }
  const keep = () => { try { localStorage.setItem('look', JSON.stringify(look)); } catch { /* storage is off */ } };
  /** Medium suits most computers. Weak ones start on Low, and anyone can choose. */
  let level: Mood['quality'] = look.quality ?? startQuality(); const mood = (): Mood => ({ clock: look.hour === 'sunset' ? 17.2 : when.sky === 'day' ? { morning: 7.5, noon: 12 }[when.id] ?? 9 : 9, hour: look.hour, rain: look.rain, quality: level, hide: look.hide });
  const aerial = (on: boolean) => { look.aerial = view.aerial = on; tilt(true, true); };
  const tilt = (on: boolean, top = false) => { look.tilt = on; look.top = top; keep(); void view.tilt(on, undefined, top, true); press(); };
  /** Three ways to look at the map, always in sight: a plain map, simple white blocks from straight above, and 3D. */
  const looksAt = h('div', { class: 'views', role: 'group', 'aria-label': 'View' }), views: [string, string, () => boolean, () => void][] = [['Map', 'Plain map', () => !view.solid, () => tilt(false)], ['Top', 'Top view with simple blocks', () => view.top, () => tilt(true, true)], ['3D', '3D view', () => view.solid && !view.top, () => tilt(true)]], press = () => { looksAt.replaceChildren(...views.map(([n, t, on, go]) => button(n, go, { 'aria-label': t, title: t, 'aria-pressed': on() }))); left.hidden = right.hidden = !view.solid; hear(); looks(); };
  /** Browsers only allow sound after a click, so it starts with the first one. */
  const noise = new Sound(), hear = () => { noise.level('traffic', result ? 0.5 : 0.16); noise.level('rain', look.rain && view.solid ? 0.45 : 0); }, ear = iconButton(look.sound ? 'sound' : 'mute', 'Sound', () => { look.sound = !noise.on; keep(); tune(); }), tune = () => { noise.toggle(!!look.sound); ear.replaceChildren(glyph(look.sound ? 'sound' : 'mute')); ear.setAttribute('aria-pressed', String(!!look.sound)); hear(); };
  ear.setAttribute('aria-pressed', String(!!look.sound)); if (look.sound) addEventListener('pointerdown', () => tune(), { once: true });
  const left = iconButton('turnleft', 'Turn the view left', () => view.turn(-45)), right = iconButton('turnright', 'Turn the view right', () => view.turn(45)); left.hidden = right.hidden = true;
  const photo = iconButton('satellite', 'Satellite photo', () => shoot(!view.photo)), shoot = (on: boolean) => { look.photo = on; keep(); void view.satellite(on); photo.setAttribute('aria-pressed', String(on)); looks(); if (on && view.zoom > 15.5) toast('Satellite photo on. Each dot is 10 metres wide, so it is sharpest zoomed out.'); }; photo.setAttribute('aria-pressed', String(!!look.photo));
  const card = h('div', { class: 'looks', role: 'group', 'aria-label': 'How the map looks', hidden: true }), eye = iconButton('eye', 'View options', () => { card.hidden = !card.hidden; eye.setAttribute('aria-expanded', String(!card.hidden)); looks(); }); eye.setAttribute('aria-expanded', 'false');
  const looks = () => {
    if (card.hidden) return; const row = (name: string, items: [string, boolean, () => void][]) => h('div', { class: 'looks-row' }, h('b', {}, name), h('div', { class: 'seg' }, ...items.map(([n, on, go], i) => button(n, () => { go(); looks(); card.querySelectorAll<HTMLElement>(`[data-row="${name}"]`)[i]?.focus(); }, { 'aria-pressed': on, 'data-row': name }))));
    const wear = (part: Partial<Look>) => () => { Object.assign(look, part); keep(); void view.dress(look); };
    const air = (part: Partial<typeof look>) => () => { Object.assign(look, part); if (part.quality) level = part.quality; keep(); view.setMood(mood()); hear(); if (!view.solid) tilt(true); };
    card.replaceChildren(row('View', [['Map', !view.solid, () => tilt(false)], ['3D', view.solid && !view.top, () => tilt(true)], ['Top', view.top, () => tilt(true, true)]]),
      ...(view.top ? [row('Top colours', [['White', !look.aerial, () => aerial(false)], ['From the air', !!look.aerial, () => aerial(true)]])] : []),
      row('Ground', [['Map', !view.photo, () => shoot(false)], ['Satellite photo', view.photo, () => shoot(true)]]),
      row('Routes: jeepney orange, bus blue', [['Hidden', !view.lines, () => { view.lines = false; view.routes(); }], ['Shown', view.lines, () => { view.lines = true; view.routes(); }]]),
      row('Time', [['Day', look.hour === 'day', air({ hour: 'day' })], ['Sunset', look.hour === 'sunset', air({ hour: 'sunset' })], ['Night', look.hour === 'night', air({ hour: 'night' })]]),
      row('Weather', [['Clear', !look.rain, air({ rain: false })], ['Rain', look.rain, air({ rain: true })]]),
      row('3D detail', [['Low', level === 'low', air({ quality: 'low' })], ['Medium', level === 'medium', air({ quality: 'medium' })], ['High', level === 'high', air({ quality: 'high' })]]),
      h('div', { class: 'looks-row' }, h('b', {}, 'Show'), h('div', { class: 'row' }, ...EXTRAS.map(([e, n], i) => button(n, () => { look.hide = look.hide.includes(e) ? look.hide.filter((x) => x !== e) : [...look.hide, e]; keep(); view.setMood(mood()); looks(); card.querySelectorAll<HTMLElement>('.extra')[i]?.focus(); }, { class: 'chip extra', 'aria-pressed': !look.hide.includes(e) })))),
      row('Buildings', [['Simple', look.buildings === 'simple', wear({ buildings: 'simple' })], ['Detailed', look.buildings === 'detailed', wear({ buildings: 'detailed' })], ['Hidden', look.buildings === 'none', wear({ buildings: 'none' })]]),
      row('Style', [['Clean', look.roads === 'plain', wear({ roads: 'plain' })], ['Colours', look.roads === 'map', wear({ roads: 'map' })], ['Lane lines', look.roads === 'lanes', wear({ roads: 'lanes' })]]),
      h('div', { class: 'looks-row' }, h('b', {}, 'Kinds of road'), h('div', { class: `kinds ${look.roads === 'plain' ? 'clean' : ''}` }, ...[['k7', 'Expressway'], ['k5', 'Main road'], ['k3', 'Street'], ['kb', 'Bridge or flyover'], ['kt', 'Tunnel'], ['kp', 'Walking path']].map(([c, n]) => h('span', {}, h('i', { class: c }), n)))));
  };
  const area = h('div', { class: 'map', role: 'region', 'aria-label': `Map of ${map.name}` }, host, h('div', { class: 'side' }, undo, redo, reset, looksAt, photo, left, right, eye, ear), card, key, clockText, bubble, guide);
  /** Every tool along the bottom, as in a city-building game, with the big button at the end. */
  let shelf = 0; const kindRow = h('div', { class: 'kind', role: 'group', 'aria-label': 'Tools' }), toolRow = h('div', { class: 'tools' }), testIt = button('Test it', () => test(), { class: 'main' }), rush = h('select', { 'aria-label': 'Time of day', title: 'Time of day', onchange: () => { when = TIMES.find((t) => t.id === (rush as HTMLSelectElement).value) ?? RUSH; look.hour = when.sky; keep(); view.setMood(mood()); prepare(); meter(); clock(); } }, ...TIMES.map((t) => h('option', { value: t.id, selected: t === RUSH }, `${t.name}, ${t.at}`))) as HTMLSelectElement;
  const dock = h('nav', { class: 'dock', 'aria-label': 'Building tools' }, kindRow, toolRow, h('div', { class: 'go' }, testIt, rush));
  const stock = () => {
    dock.hidden = !!result || workers.length > 0; testIt.toggleAttribute('disabled', !edits.length); testIt.title = edits.length ? '' : 'Change a road first';
    kindRow.replaceChildren(...GROUPS.map(([g], i) => button(g, () => { shelf = i; stock(); }, { 'aria-pressed': shelf === i })));
    toolRow.replaceChildren(...GROUPS[shelf][1].map(([family, list]) => h('div', { class: 'family', role: 'group', 'aria-label': family }, h('span', { class: 'cap', 'aria-hidden': 'true' }, family), h('div', {}, ...list.map((t) => { const on = (style ?? tool) === t, name = t in AS ? AS[t as Extra_].name : NAME[t as Tool], hint = HINT[t] ?? (t in AS ? AS[t as Extra_].tip : BUILD[t as Kind]?.tip) ?? ''; return h('button', { type: 'button', 'aria-pressed': on, onclick: () => { tips.hidden = true; on ? (stop(), panel()) : start(t); }, onpointerenter: (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), a = area.getBoundingClientRect(); tips.replaceChildren(h('b', {}, name), hint); tips.hidden = false; tips.style.left = `${Math.max(140, Math.min(a.width - 140, r.left - a.left + r.width / 2))}px`; }, onpointerleave: () => { tips.hidden = true; } }, glyph(t), name); })))));
  };
  const tips = h('div', { class: 'tips', hidden: true, 'aria-hidden': 'true' }); area.append(tips);
  slot.replaceChildren(area, box, dock);
  const file = map.id === 'nuvali' ? 'nuvali' : 'metro-manila', view = new MapView(host, map, file);
  let ground: Land | null = null; const loaded = new Set<string>();
  /** The land under the map, worked out the first time someone builds. */
  const land = () => { if (!ground) { const [s, w, n, e] = map.bbox; ground = new Land(boxOf([net.proj.to([w, s]), net.proj.to([e, n])]), baseNet, map.water.map((r) => r.map(net.proj.to))); ground.add(map.buildings.map((r) => r.map(net.proj.to))); } return ground; };
  /** On the whole-Metro map, buildings are fetched around the place where someone builds. */
  const fetchLand = async (pts: Pt[]) => {
    if (map.buildings.length) return true; const jobs = tilesNear(file, pts); if (!jobs) return false;
    let more = false; await Promise.all(jobs.filter((j) => !loaded.has(j.key)).map(async (j) => { loaded.add(j.key); try { const got = await j.shapes; land().add(got.map((r) => r.map(net.proj.to))); more ||= got.length > 0; } catch (e) { loaded.delete(j.key); console.warn(e); } })); return more;
  };
  /** Buildings removed by the current idea. */
  let gone: number[] = [], turn = 0;
  async function clearLand() {
    const mine = ++turn, adds = edits.filter((e) => e.type === 'add'), boxes = edits.filter((e) => e.type === 'clear'); if (!adds.length && !boxes.length && !ground) { gone = []; return; }
    await fetchLand(edits.flatMap((e) => (e.type === 'add' ? e.pts.map((d) => d.p) : e.type === 'clear' ? [[e.box[0], e.box[1]], [e.box[2], e.box[3]]] as Pt[] : []))); if (mine !== turn) return; const L = land();
    const ids = new Set(boxes.flatMap((e) => (e.type === 'clear' ? L.within(boxOf([net.proj.to([e.box[0], e.box[1]]), net.proj.to([e.box[2], e.box[3]])])) : [])));
    for (const e of adds) if (e.type === 'add') for (const k of L.hits(e.kind, e.pts.map((d) => net.proj.to(d.p)), e.lanes, true)) ids.add(k);
    const was = gone.length; gone = [...ids]; L.setGone(gone); view.cleared(gone, gone.map((k) => L.shapes[k])); if (was !== gone.length && !result && !workers.length) panel();
  }
  const many = (n: number) => `${n.toLocaleString()} building${n === 1 ? '' : 's'}`;
  const toast = (t: string) => { area.querySelector('.toast')?.remove(); const e = h('div', { class: 'toast', role: 'status' }, t); area.append(e); setTimeout(() => e.remove(), 4500); };
  const nextId = () => Math.max(0, ...edits.map((e) => e.id), ...past.flat().map((e) => e.id), ...future.flat().map((e) => e.id)) + 1;
  const link = () => `${location.origin}${location.pathname}#i=${encodeIdea({ area: map.id, map: map.osmTimestamp, edits })}`;
  const roadName = (t: string) => (t.startsWith('in:') ? `every street ${t.length > 3 ? `in ${t.slice(3)}` : 'on this map'}` : t.startsWith('road:') ? `all of ${t.slice(5)}` : t.startsWith('n') ? 'your new road' : baseNet.pieces.find((p) => p.key === t)?.name ?? 'unnamed road');
  const slotKeys = new Map(openings(baseNet).map((o) => [o.piece.key, o.road]));
  const limited = (mask: number, road: string) => { const no = VEHICLES.filter((v) => !(mask & bit(v))), yes = VEHICLES.filter((v) => mask & bit(v)), list = (l: readonly (typeof VEHICLES)[number][]) => l.map((v) => LABEL[v].toLowerCase()).join(', '); return no.length <= 3 ? `No ${list(no)}: ${road}` : `Only ${list(yes)}: ${road}`; };
  const describe = (e: Edit) => (e.type === 'close' && slotKeys.has(e.target) ? `U-turn on ${slotKeys.get(e.target)} removed` : e.type === 'add' ? `New ${(e.as ? AS[e.as].name : NAME[e.kind]).toLowerCase()}` : e.type === 'roundabout' ? 'New roundabout' : e.type === 'light' ? (e.on ? 'New traffic light' : 'Traffic light removed') : e.type === 'uturn' ? 'U-turn slot' : e.type === 'block' ? 'Spot blocked' : e.type === 'clear' ? 'Buildings cleared' : e.type === 'timer' ? `Light timer: ${e.main} s green for ${e.road ?? 'the main road'}, ${e.side} s for the rest` : e.type === 'coding' ? (e.rule === 'none' ? 'Number coding lifted' : 'Odd-even number coding') : e.type === 'ban' ? `No turn: ${roadName(e.from)} to ${roadName(e.to)}`
    : e.type === 'limit' ? limited(e.mask, roadName(e.target)) : e.type === 'lanes' ? `${e.lanes} lane${e.lanes > 1 ? 's' : ''}: ${roadName(e.target)}` : e.type === 'speed' ? `${e.speed} km/h: ${roadName(e.target)}`
    : `${{ close: 'Blocked', oneway: 'One-way', lanes: 'Lanes', speed: 'Speed limit', limit: 'Vehicles limited', buslane: 'Bus lane', bays: 'Loading bays', green: 'Longer green light' }[e.type]}: ${roadName(e.target)}`);

  const wasDir = new Map(baseNet.pieces.map((p) => [p.key, p.dir])), turned = () => net.pieces.filter((p) => !p.isNew && p.dir !== (wasDir.get(p.key) ?? 0)).map((p) => p.key);
  /** What the box could not do, and what an "everything one-way" change did. */
  let missed: string[] = [], typed = '';
  const planned = () => { const { made, kept } = net.plan, km = (m: number) => `${Math.round(m / 1000)} km`; return made + kept > 0 ? `${km(made)} of streets become one-way. ${km(kept)} stay two-way because they are dead ends or the only way out.` : ''; };
  const askBox = () => {
    const field = h('textarea', { rows: 2, maxlength: 4000, 'aria-label': 'Tell it what to change', placeholder: 'Make everything in Makati one-way', oninput: () => { typed = field.value; prepare(); } }) as HTMLTextAreaElement; field.value = typed;
    const go = async () => { const words = field.value.trim() || field.placeholder; if (looksLikeCode(words)) return unpack(words); typed = words; const id = await request(words, edits.length > 0); if (id) { missed = [`That is on another map: ${areas.find((a) => a.id === id)!.name}. Share or reset this idea first, then ask again.`]; panel(); } };
    field.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void go(); } });
    return h('div', { class: 'group ask' }, h('h2', {}, 'Tell it what to change'), field, button('Do it and test', () => void go(), { class: 'main' }), ...missed.map(warn),
      h('details', {}, h('summary', {}, 'Plan it with your own AI'), h('p', { class: 'soft' }, 'Copy this map’s roads and rules into any AI chat, then paste its answer above. The AI never touches this site.'), button('Copy for my AI', async () => { try { await navigator.clipboard.writeText(brief(baseNet, map.name, typed)); toast('Copied. Paste it into your AI, then paste its answer here.'); } catch { toast('Your browser blocked copying. Allow clipboard access and try again.'); } })));
  };
  /** Opens a pasted code or link. */
  const unpack = (text: string) => { const idea = fromCode(text); if (!idea) return toast('That code is broken or incomplete. Copy all of it and try again.'); void open(idea.area, idea.edits, idea.map); };
  const pack = () => encodeIdea({ area: map.id, map: map.osmTimestamp, edits });
  const copyCode = async (code: string) => { try { await navigator.clipboard.writeText(asCode(code)); toast('Code copied. Paste it here on any computer to open the idea again.'); } catch { toast('Your browser blocked copying. Allow clipboard access and try again.'); } };
  const title = () => story?.title ?? (edits.length === 1 ? describe(edits[0]) : `${edits.length} changes, ${map.name}`);
  /** Asks for a name, then keeps the idea in this browser. */
  function keepIdea() {
    if (!edits.length) return toast('Make a change first, then save it.'); const field = h('input', { type: 'text', maxlength: 60, id: 'idea-name', value: title() }) as HTMLInputElement, dialog = h('dialog', { class: 'about', 'aria-labelledby': 'save-title' }) as HTMLDialogElement;
    const go = () => { const ok = save({ name: field.value.trim() || title(), code: pack(), place: map.name, result: result ? lead(result.report) : '', when: Date.now() }); dialog.close(); toast(ok ? 'Saved. Find it under “My ideas”.' : 'Your browser does not allow saving here. Copy the code instead.'); if (!result) panel(); };
    field.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }); dialog.addEventListener('close', () => dialog.remove());
    dialog.append(h('h2', { id: 'save-title' }, 'Save this idea'), h('label', { for: 'idea-name' }, 'Name', field), h('p', { class: 'soft' }, 'It stays in this browser. To open it on another computer, copy its code.'), h('div', { class: 'row fill' }, button('Copy code', () => void copyCode(pack())), button('Save', go, { class: 'main' }))); document.body.append(dialog); dialog.showModal(); field.select();
  }
  /** A clean map again. Undo brings the last idea back. */
  function fresh() { if (game) return begin(); if (edits.length) past.push(edits); future = []; edits = []; story = null; typed = ''; missed = []; result = null; playing = true; stop(); changed(); toast('New idea started. Undo brings the last one back.'); }
  /** Saved ideas, and a box for a code. */
  const shelfBox = () => {
    const list = saves(), field = h('input', { type: 'text', placeholder: 'Paste a code or link', 'aria-label': 'Paste a code or link', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') unpack(field.value); } }) as HTMLInputElement;
    return h('details', { class: 'saved' }, h('summary', {}, list.length ? `My ideas (${list.length})` : 'My ideas'), ...(list.length ? [h('ul', {}, ...list.map((s) => h('li', {}, h('button', { type: 'button', class: 'plain', onclick: () => unpack(asCode(s.code)) }, h('b', {}, s.name), h('span', {}, [s.result, s.place].filter(Boolean).join(' · '))), h('button', { type: 'button', class: 'plain', 'aria-label': `Copy the code of ${s.name}`, title: 'Copy code', onclick: () => void copyCode(s.code) }, glyph('copy')), h('button', { type: 'button', class: 'plain', 'aria-label': `Delete ${s.name}`, title: 'Delete', onclick: () => { if (confirm(`Delete “${s.name}”?`)) { forget(s.code); panel(); } } }, glyph('x')))))] : [h('p', { class: 'soft' }, 'Nothing saved yet.')]), h('div', { class: 'paste' }, field, button('Open', () => unpack(field.value))));
  };
  const tell = (words: string) => {
    if (looksLikeCode(words)) return unpack(words);
    typed = words; const r = ask(words, net, nextId()); missed = r.missed; if (!r.edits.length) return panel();
    past.push(edits); future = []; stop(); edits = [...edits, ...r.edits].slice(-200); story = null; changed(); arrive(); test();
  };
  const pins = (): Pin[] => edits.flatMap((e): Pin[] => {

      if (e.type === 'uturn' || e.type === 'block' || e.type === 'light' || e.type === 'roundabout') return [{ p: e.type === 'roundabout' ? net.proj.from(net.rounds.find((q) => q.id === e.id)?.at ?? net.proj.to(e.at.p)) : e.at.p, icon: ICON[e.type === 'light' ? (e.on ? 'light' : 'nolight') : e.type], label: describe(e), go: () => mineMenu(e, net.proj.to(e.at.p)) }];
      if (e.type === 'timer') return [{ p: e.at.p, icon: tick(e.main, e.side), label: describe(e), go: () => mineMenu(e, net.proj.to(e.at.p)) }];
      if (e.type === 'ban') { const a = net.pieces.find((p) => p.key === e.from), b = net.pieces.find((p) => p.key === e.to), n = a && b && [a.a, a.b].find((q) => q === b.a || q === b.b); return n ? [{ p: net.proj.from(net.xy[n]), icon: ICON.ban, label: describe(e), go: () => mineMenu(e, net.xy[n]) }] : []; }
      return [];
  });
  function changed() {
    if (game && !game.over && past.length && edits.length && purse() < 0 && edits !== past[past.length - 1] && spent(edits, baseNet) > spent(past[past.length - 1], baseNet)) { const short = -purse(); edits = past.pop()!; toast(`Not enough money: ${pesos(short)} short. Try something smaller, or wait for next year.`); }
    result = null; key.hidden = clockText.hidden = true; net = buildNetwork(map, edits); if (crew.length) follow();
    const touched = new Set(edits.flatMap((e) => ('target' in e && e.type !== 'close' ? (e.target.startsWith('in:') ? turned() : e.target.startsWith('road:') ? net.pieces.filter((p) => p.name === e.target.slice(5)).map((p) => p.key) : [e.target]) : [])));
    view.setNet(net, touched, edits); chosen = null; view.pick([]);
    view.setPins(pins());
    const lost = edits.length ? cutOff(baseFlow, buildFlow(net)) : []; cut = lost.length; void clearLand(); view.alerts(lost.map((n) => net.xy[n] as Pt));
    history.replaceState(null, '', edits.length ? link() : `${location.pathname}#a=${map.id}`); flow(); panel();
  }
  /** Several changes that belong together, so one Undo takes them all back. */
  const commitAll = (list: Edit[]) => { past.push(edits); future = []; edits = [...edits, ...list].slice(-200); stop(); changed(); };
  /** The road being reshaped, if any. It keeps its number, so ramps joined to it stay joined. */
  let reshaping: Edit | null = null;
  const reshape = (e: Edit) => {
    if (e.type !== 'add') return; menu.hidden = true; start(e.as ?? e.kind); reshaping = e; ({ lanes, speed } = e); oneway = !!e.oneway; chose = true; mask = e.mask ?? mask; straight = true; stops = e.pts.map((d) => ({ ...d }));
    view.setNet(buildNetwork(map, edits.filter((q) => q !== e)), new Set(), edits.filter((q) => q !== e)); for (const k of land().hits(e.kind, e.pts.map((d) => net.proj.to(d.p)), e.lanes, true)) agreed.add(k); reroute(); sketch(); panel(); toast('Drag the dots or the road to move it. Click further to make it longer. Then press Build it.');
  };
  const commit = (e: Edit) => { const was = reshaping; reshaping = null; past.push(edits); future = []; edits = was && e.type === 'add' ? edits.map((q) => (q === was ? { ...e, id: was.id } : q)) : [...edits, e]; if (was && e.type === 'add') e = { ...e, id: was.id }; const again = tool && !was && (isKind(tool) || tool === 'clear') ? tool : null, as = style; stop(); tool = again; if (again) style = as; changed();
    if (e.type === 'add') noise.build(3600); else noise.once('click');
    if (e.type === 'add') { const at = view.best(e); if (HIGH.has(e.kind) && (look.tilt ?? true)) { void view.tilt(true, at, view.top, false, e.kind === 'tunnel' ? 18 : 16.6).then(() => { if (e.type === 'add') { if (e.kind === 'tunnel') view.peek(e); view.construct(e); } }); press(); } else { view.focus(at); view.construct(e); } } };
  const HIGH = new Set<Kind>(['bridge', 'skyway', 'ramp', 'path', 'tunnel']);
  let more = false;
  const points = (withTip = false): DrawPt[] => { const all = withTip && ghost && tip ? [...legs, ghost] : legs, ends = withTip && ghost && tip ? [...stops, tip] : stops; return ends.length ? [ends[0], ...all.flatMap((l, i) => [...l.pts.slice(1, -1).map((p) => ({ p: net.proj.from(p) })), ends[i + 1]])] : []; };
  const inWay = (withTip = false) => (stops.length ? [...new Set([...legs, ...(withTip && ghost ? [ghost] : [])].flatMap((l) => l.hits))] : []);
  /** Buildings the player has agreed to clear for the road being drawn. */
  let agreed = new Set<number>();
  const blocked = (withTip = false) => inWay(withTip).filter((k) => !agreed.has(k));
  const wet = () => legs.some((l) => l.wet);
  const sketch = () => { const pts = points(true); const bad = blocked(true); view.doomed(bad.map((k) => land().shapes[k])); if (stops.length) { const ids = [...new Set([...gone, ...agreed])]; view.cleared(ids, ids.map((k) => land().shapes[k])); } view.sketch(tip && ghost ? [...stops, tip] : stops, stops, pts.length > 1 ? { id: 0, type: 'add', kind: tool as Kind, pts, lanes, speed, oneway } : undefined, bad.length > 0 || wet() || !!ghost?.wet); };
  const leg = (a: DrawPt, b: DrawPt) => land().route(tool as Kind, net.proj.to(a.p), net.proj.to(b.p), lanes, straight);
  const reroute = () => { legs = stops.slice(1).map((s, i) => leg(stops[i], s)); };
  /** Whether the road being drawn stays on one side of a divided road. Then it runs one-way with that side's traffic, unless someone chose the direction. */
  let chose = false, rising = false;
  /** A ramp may be drawn from either end. An on-ramp runs up to the raised road and a down ramp runs away from it, whichever was clicked first. */
  const flips = () => { if (tool !== 'ramp' || stops.length < 2) return false; const high = (d: DrawPt) => { const p = net.pieces.find((q) => q.key === d.on); return !p || !p.bridge ? 0 : Math.max(1, p.layer) + (p.cls.startsWith('motorway') ? 0.5 : 0); }, a = high(stops[0]), b = high(stops[stops.length - 1]); return a === b ? rising : a > b === rising; }; const beside = () => (chose || !tool || !['road', 'bridge', 'tunnel', 'skyway'].includes(tool) ? 0 : sameSide(net, points()));
  const build = () => { const to = finish(); if (to) { sketch(); if (blocked().length) { panel(); return toast(`Carried on to ${to}, but buildings are in the way there.`); } toast(`Joined to ${to} for you.`); } const side = beside(), pts = side < 0 || flips() ? points().reverse() : points(); if (pts.length < 2 || wet() || !mask || blocked().length) return; const t = tool as Kind; commit({ id: nextId(), type: 'add', kind: t, pts, lanes: side && style !== 'underpass' ? Math.max(1, Math.ceil(lanes / 2)) : lanes, speed, ...(style && style !== 'wider' ? { as: style } : {}), ...(pts.length > 2 ? { curve: true } : {}), ...(oneway || side ? { oneway: true } : {}), ...(t === 'path' ? {} : { mask }) }); };
  /** Fetches buildings if needed, then works the route out again. */
  const settle = (pts: DrawPt[]) => { void fetchLand(pts.map((d) => d.p)).then((more) => { if (more && stops.length && tool && isKind(tool)) { reroute(); sketch(); panel(); } }); };
  /** What a new road may join at this point. */
  const joins = (at: Pt, t: Kind) => (p: Piece) => (t === 'path' ? p.walk : p.mask > 0 && !p.uturn) && !p.closed && !((t === 'road' || t === 'path') && (p.bridge || p.tunnel) && project(p.line, at).along > 12 && project([...p.line].reverse(), at).along > 12);
  /** New roads pull towards the nearest road like a magnet, from `PULL` pixels away, and towards a corner or street end when one is close. */
  const PULL = 46, CORNER = 26, joinAt = (at: Pt, t: Kind, pull = PULL) => {
    const q = view.hit(at, joins(at, t), pull); if (!q || t === 'ramp') return q; // a ramp joins between corners, where cars can merge
    let near = Math.min(28, CORNER / view.scale), spot: Pt | null = null; for (const n of [q.piece.a, q.piece.b]) { const p = net.xy[n], d = Math.hypot(p[0] - q.at[0], p[1] - q.at[1]); if (d < near) { near = d; spot = p; } } return spot ? { ...q, at: spot } : q;
  };
  const snapped = (at: Pt, t: Kind): DrawPt => { const q = joinAt(at, t); return q ? { p: net.proj.from(q.at), on: q.piece.key } : { p: net.proj.from(at) }; };
  const nameOf = (d: DrawPt) => net.pieces.find((z) => z.key === d.on)?.name ?? 'this road';
  /** The ring and the lit road that show where the pointer would join. */
  const pullTo = (d: DrawPt | null) => { const p = d?.on ? net.pieces.filter((q) => q.key === d.on) : [], at = d && net.proj.to(d.p); view.magnet(d?.on ? at : null, p.length ? p.reduce((a, b) => (project(b.line, at!).away < project(a.line, at!).away ? b : a)) : undefined); };
  /** An end that stops short of a road is carried on to it, up to this many metres, so nobody builds a road to nowhere by accident. */
  const REACH = 150, finish = (): string => {
    const t = tool as Kind; for (const last of [true, false]) {
      const i = last ? stops.length - 1 : 0, end = stops[i]; if (!end || end.on) continue; const q = joinAt(net.proj.to(end.p), t, REACH * view.scale); if (!q) continue;
      const to: DrawPt = { p: net.proj.from(q.at), on: q.piece.key }, more = last ? leg(end, to) : leg(to, end); if (more.wet || (stops.length > 1 && to.on === stops[last ? 0 : stops.length - 1].on)) continue;
      if (more.length < 25) { stops[i] = to; reroute(); } else if (last) { stops.push(to); legs.push(more); } else { stops.unshift(to); legs.unshift(more); } if (last) return nameOf(to);
    } return '';
  };
  /** Where a U-turn slot could go near a point: on a two-way road, or a divided one with its other side close by. One-way streets are passed over. */
  const noTurn = new WeakSet<Piece>(), slotAt = (at: Pt) => { for (let k = 0; k < 24; k++) { const fits = (least: number) => (p: Piece) => p.mask > 0 && !p.uturn && !p.closed && !noTurn.has(p) && classInfo(p.cls).rank >= least && !p.cls.endsWith('_link'), q = view.hit(at, fits(3), 60) ?? view.hit(at, fits(0)); if (!q) return null; const to = across(net, q.piece, q.at); if (to) return { ...q, to }; noTurn.add(q.piece); } return null; };
  function stop() { lamp = null; if (tool === 'timer') view.setPins(pins()); if (reshaping) { reshaping = null; view.setNet(net, new Set(), edits); view.setPins(pins()); } if (tool === 'nouturn' || tool === 'moveuturn') view.setPins(pins()); tool = null; style = null; stops = []; legs = []; ghost = tip = null; chosen = null; bubble.hidden = true; view.magnet(null); if (agreed.size) { agreed = new Set(); view.cleared(gone, gone.map((k) => land().shapes[k])); } view.sketch([]); view.pick([]); view.doomed([]); }
  const sameRoad = () => net.pieces.filter((p) => p.name === chosen!.name && p.mask > 0);
  const show = () => view.pick(!chosen ? [] : whole && chosen.name ? sameRoad() : net.pieces.filter((p) => p.key === chosen!.key));
  const start = (pick: Tool | Extra_) => { menu.hidden = true; prepare(); stop(); const as = pick in AS ? AS[pick as Extra_] : null, t = as?.tool ?? (pick as Tool); style = as ? (pick as Extra_) : null; chose = rising = false; tool = t; whole = false; dir = 1; mask = t === 'limit' ? bit('car') : t === 'skyway' ? ALL_VEHICLES & ~bit('tricycle') : ALL_VEHICLES; if (isKind(t)) { ({ lanes, speed, oneway } = BUILD[t]); if (as) ({ lanes, speed } = as); setTimeout(land); } showSlots(); if (t === 'nouturn' || t === 'moveuturn') { const all = slots(); if (!all.length) toast('No U-turn openings are mapped here.'); else if (view.zoom < 13.5) view.zoomTo(all.sort((a, b) => Math.hypot(...a.at) - Math.hypot(...b.at))[0].at); } panel(); };

  /** Every traffic light, with the roads it serves and how long each is green now. Lights close together are one. */
  interface Lamp_ { at: Pt; main: string | null; others: string[]; seconds: [number, number] }
  const lampLists = new WeakMap<Network, Lamp_[]>(), lamps = (): Lamp_[] => {
    const had = lampLists.get(net); if (had) return had; const { greens } = flowOf(net), groups: { at: Pt; roads: Map<string, { w: number; s: number }>; best: number[] }[] = [], put = (at: Pt, parts: { names: string[]; seconds: number }[]) => { let g = groups.find((q) => Math.hypot(q.at[0] - at[0], q.at[1] - at[1]) < LIGHT_M); if (!g) groups.push((g = { at, roads: new Map(), best: [] })); for (const p of parts) { g.best.push(p.seconds); for (const n of p.names) { const r = g.roads.get(n) ?? g.roads.set(n, { w: 0, s: 0 }).get(n)!; r.s = Math.max(r.s, p.seconds); r.w = Math.max(r.w, ...size(n)); } } };
    const wide = new Map<string, number>(); for (const p of net.pieces) if (p.name && p.mask) wide.set(p.name, Math.max(wide.get(p.name) ?? 0, (p.dir ? p.lanes : p.lanes / 2) * (1 + classInfo(p.cls).rank))); const size = (n: string) => [wide.get(n) ?? 0];
    for (const [n, list] of greens) put(net.xy[n], list); for (const p of net.pieces) if (p.mask && !p.closed) for (const s of p.signals) put(cutAt(p.line, s), [{ names: p.name ? [p.name] : [], seconds: p.timer ? p.timer.main : 60 }]);
    const out = groups.map((g): Lamp_ => { const l = [...g.roads].sort((a, b) => b[1].w - a[1].w), main = l[0]?.[0] ?? null, others = l.slice(1).map((q) => q[0]), set = edits.find((e) => e.type === 'timer' && Math.hypot(...(net.proj.to(e.at.p).map((v, i) => v - g.at[i]) as Pt)) < LIGHT_M); return { at: g.at, main, others, seconds: set?.type === 'timer' ? [set.main, set.side] : [Math.round((l[0]?.[1].s ?? 55) / 5) * 5 || 55, Math.round((l[1]?.[1].s ?? 30) / 5) * 5 || 30] }; }); lampLists.set(net, out); return out;
  };
  const lampAt = (at: Pt, reach: number) => lamps().map((l) => ({ l, d: Math.hypot(l.at[0] - at[0], l.at[1] - at[1]) })).filter((q) => q.d < reach).sort((a, b) => a.d - b.d)[0]?.l ?? null;
  let lamp: Lamp_ | null = null, secs: [number, number] = [55, 30];
  const setLamp = (l: Lamp_) => { start('timer'); lamp = l; secs = [...l.seconds]; panel(); };
  /** A countdown like the ones on real lights. It shows the biggest road's turn. */
  const tick = (main: number, side: number) => `<b class="count" data-m="${main}" data-s="${side}"></b>`;
  const ticking = window.setInterval(() => { for (const e of document.querySelectorAll<HTMLElement>('.count')) { const m = +e.dataset.m!, s = +e.dataset.s!, t = (Date.now() / 1000) % (m + s + CHANGE_S * 2), go = t < m; e.textContent = String(Math.max(1, Math.ceil(go ? m - t : m + s + CHANGE_S * 2 - t))); e.classList.toggle('stop', !go); } }, 250);
  /** U-turn openings already on the map, shown as dots while someone removes or moves one. */
  const slots = () => openings(net).map((o) => ({ ...o, at: project(o.piece.line, o.piece.line[o.piece.line.length >> 1]).at }));
  const showSlots = () => { if (tool === 'nouturn' || (tool === 'moveuturn' && !chosen)) view.setPins([...pins(), ...slots().map((s): Pin => ({ p: net.proj.from(s.at), icon: ICON.uturn, label: `U-turn on ${s.road}`, soft: true }))]); else if (tool === 'timer') view.setPins([...pins(), ...lamps().slice().sort((a, b) => far_(a.at) - far_(b.at)).slice(0, 150).map((l): Pin => ({ p: net.proj.from(l.at), icon: ICON.light, label: `Traffic light, ${l.main ?? 'crossing'}`, soft: true }))]); else view.setPins(pins()); };
  const far_ = (q: Pt) => { const c = net.proj.to(view.centre); return Math.hypot(q[0] - c[0], q[1] - c[1]); };
  view.onTap = (at) => {
    (document.activeElement as HTMLElement | null)?.blur(); // so Enter builds the road, and does not press the last button again
    if (result || workers.length) return; if (!tool) return roadMenu(at);
    const t = tool;
    if (isKind(t)) {
      if (view.zoom < 13) { view.zoomTo(at); return toast('Zoomed in so you can be exact. Click the road again.'); }
      const next = snapped(at, t), last = stops[stops.length - 1]; if (last && t === 'ramp' && !next.on) return toast('Click right on the road the ramp should reach.'); if (!last && !next.on) return toast(t === 'path' ? 'Start on a road or a footpath, so people can reach it.' : 'Start on a road, so cars can reach it. Click right on one.'); if (last && Math.hypot(...(net.proj.to(last.p).map((v, i) => v - net.proj.to(next.p)[i]) as Pt)) < 8) return;
      if (last) legs.push(leg(last, next)); stops.push(next); ghost = tip = null; pullTo(null); sketch(); settle(stops.slice(-2)); return panel();
    }
    if (t === 'uturn' || (t === 'moveuturn' && chosen)) {
      if (view.zoom < 13) { view.zoomTo(at); return toast('Zoomed in so you can be exact. Click the road again.'); }
      const s = slotAt(at); if (!s) return toast('Click a two-way road, or a big road with both directions side by side.'); const to = { p: net.proj.from(s.at), on: s.piece.key }, id = nextId(), road = s.piece.name ?? 'this road';
      if (t === 'uturn') { commit({ id, type: 'uturn', at: to }); return toast(`U-turn added on ${road}. Click its sign to remove it.`); } return commitAll([{ id, type: 'close', target: chosen!.key }, { id: id + 1, type: 'uturn', at: to }]);
    }
    if (t === 'nouturn' || (t === 'moveuturn' && !chosen)) {
      const near = slots().map((s) => ({ ...s, d: Math.hypot(s.at[0] - at[0], s.at[1] - at[1]) })).sort((a, b) => a.d - b.d)[0]; if (!near) return toast('No U-turn openings are mapped here.'); if (near.d > Math.max(40, 45 / view.scale)) return toast('Click one of the U-turn dots.');
      if (t === 'nouturn') { commitAll([{ id: nextId(), type: 'close', target: near.piece.key }]); toast(`U-turn on ${near.road} removed.`); return start('nouturn'); } chosen = near.piece; view.pick([near.piece]); showSlots(); return panel();
    }
    if (t === 'timer') { const l = lampAt(at, Math.max(40, 45 / view.scale)); if (!l) return toast('Click one of the traffic lights.'); lamp = l; secs = [...l.seconds]; return panel(); }
    const hit = view.hit(at, (p) => p.mask > 0 && !p.uturn);
    if (!hit) return toast(map.detail === 'major' ? 'Click a main road. To change small streets, choose a close-up area at the top.' : 'Click closer to a road, or zoom in first.');
    const spot = { p: net.proj.from(hit.at), on: hit.piece.key };
    if (t === 'roundabout') { commit({ id: nextId(), type: t, at: spot, size: ring }); const id = edits[edits.length - 1]?.id; if (!net.rounds.some((q) => q.id === id)) { undo.click(); toast('Click a street-level junction where three or more roads meet.'); } return; }
    if (t === 'block') return commit({ id: nextId(), type: t, at: spot });
    if (t === 'light' || t === 'nolight') return commit({ id: nextId(), type: 'light', on: t === 'light', at: spot });
    if (t === 'ban' && chosen) {
      if (hit.piece.key === chosen.key) return toast('Now click the road drivers may not turn into.');
      const c = chosen; if (![c.a, c.b].some((n) => n === hit.piece.a || n === hit.piece.b)) return toast('Those two road sections do not meet. Click one that touches the blue one.');
      return commit({ id: nextId(), type: 'ban', from: c.key, to: hit.piece.key });
    }
    chosen = hit.piece; lanes = chosen.lanes + (style === 'wider' ? (chosen.dir ? 1 : 2) : 0); speed = Math.round(chosen.speed / 5) * 5; if (!chosen.name || t === 'ban') whole = false; show(); panel();
  };

  /** Click any road, with no tool chosen, and change it right there. */
  const menu = h('div', { class: 'roadmenu', role: 'dialog', 'aria-label': 'Change this road', hidden: true }); area.append(menu);
  const shut = () => { if (menu.hidden) return; menu.hidden = true; if (!tool) { chosen = null; view.pick([]); } }; view.onMove = shut;
  const place = (at: Pt) => { menu.hidden = false; bubble.hidden = true; const [x, y] = view.screen(at), W = area.clientWidth, H = area.clientHeight, w = menu.offsetWidth, k = menu.offsetHeight, left = W > 760 ? 380 : 8; menu.style.left = `${Math.max(left, Math.min(W - w - 70, x + 16))}px`; menu.style.top = `${Math.max(76, Math.min(H - k - (W > 760 ? 116 : 8), y - 40))}px`; };
  /** Starts a ramp at a place on a raised road. `up` means cars drive up to it. */
  const rampFrom = (d: DrawPt, up: boolean) => { menu.hidden = true; start('ramp'); rising = up; stops.push(d); sketch(); panel(); toast(up ? 'Now click the road the cars should come from.' : 'Now click the road it should come down to.'); };
  const ramps = (d: DrawPt) => [h('button', { type: 'button', onclick: () => rampFrom(d, false) }, glyph('ramp'), 'Down ramp here: cars come down'), h('button', { type: 'button', onclick: () => rampFrom(d, true) }, glyph('ramp'), 'On-ramp here: cars go up')];
  /** Money left in the game, in millions of pesos. */
  const purse = () => (game ? money(game, edits, baseNet, gone.length, homesThen) : 0); let homesThen = 0, closing = false;
  const latest = () => { const r = result?.report ?? (days.length === DAYS ? summarise(days).report : null); return !edits.length ? 0 : r ? r.change : live && live.before ? ((live.after - live.before) / live.before) * 100 : 0; };
  const hud = h('div', { class: 'hud', role: 'group', 'aria-label': 'City game', hidden: true }); slot.append(hud);
  function score() {
    hud.hidden = !game || slot.classList.contains('greeting'); document.body.classList.toggle('playing', !!game); if (!game) return; const c = latest(), s = support(edits, baseNet, gone.length, c), cash = purse();
    hud.replaceChildren(h('b', { class: 'year' }, String(Math.min(game.year, FIRST + YEARS - 1))), h('span', { class: cash < 0 ? 'cash bad' : 'cash' }, h('i', {}, 'Budget'), pesos(cash)), h('span', { class: s.score < 60 ? 'bad' : '' }, h('i', {}, 'Support'), `${s.score}%`), h('span', { class: c > 1 ? 'bad' : '' }, h('i', {}, 'Trips'), edits.length ? `${c > 0 ? '+' : c < 0 ? '−' : ''}${Math.abs(c).toFixed(1)}%` : 'as usual'), game.over ? button('See the result', final) : button('Next year', nextYear, { class: 'main', disabled: cash < 0 || workers.length > 0 }));
  }
  /** Ends the year: three test days first, so the score is never a guess from a half-finished test. */
  function nextYear() { if (!game || game.over) return; if (tool) stop(); if (edits.length && !result) { closing = true; return test(); } endYear(); }
  function endYear() {
    if (!game) return; closing = false; const r = result?.report ?? null, change = r?.change ?? 0, s = support(edits, baseNet, gone.length, change), done = game.year, cost = spentThis(purse());
    game = { ...game, paid: game.paid + cost, built: edits, year: game.year + 1, past: [...game.past, { year: done, change, support: s.score, sure: r?.settled ?? true }], over: game.year + 1 >= FIRST + YEARS }; homesThen = gone.length; past = []; future = []; result = null; keepGame(game); view.setNet(net, new Set(), edits); view.setPins(pins());
    if (game.over) { final(); return; } prepare(); flow(); panel(); toast(`Welcome to ${game.year}. Traffic grew by 3%, and you have ${pesos(purse())} to spend.`); noise.once('success');
  }
  /** What was spent this year: the money there was, less what is left. */
  const spentThis = (now: number) => (game ? money({ ...game, built: edits }, edits, baseNet, 0, 0) - now : 0);
  function final() {
    if (!game) return; const y = game.past[game.past.length - 1], c = y?.change ?? 0, s = y?.support ?? 0, g = mark(c, s, gone.length), dialog = h('dialog', { class: 'about final', 'aria-labelledby': 'final-title' }) as HTMLDialogElement;
    dialog.append(h('div', { class: 'grade' }, g), h('h2', { id: 'final-title' }, `${map.name} in ${FIRST + YEARS - 1}`), h('p', {}, `Trips are ${Math.abs(c).toFixed(1)}% ${c <= 0 ? 'shorter' : 'longer'} than if nothing had been done. ${s}% of people support you.`), goalList(c, s, gone.length), h('p', { class: 'soft' }, 'A game score from a simple traffic test. The prices and the support are made up.'), h('div', { class: 'row fill' }, button('Keep building freely', () => { dialog.close(); leave(); }), button('Play again', () => { dialog.close(); begin(); }, { class: 'main' }))); dialog.addEventListener('close', () => dialog.remove()); document.body.append(dialog); dialog.showModal(); if (/^[AB]/.test(g)) party(); score(); panel();
  }
  const goalList = (c: number, s: number, homes: number) => h('ul', { class: 'goals' }, ...goals(c, s, homes).map((g) => h('li', { class: g.done ? 'done' : '' }, h('i', { 'aria-hidden': 'true' }, g.done ? '✓' : ''), `${g.text}${g.done ? ' (done)' : ''}`)));
  const begin = () => { game = newGame(map.id); homesThen = 0; keepGame(game); if (edits.length) { edits = []; story = null; } past = []; future = []; result = null; stop(); changed(); prepare(); flow(); panel(); };
  const leave = () => { game = null; keepGame(null); result = null; prepare(); flow(); panel(); };
  /** The game's card in the panel, or the button that starts it. */
  const gameBox = (): HTMLElement => {
    if (!game && !PLAYABLE.includes(map.id)) return h('div', { class: 'play' }, h('div', {}, h('b', {}, 'Play the city game'), h('span', {}, 'It starts in Makati.')), button('Play', () => void playGame(), { class: 'main' }));
    if (!game) { const g = saved(); return h('div', { class: 'play' }, h('div', {}, h('b', {}, 'Play the city game'), h('span', {}, 'Five years, a budget and four goals.')), button(g && g.area === map.id && !g.over ? `Go on, ${g.year}` : 'Play', () => { if (g && g.area === map.id && !g.over) { game = g; edits = g.built; past = []; future = []; result = null; stop(); changed(); void clearLand().then(() => { homesThen = gone.length; score(); }); prepare(); panel(); } else if (!edits.length || confirm('The game starts with today’s roads. Your current idea will be removed. Save it first if you want to keep it. Start now?')) begin(); }, { class: 'main' })); }
    const c = latest(), s = support(edits, baseNet, gone.length, c), fresh_ = edits.filter((e) => !game!.built.includes(e)); return h('div', { class: 'group' }, h('h2', {}, `${game.over ? 'Five years done' : `Your goals for ${FIRST + YEARS - 1}`}`), goalList(c, s.score, gone.length),
      fresh_.length ? h('details', { open: '' }, h('summary', {}, `This year: ${pesos(spent(fresh_, baseNet))}`), h('ul', { class: 'bill' }, ...fresh_.map((e) => h('li', {}, h('span', {}, describe(e)), h('b', {}, pesos(price(e, baseNet))))))) : h('p', { class: 'soft' }, 'Build or change something, then press Next year. Traffic grows by 3% each year.'),
      s.reasons.length ? h('details', {}, h('summary', {}, `Why ${s.score}% support you`), h('ul', { class: 'bill' }, ...s.reasons.map((q) => h('li', {}, h('span', {}, q.why), h('b', { class: q.by < 0 ? 'bad' : 'good' }, `${q.by > 0 ? '+' : '−'}${Math.abs(q.by)}`))))) : '', game.past.length ? h('details', {}, h('summary', {}, 'Years so far'), h('ul', { class: 'bill' }, ...game.past.map((q) => h('li', {}, h('span', {}, `${q.year}${q.sure ? '' : ' (rough)'}`), h('b', {}, `${q.change > 0 ? '+' : ''}${q.change.toFixed(1)}%, ${q.support}%`))))) : '', h('p', { class: 'soft' }, 'Prices and support are made up for the game.'), button('Leave the game', () => { if (confirm('Leave the game? Your roads stay on the map, but the game ends.')) leave(); }));
  };
  /** First steps, ticked off as they are done. */
  let taught = false; try { taught = localStorage.getItem('taught') === '1'; } catch { taught = true; } let tried = false;
  const lesson = (): HTMLElement | '' => {
    if (taught || game) return ''; const steps: [string, boolean][] = [['Pick a tool below, such as Bridge', !!tool || edits.length > 0], ['Click a road to start, then where it should end', stops.length > 1 || edits.length > 0], ['Press Build it', edits.length > 0], ['Press Test it and see if trips get shorter', tried]], now = steps.findIndex((q) => !q[1]); const end_ = () => { taught = true; try { localStorage.setItem('taught', '1'); } catch { /* storage is off */ } panel(); };
    if (now < 0) { setTimeout(end_); return ''; } return h('div', { class: 'lesson' }, h('div', { class: 'head' }, h('b', {}, 'Your first road'), iconButton('x', 'Close these steps', end_)), h('ol', {}, ...steps.map(([t, on], i) => h('li', { class: on ? 'done' : i === now ? 'now' : '' }, t))));
  };
  const drop = (e: Edit) => { menu.hidden = true; past.push(edits); future = []; edits = edits.filter((q) => q !== e); changed(); toast(`Deleted: ${describe(e)}. Undo brings it back.`); };
  /** Click anything you added, a marker or a new road, to delete it. */
  function mineMenu(e: Edit, at: Pt, on?: string) {
    if (result || workers.length) return; if (tool) { stop(); panel(); } chosen = null;
    menu.replaceChildren(h('div', { class: 'head' }, h('b', {}, describe(e)), iconButton('x', 'Close this menu', shut)), h('span', { class: 'soft' }, 'Part of your idea'), e.type === 'add' ? h('button', { type: 'button', onclick: () => reshape(e) }, glyph('road'), 'Change its path or make it longer') : '', ...((e.type === 'light' && e.on) || e.type === 'timer' ? [h('button', { type: 'button', onclick: () => { const l = lampAt(net.proj.to(e.at.p), 60); if (l) setLamp(l); } }, glyph('timer'), 'Set the green seconds')] : []), ...(on && e.type === 'add' && ['skyway', 'bridge'].includes(e.kind) ? ramps({ p: net.proj.from(at), on }) : []), h('button', { type: 'button', class: 'remove', onclick: () => drop(e) }, glyph('trash'), 'Delete it')); place(at);
  }
  /** What the test says about the clicked road at this time: vehicles an hour and speed, for each direction. */
  /** Level of service, the letter planners use: how much of what a road can carry is used. Bands A to D are from a DPWH order of 2013; E and F follow the usual reading. */
  const grade = (used: number) => (used <= 0.2 ? ['A', 'free'] : used <= 0.5 ? ['B', 'easy'] : used <= 0.7 ? ['C', 'steady'] : used <= 0.85 ? ['D', 'busy'] : used <= 1 ? ['E', 'full'] : ['F', 'over its limit']);
  const flows = new WeakMap<Network, ReturnType<typeof buildFlow>>(), flowOf = (n: Network) => flows.get(n) ?? (flows.set(n, buildFlow(n)), flows.get(n)!);
  const busyNow = (p: Piece): HTMLElement | string => {
    const sc = view.scene, n = view.sceneNet; if (!sc || !n) return ''; const bin = Math.min(sc.bins - 1, Math.floor(view.time / 300)), rows = sc.links.flatMap((l, i) => (n.pieces[l.piece].key === p.key && !n.pieces[l.piece].bus && sc.cars[i] ? [{ back: l.back, cars: sc.cars[i], used: sc.cars[i] / (flowOf(n).capacity[i] || 1), v: sc.speed[bin * sc.links.length + i] }] : [])).slice(0, 2); if (!rows.length) return h('span', { class: 'soft' }, 'Hardly any traffic here in this test.');
    const end = [p.line[0], p.line[p.line.length - 1]]; return h('span', { class: 'busy-now' }, ...rows.map((r) => h('span', {}, h('b', {}, `${(Math.round(r.cars / 10) * 10).toLocaleString()} vehicles`), ` in the hour${rows.length > 1 ? `, going ${r.back ? compass(end[1], end[0]) : compass(end[0], end[1])}` : ''}${r.v ? `, now ${r.v} km/h` : ''}`, h('br'), h('span', { class: 'los' }, h('i', { class: `los-${grade(r.used)[0]}` }, grade(r.used)[0]), `${Math.round(r.used * 100)}% of what it can carry: ${grade(r.used)[1]}`))));
  };
  /** Jeepney and bus routes that use this road. */
  const lines = (p: Piece): HTMLElement | string => { const all = p.way > 0 ? routesOn(p.way) : [], jeeps = all.filter((r) => !r[1]).length; if (!all.length) return ''; return h('details', { class: 'lines' }, h('summary', {}, [jeeps ? `${jeeps} jeepney route${jeeps > 1 ? 's' : ''}` : '', all.length - jeeps ? `${all.length - jeeps} bus route${all.length - jeeps > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ')), h('ul', {}, ...all.slice(0, 30).map((r) => h('li', {}, r[0])))); };
  function roadMenu(at: Pt) {
    const mineHit = view.zoom >= 12 ? view.hit(at, (p) => p.isNew && p.way < 0) : null, own = mineHit?.piece, made = own && edits.find((e) => e.id === Math.round(-own.way - 0.1)); if (made) return mineMenu(made, mineHit!.at, own!.key);
    const hit = view.zoom >= 12 ? view.hit(at, (p) => p.mask > 0 && !p.uturn && !p.isNew) : null; if (!hit) return shut(); const p = hit.piece; chosen = p;
    // A short road is changed as a whole. A very long one, such as EDSA, starts with the part that was clicked.
    if (slotKeys.has(p.key)) { const road = slotKeys.get(p.key)!; view.pick([p]); menu.replaceChildren(h('div', { class: 'head' }, h('b', {}, `U-turn on ${road}`), iconButton('x', 'Close this menu', shut)), h('span', { class: 'soft' }, 'Drivers turn back here. If you close it, they use the next one.'), h('button', { type: 'button', class: 'remove', onclick: () => { menu.hidden = true; commit({ id: nextId(), type: 'close', target: p.key }); toast(`U-turn on ${road} closed. Undo opens it again.`); } }, glyph('nouturn'), 'Close this U-turn')); return place(at); }
    whole = !!p.name && sameRoad().reduce((m, q) => m + lineLength(q.line), 0) < 6000; let part: 'home' | 'oneway' | 'who' = 'home'; let [n, v] = [p.lanes, Math.round(p.speed / 5) * 5]; mask = p.mask;
    const done = (e: Record<string, unknown>, said: string) => { const target = whole && p.name ? `road:${p.name}` : p.key, name = p.name ?? 'This road'; menu.hidden = true; commit({ id: nextId(), target, ...e } as Edit); toast(`${name}${whole || !p.name ? '' : ' (this part)'} ${said}. Undo takes it back.`); };
    const item = (icon: keyof typeof ICON, label: string, go: () => void) => h('button', { type: 'button', onclick: go }, glyph(icon), label), way = () => { if (whole && p.name) { const r = alongRoad(sameRoad()); return [r.start, r.end]; } return [p.line[0], p.line[p.line.length - 1]]; };
    const draw = () => {
      show(); const [a, b] = way(), back = item('back', 'Back', () => { part = 'home'; draw(); });
      menu.replaceChildren(h('div', { class: 'head' }, h('b', {}, p.name ?? 'Unnamed road'), iconButton('x', 'Close this menu', shut)), h('span', { class: 'soft' }, `${p.dir ? 'One-way' : 'Two-way'}, ${p.lanes} lane${p.lanes > 1 ? 's' : ''}${p.guess ? ' (our estimate)' : ''}, ${Math.round(p.speed)} km/h${p.closed ? ', closed' : ''}`), busyNow(p), lines(p), ...(lampAt(at, Math.max(28, 22 / view.scale)) ? [item('timer', 'Set this traffic light’s timer', () => setLamp(lampAt(at, 200)!)), item('nolight', 'Remove this traffic light', () => { const l = lampAt(at, 200)!; menu.hidden = true; commit({ id: nextId(), type: 'light', on: false, at: { p: net.proj.from(l.at), on: p.key } }); toast('Traffic light removed. Undo brings it back.'); })] : []),
        ...(p.name ? [h('div', { class: 'seg' }, button('Whole road', () => { whole = true; draw(); }, { 'aria-pressed': whole }), button('This part', () => { whole = false; draw(); }, { 'aria-pressed': !whole }))] : []),
        ...(part === 'oneway' ? [item('oneway', `One-way towards ${compass(a, b)}`, () => done({ type: 'oneway', dir: 1 }, `now runs one-way towards the ${compass(a, b)}`)), item('back', `One-way towards ${compass(b, a)}`, () => done({ type: 'oneway', dir: -1 }, `now runs one-way towards the ${compass(b, a)}`)), back]
          : part === 'who' ? [h('div', { class: 'row' }, ...VEHICLES.map((k) => button(LABEL[k], () => { mask ^= bit(k); draw(); }, { class: 'chip', 'aria-pressed': !!(mask & bit(k)) }))), button('Apply', () => done({ type: 'limit', mask }, 'has new vehicle limits'), { class: 'main', disabled: !mask }), back]
          : [item('oneway', p.dir ? 'Change direction' : 'Make it one-way', () => { part = 'oneway'; draw(); }), adjust('Lanes', n, '', 1, 1, 12, (k) => { n = k; draw(); }, n !== p.lanes ? () => done({ type: 'lanes', lanes: n }, `now has ${n} lane${n > 1 ? 's' : ''}`) : null), adjust('Speed', v, ' km/h', 5, 10, 100, (k) => { v = k; draw(); }, v !== Math.round(p.speed / 5) * 5 ? () => done({ type: 'speed', speed: v }, `now has a ${v} km/h limit`) : null), item('limit', 'Who can use it', () => { part = 'who'; draw(); }), ...(!p.cls.endsWith('_link') && across(net, p, hit.at) ? [item('uturn', 'U-turn slot here', () => { menu.hidden = true; commit({ id: nextId(), type: 'uturn', at: { p: net.proj.from(hit.at), on: p.key } }); toast('U-turn added. Click its sign to remove it.'); })] : []), ...(p.bridge && !p.cls.endsWith('_link') && /^(motorway|trunk|primary|secondary)/.test(p.cls) ? ramps({ p: net.proj.from(hit.at), on: p.key }) : []), item('close', 'Close it', () => done({ type: 'close' }, 'is closed'))]));
    };
    const adjust = (label: string, value: number, unit: string, step: number, lo: number, hi: number, set: (k: number) => void, apply: (() => void) | null) => h('div', { class: 'step' }, h('span', {}, label), h('div', {}, button('−', () => set(Math.max(lo, value - step)), { 'aria-label': `Less: ${label}`, disabled: value <= lo }), h('output', {}, `${value}${unit}`), button('+', () => set(Math.min(hi, value + step)), { 'aria-label': `More: ${label}`, disabled: value >= hi }), apply ? button('Set', apply, { class: 'main' }) : ''));
    draw(); place(at);
  }
  /** Working out a route can take a moment, so while a dot is dragged only the newest place counts. */
  let pull: [number, Pt] | null = null;
  view.onDrag = (i, at, done) => { if (done) { pull = null; return move(i, at, true); } if (!pull) requestAnimationFrame(() => { if (pull) { const [j, p] = pull; pull = null; move(j, p, false); } }); pull = [i, at]; };
  view.bend = (at) => {
    if (!tool || !isKind(tool) || stops.length < 2) return -1; const i = legs.findIndex((l) => project(l.pts, at).away < 12 / view.scale); if (i < 0) return -1; const p: DrawPt = { p: net.proj.from(at) };
    stops.splice(i + 1, 0, p); legs.splice(i, 1, leg(stops[i], p), leg(p, stops[i + 2])); sketch(); return i + 1;
  };
  const move = (i: number, at: Pt, done: boolean) => {
    if (!tool || !isKind(tool) || !stops[i]) return; stops[i] = snapped(at, tool); ghost = tip = null; pullTo(done || (i && i < stops.length - 1) ? null : stops[i]);
    if (i) legs[i - 1] = leg(stops[i - 1], stops[i]); if (i < stops.length - 1) legs[i] = leg(stops[i], stops[i + 1]); sketch(); if (done) { settle(stops); panel(); }
  };
  view.grabs = (at) => !!tool && isKind(tool) && !stops.length && view.zoom >= 13 && !!joinAt(at, tool);
  view.onBox = (a, b) => {
    if (tool !== 'clear') return; const box = boxOf([a, b]), [w, s] = net.proj.from([box[0], box[1]]), [e, n] = net.proj.from([box[2], box[3]]);
    void fetchLand([[w, s], [e, n]]).then(() => { const found = land().within(box).filter((k) => !gone.includes(k)).length; if (!found) return toast('No mapped buildings there.'); if (found > 3000) return toast('That block is too big. Draw a smaller box.'); commit({ id: nextId(), type: 'clear', box: [w, s, e, n] }); toast(`${many(found)} cleared. Undo brings them back.`); });
  };
  // The route follows the pointer. If working it out takes long, it is worked out less often, so the page stays smooth.
  /** With no tool chosen, pointing at a road says what it is. */
  const KINDNAME: Record<string, string> = { motorway: 'expressway', trunk: 'highway', primary: 'main road', secondary: 'main road', tertiary: 'connecting road', residential: 'street', living_street: 'small street', service: 'service road', unclassified: 'street' };
  const tellRoad = (at: Pt | null, x: number, y: number) => {
    const p = at && view.zoom >= 13 ? view.hit(at, (q) => q.mask > 0 && !q.uturn)?.piece : null; bubble.hidden = !p; if (!p) return; const link = p.cls.endsWith('_link'), what = p.isNew ? 'new road' : link ? 'ramp' : KINDNAME[p.cls] ?? 'road', over = p.tunnel ? 'tunnel' : p.bridge ? (view.wet(p.line) ? 'bridge' : 'flyover') : '';
    bubble.className = 'bubble'; bubble.style.transform = x > area.clientWidth - 330 ? `translate(${x - 16}px,${y + 18}px) translateX(-100%)` : `translate(${x + 16}px,${y + 18}px)`;
    bubble.textContent = [p.name ?? '', over ? `${what}, ${over}` : what, p.dir ? 'one-way' : 'two-way', p.closed ? 'closed' : ''].filter(Boolean).join(' · ').replace(/^./, (c) => c.toUpperCase());
  };
  const bubbleOff = () => { bubble.hidden = true; };
  let waiting = 0, last: [Pt, number, number] | null = null, slow = 0;
  view.onHover = (at, x, y) => {
    last = at && [at, x, y]; if ((tool === 'uturn' || (tool === 'moveuturn' && chosen)) && !result && !workers.length) { const s = at && view.zoom >= 13 ? slotAt(at) : null; view.magnet(s ? s.at : null, undefined, s?.to); bubble.hidden = !at; bubble.className = `bubble ${s ? 'yes' : ''}`; bubble.style.transform = x > area.clientWidth - 330 ? `translate(${x - 16}px,${y + 18}px) translateX(-100%)` : `translate(${x + 16}px,${y + 18}px)`; bubble.textContent = s ? `U-turn here on ${s.piece.name ?? 'this road'}` : 'Point at a two-way or divided road'; return; }
    if (!tool && !result && !workers.length) return menu.hidden ? tellRoad(at, x, y) : bubbleOff(); if (!tool || !isKind(tool) || result || workers.length || stops.length > 1) return bubbleOff(); if (!at) { bubble.hidden = true; view.magnet(null); if (ghost) { ghost = tip = null; sketch(); } return; }
    if (waiting) return; waiting = window.setTimeout(() => {
      waiting = 0; if (!last || !tool || !isKind(tool) || stops.length > 1) return; const [p, px, py] = last, t0 = performance.now(), q = snapped(p, tool); const wide = area.clientWidth, flip = px > wide - 330; bubble.style.transform = flip ? `translate(${px - 16}px,${py + 18}px) translateX(-100%)` : `translate(${px + 16}px,${py + 18}px)`;
      if (!stops.length) { bubble.hidden = false; bubble.className = 'bubble'; pullTo(q); bubble.textContent = q.on ? `Start at ${nameOf(q)}` : 'Start on a road'; tip = null; return; }
      tip = q; pullTo(q); ghost = leg(stops[stops.length - 1], q); sketch(); const n = blocked(true).length, long = [...legs, ghost].reduce((s, l) => s + l.length, 0);
      bubble.hidden = false; bubble.className = `bubble ${ghost.wet || n ? 'no' : 'yes'}`; bubble.textContent = `${far(long)} · ${ghost.wet ? `Can't build here: water in the way` : n ? `Can't build here: ${many(n)} in the way` : q.on ? `joins ${nameOf(q)}` : 'move near a road to join it'}`; slow = performance.now() - t0; settleSoon();
    }, Math.min(250, 12 + slow * 1.5));
  };
  let soon = 0; const settleSoon = () => { if (map.buildings.length) return; clearTimeout(soon); soon = window.setTimeout(() => { if (tip && stops.length) void fetchLand([stops[stops.length - 1].p, tip.p]).then((m) => { if (m && last) view.onHover(...last); }); }, 200); };
  const far = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);

  const stepper = (label: string, value: number, unit: string, step: number, lo: number, hi: number, set: (n: number) => void) => h('div', { class: 'step' }, h('span', {}, label), h('div', {},
    button('−', () => { set(Math.max(lo, value - step)); panel(); }, { 'aria-label': `Less: ${label}`, disabled: value <= lo }), h('output', {}, `${value}${unit}`), button('+', () => { set(Math.min(hi, value + step)); panel(); }, { 'aria-label': `More: ${label}`, disabled: value >= hi })));
  const allow = () => h('div', { class: 'row' }, ...VEHICLES.map((v) => button(LABEL[v], () => { mask ^= bit(v); panel(); }, { class: 'chip', 'aria-pressed': !!(mask & bit(v)) })));
  const choice = (items: [string, boolean, () => void][]) => h('div', { class: 'seg' }, ...items.map(([n, on, go]) => button(n, () => { go(); panel(); }, { 'aria-pressed': on })));
  const facts = (t: Kind): HTMLElement[] => {
    if (!legs.length) return []; const n = blocked().length, took = inWay().length, long = far(lineLength(points().map((d) => net.proj.to(d.p))));
    if (wet()) return [warn('A street cannot cross water. Undo the last part, or use Bridge.')];
    if (!n && took) return [h('p', { class: 'fine', role: 'status' }, `${long} long. ${many(took)} cleared, so you can build.`)];
    if (!n && beside()) return [h('p', { class: 'fine' }, `${long} long. It stays on this side of the road and runs one-way with its traffic. For the other side, build a second one there.`)];
    if (!n) return [h('p', { class: 'fine' }, t === 'tunnel' ? `${long} long. Only the two ramps are open, so buildings above the middle can stay.` : `${long} long, with a clear way.`)];
    return [h('p', { class: 'warn', role: 'status' }, t === 'tunnel' ? `${many(n)} ${n === 1 ? 'stands' : 'stand'} where a ramp goes down (red). Move that end, or clear ${n === 1 ? 'it' : 'them'} first.` : `You can't build here yet: ${many(n)} in the way (red). Try another way, use a tunnel, or clear them first.`),
      button(`Clear ${many(n)}`, () => { inWay().forEach((k) => agreed.add(k)); sketch(); panel(); toast(`${many(n)} cleared. In real life, the people living there would need new homes first.`); }, { class: 'danger' })];
  };
  const warn = (t: string) => h('p', { class: 'warn' }, t);
  /** Road guides used here ask for ramps of 6%, or 7% at most. */
  const STEEPEST = 7.5;
  /** A side view of the road being drawn: how it climbs or dives, and what it passes over or under. Heights are stretched so small ones show. */
  const slice = (): HTMLElement | '' => {
    if (!tool || !isKind(tool) || stops.length < 2) return ''; const p = view.profile(points(), { id: reshaping?.id ?? 0, type: 'add', kind: tool, pts: points(), lanes, speed, oneway, curve: true }); if (!p) return '';
    const W = 312, top = Math.max(4, ...p.line.map((q) => q[1]), ...p.cross.map((c) => c.z)), low = Math.min(-2, ...p.line.map((q) => q[1])), H = 62, x = (s: number) => 6 + (s / p.total) * (W - 12), y = (z: number) => 22 + ((top - z) / (top - low)) * H, path = p.line.map(([s, z], i) => `${i ? 'L' : 'M'}${x(s).toFixed(1)} ${y(z).toFixed(1)}`).join(''), under = p.line.some((q) => q[1] < -0.5), peak = Math.max(...p.line.map((q) => Math.abs(q[1])));
    const shown: typeof p.cross = []; for (const c of p.cross) if (shown.length < 4 && shown.every((o) => Math.abs(x(o.s) - x(c.s)) > 74)) shown.push(c); const safe = (t: string) => t.replace(/[&<>"]/g, ''), cut = (t: string) => (t.length > 13 ? `${t.slice(0, 12)}…` : t);
    const art = `<svg viewBox="0 0 ${W} ${H + 34}" aria-hidden="true"><rect x="0" y="${y(0)}" width="${W}" height="${H + 34 - y(0)}" fill="#e7e1d6"/>${under ? `<path d="${path}L${x(p.total)} ${y(0)}L${x(0)} ${y(0)}Z" fill="#fff"/>${p.roof ? `<path d="M${x(p.roof[0])} ${y(0)}H${x(p.roof[1])}V${y(-1.6)}H${x(p.roof[0])}Z" fill="#cfc7b8"/><path d="M${x(p.roof[0])} ${y(-1.6)}H${x(p.roof[1])}V${y(low)}H${x(p.roof[0])}Z" fill="#2b3642" opacity=".85"/>` : ''}` : ''}<path d="M0 ${y(0)}H${W}" stroke="#a79c88" stroke-width="1.5"/>${p.cross.map((c) => `<rect x="${x(c.s) - 6}" y="${y(c.z) - 3}" width="12" height="5" rx="1.5" fill="#55626e"/>`).join('')}<path d="${path}" fill="none" stroke="#0b57ff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>${shown.map((c) => `<text x="${Math.max(42, Math.min(W - 42, x(c.s)))}" y="12" text-anchor="middle" font-size="10.5" font-weight="700" fill="#55626e">${safe(cut(c.name))}</text><path d="M${x(c.s)} 16V${y(c.z) - 5}" stroke="#a79c88" stroke-dasharray="2 2"/>`).join('')}</svg>`;
    const word = under ? 'under' : 'over', names = p.cross.map((c) => c.name).filter((n, i, l) => l.indexOf(n) === i), said = `${under ? 'Goes down' : 'Rises'} about ${Math.round(peak)} m${names.length ? ` and passes ${word} ${names.slice(0, 2).join(' and ')}${names.length > 2 ? ` and ${names.length - 2} more` : ''}` : ''} Steepest part: ${Math.round(p.steep)}%.`, box = h('figure', { class: 'slice' }); box.innerHTML = art; box.prepend(h('b', {}, 'Side view')); box.append(h('figcaption', {}, said)); if (p.steep > (tool === 'path' ? 8.5 : STEEPEST) && !p.tight[0] && !p.tight[1]) box.append(h('p', { class: 'fine-note' }, tool === 'path' ? 'That is steep for a wheelchair or a bicycle, which need about 8% or less. A longer bridge fixes it.' : 'Road guides want about 7% or less, so trucks and buses can climb it. A longer road fixes it.')); if (p.tight[0] || p.tight[1]) box.append(warn(`No room to go down at the ${p.tight[0] && p.tight[1] ? 'start or the end' : p.tight[0] ? 'start' : 'end'}. Move it about 50 m further from the junction.`)); return box;
  };

  const near = [...EXAMPLES].sort((a, b) => +(b.area === map.id) - +(a.area === map.id));
  const ideaCard = (e: Example) => { return h('button', { type: 'button', onclick: () => openExample(e) }, h('img', { src: `./ideas/${e.id}.jpg`, alt: '', loading: 'lazy', width: 64, height: 44 }), h('b', {}, e.title), h('span', {}, areas.find((a) => a.id === e.area)!.name)); };
  /** What to do next, right on the map, with the keys that do it. */
  const steer = () => {
    guide.hidden = !tool || !isKind(tool) || !!result || workers.length > 0; if (guide.hidden || !tool || !isKind(tool)) return; const key = (k: string) => h('kbd', {}, k), n = stops.length, stuck = blocked().length || wet();
    const again = () => { const t = tool, as = style; stop(); tool = t; style = as; panel(); };
    guide.replaceChildren(...(n === 0 ? [h('span', {}, tool === 'ramp' ? 'Click the skyway or bridge to start' : 'Click a road to start'), button('Done', () => { stop(); panel(); }), key('Esc')] : n === 1 ? [h('span', {}, tool === 'ramp' ? (rising ? 'Now click the road cars come from' : 'Now click the road it goes down to') : 'Now click where it should end'), button('Cancel', again), key('Esc')]
      : [h('span', { class: 'more' }, reshaping ? 'Drag the dots, or click to go further' : 'Not done? Keep clicking to go further'), button(blocked().length && !wet() ? `Clear ${many(blocked().length)} and build` : 'Build it', () => { if (wet()) return toast('Water is in the way. Use a bridge instead.'); inWay().forEach((k) => agreed.add(k)); build(); }, { class: 'main' }), stuck ? '' : key('Enter'), button('Cancel', again), key('Esc'), ]));
  };
  function panel() {
    stock(); hear(); steer(); meter(); score();
    view.mode = tool === 'clear' ? 'box' : tool && isKind(tool) ? 'build' : 'move'; view.cursor(tool ? 'crosshair' : ''); undo.toggleAttribute('disabled', !past.length && !stops.length); redo.toggleAttribute('disabled', !future.length); reset.toggleAttribute('disabled', !edits.length && !stops.length);
    if (result) return verdict(result.report);
    if (!tool) {
      box.replaceChildren(...[notice ? warn(notice) : '', stale && edits.length ? warn('The map has been updated since this link was made. Check that the idea still looks right.') : '', ...[...new Set(net.warnings)].map(warn),
        cut > 2 ? h('p', { class: 'warn', role: 'alert' }, `This cuts off part of the map. ${cut} junction${cut > 1 ? 's' : ''} can no longer be reached and left by car (red dots).`) : '',
        gone.length ? h('p', { class: 'soft' }, `This idea clears ${many(gone.length)}.`) : '',
        planned() ? h('p', { class: 'soft' }, planned()) : '', lesson(), meterBox, gameBox(), game ? '' : askBox(), game ? '' : shelfBox(),
        game ? '' : !edits.length ? h('div', { class: 'group' }, h('h2', {}, 'Or try a ready-made idea'), h('div', { class: 'ideas' }, ...near.slice(0, 4).map(ideaCard)), h('details', {}, h('summary', {}, `${near.length - 4} more ideas`), h('div', { class: 'ideas' }, ...near.slice(4).map(ideaCard)))) : story ? h('div', { class: 'story' }, h('h2', {}, story.title), h('p', { class: 'soft' }, story.about)) : '',
        edits.length && !game ? h('div', { class: 'row fill' }, button('Save', keepIdea), button('New idea', fresh)) : '',
        edits.length ? h('details', { class: 'idea' }, h('summary', {}, `Your idea: ${edits.length} change${edits.length > 1 ? 's' : ''}`), h('ul', {}, ...edits.map((e) => h('li', {}, describe(e), h('button', { type: 'button', class: 'plain', 'aria-label': `Remove: ${describe(e)}`, onclick: () => { past.push(edits); future = []; edits = edits.filter((q) => q !== e); changed(); } }, glyph('x')))))) : ''].filter((c): c is HTMLElement => c !== ''));
      return;
    }
    const t = tool, cancel = button(tool === 'nouturn' ? 'Done' : 'Cancel', () => { stop(); panel(); }), title = h('h2', {}, style ? AS[style].name : NAME[t]), note = (s: string) => h('p', { class: 'soft' }, s);
    if (isKind(t)) {
      const oneEnd = stops.length > 1 && (!stops[0].on || !stops[stops.length - 1].on);
      box.replaceChildren(lesson(), title, ...(game && stops.length > 1 ? [h('p', { class: 'fine' }, `Price: ${pesos(price({ id: 0, type: 'add', kind: t, pts: points(), lanes, speed }, baseNet) + blocked().length * 6)}. You have ${pesos(purse())}.`)] : []), note(!stops.length ? `Press on a road and drag to where it should go. ${(style ? AS[style].tip : BUILD[t].tip)}` : stops.length === 1 ? 'Now click where it should go.' : 'Keep clicking to go further, or drag the road to bend it. It is only built when you press Build it.'), slice(), ...facts(t), ...(oneEnd ? [joinAt(net.proj.to(stops[stops.length - 1].on ? stops[0].p : stops[stops.length - 1].p), t, REACH * view.scale) ? h('p', { class: 'fine' }, 'One end stops short of a road. It will be joined for you when you build.') : warn('One end is far from any road, so it will be a dead end. Drag its dot to a road.')] : []),
        ...(t === 'ramp' ? [choice([['Down ramp', !rising, () => (rising = false)], ['On-ramp', rising, () => (rising = true)]]), h('p', { class: 'fine' }, rising ? 'Cars drive up from the road onto the skyway.' : 'Cars leave the skyway and come down to the road.')] : []),
        ...(t === 'tunnel' ? [] : [choice([['Find a way', !straight, () => { straight = false; reroute(); sketch(); }], ['Straight line', straight, () => { straight = true; reroute(); sketch(); }]])]),
        ...(t === 'path' ? [] : [h('details', { ...(more ? { open: '' } : {}), ontoggle: (ev: Event) => { more = (ev.target as HTMLDetailsElement).open; } }, h('summary', {}, `Options: ${lanes} lane${lanes > 1 ? 's' : ''}, ${speed} km/h`), stepper(oneway ? 'Lanes' : 'Lanes, both ways', lanes, '', oneway ? 1 : 2, oneway ? 1 : 2, 12, (n) => { lanes = n; reroute(); sketch(); }), stepper('Speed', speed, ' km/h', 10, 20, 100, (n) => (speed = n)),
          choice([['Two-way', !oneway, () => { chose = true; oneway = false; lanes = Math.max(2, lanes + (lanes % 2)); }], ['One-way, as drawn', oneway, () => { chose = true; oneway = true; }]]), h('p', { class: 'soft' }, 'Who can use it'), allow())]),
        h('p', { class: 'soft keys' }, 'Enter builds, Esc cancels, right-drag moves the map.'),
        h('div', { class: 'go two' }, button(stops.length ? 'Cancel' : 'Done', () => { const had = stops.length, t = tool, as = style; stop(); if (had) { tool = t; style = as; } panel(); }), stops.length || !edits.length ? button('Build it', build, { class: 'main', disabled: stops.length < 2 || !mask || wet() || !!blocked().length }) : button('Test it', test, { class: 'main' })));
      return;
    }
    if (t === 'clear') return void box.replaceChildren(title, note('Drag a box over the buildings to clear. Roads stay. In real life, the people living there would need new homes first.'), gone.length ? note(`${many(gone.length)} cleared so far.`) : '', h('div', { class: 'go two' }, button('Done', () => { stop(); panel(); }), button('Test it', test, { class: 'main', disabled: !edits.length })));
    if (t === 'moveuturn' && chosen) return void box.replaceChildren(title, note('Now click the road where the U-turn should go.'), cancel);
    if (t === 'coding') { const set = (rule: 'none' | 'strict') => { past.push(edits); future = []; edits = [...edits.filter((e) => e.type !== 'coding'), { id: nextId(), type: 'coding', rule }]; stop(); changed(); }, now = edits.find((e) => e.type === 'coding'); return void box.replaceChildren(title, note('On weekdays, number coding keeps private cars off the road by the last digit of their plate. Today’s rule, two digits a day, is already in every test.'), h('div', { class: 'group' }, button('Lift it: every car may drive', () => set('none')), button('Odd-even: half of all cars stay home', () => set('strict'))), note('The test compares only trips made both before and after. People who leave the car at home still have to travel, and this test cannot show how.'), now ? button('Back to today’s rule', () => { past.push(edits); future = []; edits = edits.filter((e) => e !== now); stop(); changed(); }) : '', cancel); }
    if (t === 'timer') {
      if (!lamp) return void box.replaceChildren(title, note(lamps().length ? 'Click a traffic light. Then set how many seconds each road stays green.' : 'No traffic lights are mapped here. Add one first with Traffic light, under Build.'), cancel);
      const l = lamp, other = l.others.length ? l.others.slice(0, 2).join(' and ') : 'People crossing', show_ = h('div', { class: 'timer' }), round = secs[0] + secs[1] + CHANGE_S * 2; show_.innerHTML = `${tick(secs[0], secs[1])}`; show_.append(h('span', {}, h('b', {}, l.main ?? 'This road'), `One full round takes about ${round} seconds.`));
      const go = () => { const at = net.proj.from(l.at), old = edits.filter((e) => e.type === 'timer' && Math.hypot(...(net.proj.to(e.at.p).map((v, i) => v - l.at[i]) as Pt)) < LIGHT_M); past.push(edits); future = []; edits = [...edits.filter((e) => !old.includes(e)), { id: nextId(), type: 'timer', at: { p: at }, main: secs[0], side: secs[1], road: l.main }]; lamp = null; stop(); changed(); toast('Timer set. Press Test it to see if it helps.'); };
      return void box.replaceChildren(title, show_, stepper(`Green: ${l.main ?? 'this road'}`, secs[0], ' s', 5, 10, 150, (n) => (secs[0] = n)), stepper(`Green: ${other}`, secs[1], ' s', 5, 10, 150, (n) => (secs[1] = n)), note('More seconds for one road mean a longer wait for the others.'), h('div', { class: 'go two' }, button('Cancel', () => { lamp = null; stop(); panel(); }), button('Set the timer', go, { class: 'main' })));
    }
    if (!chosen) return void box.replaceChildren(title, note({ bays: 'Click a road with jeepneys. They stop in bays beside it and no longer block the lane by the kerb.', green: 'Click the road that should get more green time at its lights.', nouturn: 'Click a yellow U-turn dot to close it. Drivers will turn somewhere else.', moveuturn: 'Click the yellow U-turn dot you want to move.', uturn: 'Point at a road. The blue ring shows where drivers would turn back. One click builds it, and both sides are joined for you.', light: 'Click the junction or crossing that needs a traffic light.', roundabout: 'Click a junction. Cars go round one way, so no traffic light is needed.', buslane: 'Click a road. One lane each way becomes only for buses and jeepneys. The road needs two lanes each way.', nolight: 'Click the traffic light to remove.', block: 'Click the exact spot to block. On a divided road this blocks only the side you tap.', ban: 'Click the road drivers are coming from.' }[t as string] ?? (style ? AS[style].tip : 'Click the road to change.')), t === 'roundabout' ? choice([['Small', ring === 14, () => (ring = 14)], ['Medium', ring === 20, () => (ring = 20)], ['Large', ring === 30, () => (ring = 30)]]) : '', cancel);
    if (t === 'ban') return void box.replaceChildren(title, note(`From ${chosen.name ?? 'this road'}. Now click the road they may not turn into, or ban every turn on one side.`), chosen.name ? choice([['This section', !whole, () => { whole = false; show(); }], [`All of ${chosen.name}`, whole, () => { whole = true; show(); }]]) : '', h('div', { class: 'row fill' }, ...(['left', 'right'] as const).map((side) => button(`No ${side} turns`, () => { const list = turnsOff(net, whole && chosen!.name ? sameRoad() : net.pieces.filter((p) => p.key === chosen!.key), side), id = nextId(); if (!list.length) return toast(`There is no ${side} turn here to ban.`); if (list.length > 60) toast(`That is ${list.length} turns, so the first 60 are banned.`); commitAll(list.slice(0, 60).map(([from, to], i): Edit => ({ id: id + i, type: 'ban', from, to }))); }))), cancel);
    const body: Child[] = [];
    if (t === 'oneway') {
      let a: Pt, b: Pt; if (whole && chosen.name) { const r = alongRoad(sameRoad()); a = r.start; b = r.end; } else { a = chosen.line[0]; b = chosen.line[chosen.line.length - 1]; }
      body.push(choice([[`Towards ${compass(a, b)}`, dir === 1, () => (dir = 1)], [`Towards ${compass(b, a)}`, dir === -1, () => (dir = -1)]]));
    }
    if (t === 'lanes' && style === 'wider') body.push(note(`It has ${chosen.lanes} lanes now. In real life a wider road may need land from the buildings beside it; this test does not count them.`)); else if (t === 'bays') body.push(note(chosen.jeeps ? `About ${Math.max(1, Math.round(chosen.jeeps))} jeepney route${chosen.jeeps > 1.5 ? 's' : ''} each way stop${chosen.jeeps > 1.5 ? '' : 's'} here. Bays need room beside the road, which this test does not count.` : 'No jeepney route is mapped here, so bays would change nothing.')); else if (t === 'green') body.push(note('Its lights stay green for longer. The roads that cross it wait longer.')); else if (t === 'buslane') body.push(note('One lane each way becomes only for buses and jeepneys. Other vehicles share what is left.'));
    if (t === 'lanes') body.push(style === 'wider' ? null as unknown as Child : button('Make it one lane each way', () => { lanes = chosen!.dir ? 1 : 2; panel(); }), stepper(chosen.dir ? 'Lanes on each side' : 'Lanes, both ways', lanes, '', 1, 1, 16, (n) => (lanes = n)));
    if (t === 'speed') body.push(stepper('Speed limit', speed, ' km/h', 5, 10, 100, (n) => (speed = n)));
    if (t === 'limit') body.push(note('Allowed vehicles:'), allow());
    const apply = () => { const base = { id: nextId(), target: whole && chosen!.name ? `road:${chosen!.name}` : chosen!.key }; commit(t === 'oneway' ? { ...base, type: t, dir } : t === 'lanes' ? { ...base, type: t, lanes } : t === 'speed' ? { ...base, type: t, speed } : t === 'limit' ? { ...base, type: t, mask } : t === 'buslane' || t === 'bays' || t === 'green' ? { ...base, type: t } : { ...base, type: 'close' }); };
    box.replaceChildren(h('h2', {}, `${style ? AS[style].name : NAME[t]}: ${chosen.name ?? 'unnamed road'}`), ...(chosen.name ? [choice([['This section', !whole, () => { whole = false; show(); }], [`All of ${chosen.name}`, whole, () => { whole = true; show(); }]])] : []), ...body.filter((c): c is Node => !!c), h('div', { class: 'go two' }, cancel, button('Apply', apply, { class: 'main', disabled: t === 'limit' && !mask })));
  }

  async function share() {
    const url = link();
    if (!edits.length) return toast('Make a change first, then share it as a link.');
    try { if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'What If Roads', text: `My road idea for ${map.name}`, url }); else { await navigator.clipboard.writeText(url); toast('Link copied. Anyone who opens it sees your idea.'); } }
    catch (e) { if ((e as Error).name !== 'AbortError') box.prepend(h('label', {}, 'Copy this link:', h('input', { value: url, readonly: true }))); }
  }
  /** Shows the newest traffic on the map while someone plays: today's, or the idea's as drivers get used to it. */
  function flow() {
    if (result) return; if (!edits.length) { if (today?.scene) view.setScene(today.scene, baseNet, true); else view.setScene(null, null); } else if (live?.scene) view.setScene(live.scene, net, true);
    view.lensOn(edits.length ? lens : 'traffic'); const moved = view.changes(edits.length && lens === 'changes' && live?.scene && today?.scene ? { scene: today.scene, net: baseNet } : null);
    if (view.scene && view.time < 900) view.time = 900; // the first minutes are nearly empty
    key.hidden = clockText.hidden = !view.scene; if (view.scene) legend( moved.more + moved.fewer > 0); if (view.scene && !frame) run();
  }
  const meterBox = h('div', { class: 'meter', role: 'status' }), inMinutes = (n: number) => `${n.toFixed(1)} min`;
  /** The live card: trip times now, how the idea is doing, and whether drivers have settled yet. */
  function meter() {
    score();
    if (workers.length) { const bar = box.querySelector('progress'); if (bar) bar.value = parts.reduce((a, b) => a + b, 0) / DAYS; } if (result) return;
    if (broken) return void meterBox.replaceChildren(h('p', { class: 'warn', role: 'alert' }, `Live traffic stopped: ${broken}. Reload the page to start it again.`));
    if (!today) return void meterBox.replaceChildren(h('b', {}, 'Starting today’s traffic…'), h('span', { class: 'soft' }, map.detail === 'major' ? 'All of Metro Manila takes a minute or two. Zoom in for a faster map.' : 'A few seconds.'));
    if (!edits.length) return void meterBox.replaceChildren(h('span', { class: 'dot' }), h('b', {}, today.round ? `Average trip now: ${inMinutes(today.before)}` : `About ${Math.round(today.before)} min so far…`), h('span', { class: 'soft' }, !today.round ? 'Drivers are still choosing their routes, so this will change. You can start building now.' : today.gap > 0.05 ? 'Change a road and watch this number. Traffic here is hard to pin down, so treat it as rough.' : 'Click any road to change it, and watch this number.'));
    const done = days.length === DAYS ? summarise(days).report : null, after = done?.after ?? live?.after, before = done?.before ?? live?.before ?? today.before;
    if (after === undefined) return void meterBox.replaceChildren(h('span', { class: 'dot busy' }), h('b', {}, 'Drivers are finding new routes…'));
    const pc = ((after - before) / before) * 100, top = Math.max(before, ...track, after), low = Math.min(before, ...track, after), y = (v: number) => 30 - ((v - low) / Math.max(0.2, top - low)) * 26, list = [before, ...track].slice(-24);
    const line = h('div', { class: 'spark', 'aria-hidden': 'true' }); line.innerHTML = `<svg viewBox="0 0 120 34" preserveAspectRatio="none"><path d="M0 ${y(before)}H120" stroke="#aab4bd" stroke-dasharray="3 3" fill="none" vector-effect="non-scaling-stroke"/><path d="${list.map((v, i) => `${i ? 'L' : 'M'}${(i / Math.max(1, list.length - 1)) * 120} ${y(v)}`).join('')}" stroke="${pc > 0 ? '#b3261e' : '#137a43'}" stroke-width="2.5" fill="none" vector-effect="non-scaling-stroke"/></svg>`;
    const views = h('div', { class: 'seg' }, ...([['Traffic', 'traffic'], ['What changed', 'changes']] as const).map(([n, v]) => button(n, () => { lens = v; flow(); meter(); }, { 'aria-pressed': lens === v })));
    meterBox.replaceChildren(h('div', { class: 'now' }, h('b', { class: Math.abs(pc) < 1 ? '' : pc > 0 ? 'up' : 'down' }, `${pc > 0 ? '+' : pc < 0 ? '−' : ''}${Math.abs(pc).toFixed(0)}%`), h('span', {}, `${inMinutes(before)} to ${inMinutes(after)}`, h('br'), h('span', { class: 'soft' }, !done && (live?.blocked ?? 0) > 0.01 ? `${Math.round(live!.blocked! * 100)}% of trips can no longer be made, so do not trust this number.` : done ? 'All three test days are done.' : live && live.round < 4 ? `Day ${live.round} after the change. Drivers are surprised.` : `Day ${live?.round ?? 1}. Drivers are finding new routes.`))), line, views,
      done ? button('See the full result', test, { class: 'main' }) : h('progress', { max: 1, value: parts.reduce((a, b) => a + b, 0) / DAYS, 'aria-label': 'Checking three test days' }));
  }
  function reveal() { end(); tried = true; const again = days; result = summarise(again); press(); if (closing) return endYear(); view.time = 900; play('after'); if (result.report.verdict === 'better') { party(); noise.once('success'); } else if (result.report.verdict === 'worse' || result.report.verdict === 'blocked') noise.once('jeepney_horn', 0.35); }
  function test() {
    prepare(); if (broken) return meter(); if (days.length === DAYS) return reveal(); workers = crew; stock(); steer();
    box.replaceChildren(h('h2', {}, 'Checking three test days'), h('ul', {}, ...edits.slice(0, 8).map((e) => h('li', {}, describe(e))), edits.length > 8 ? h('li', {}, `and ${edits.length - 8} more`) : ''), planned() ? h('p', { class: 'soft' }, planned()) : '', ...missed.map(warn), h('progress', { max: 1, value: 0, 'aria-label': 'Test progress' }), h('p', { class: 'soft' }, 'Watch the map: drivers are trying new routes now.'), button('Keep editing', () => { end(); panel(); })); for (const b of [undo, redo, reset]) b.setAttribute('disabled', ''); meter();
  }
  /** A short burst of paper when an idea clearly helps. */
  function party() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; const p = h('div', { class: 'party', 'aria-hidden': 'true' }, ...Array.from({ length: 70 }, (_, i) => h('i', { style: `left:${(i * 61.8) % 100}%;background:${['#ffd11a', '#0b57ff', '#e4483d', '#2f9e5b', '#fff'][i % 5]};animation-duration:${2.2 + ((i * 37) % 20) / 10}s;animation-delay:${((i * 53) % 90) / 100}s;--spin:${360 + ((i * 97) % 720)}deg` })));
    slot.append(p); setTimeout(() => p.remove(), 5600);
  }
  /** The clock on the wall: the test hour starts at the chosen time. */
  const clockAt = (at: string, s: number) => { const [n, half] = at.split(' '), m = Math.floor(s / 60), h = (+n + Math.floor(m / 60) - 1) % 12 + 1; return `${h}:${String(m % 60).padStart(2, '0')} ${half === 'noon' ? 'PM' : half === 'midnight' ? 'AM' : half}`; };
  const clock = () => { const t = `${when.name}, ${clockAt(when.at, view.time)}`; if (paceText.textContent !== t) paceText.textContent = t; };
  let lens: 'traffic' | 'changes' = 'traffic';
  const legend = (moved = false) => key.replaceChildren(...((moved ? [['More cars than before', '#7a3be0', 'solid', 7], ['Fewer cars than before', '#0b8f7a', 'dashed', 5], ['Jammed', '#d8392e', 'solid', 9]] : [['Moving', '#43ad72', 'solid', 4], ['Slow', '#f0a71f', 'solid', 6], ['Jammed', '#d8392e', 'solid', 9]]) as [string, string, string, number][]).map(([n, c, st, w]) => h('span', {}, h('i', { style: `border-top:${w}px ${st} ${c}` }), n)));
  function play(which: 'before' | 'after') {
    view.changes(null); view.lensOn('traffic');
    side = which; view.setScene(result![which], which === 'before' ? baseNet : net); view.setNet(which === 'before' ? baseNet : net, new Set(), which === 'before' ? [] : edits);
    key.hidden = clockText.hidden = false; legend();
    panel(); clock(); run();
  }
  /** How fast time passes on the map, in seconds of traffic for each second you watch. */
  const PACES: [string, number][] = [['Real time', 1], ['10× faster', 10], ['1 min per second', 60]]; let pace = 10; try { const p = +(localStorage.getItem('pace') ?? 10); if (PACES.some((q) => q[1] === p)) pace = p; } catch { /* storage is off */ }
  const paceText = h('span', {}), paceBox = h('div', { class: 'pace', role: 'group', 'aria-label': 'Speed of time' }); clockText.append(paceText, paceBox);
  const paces = () => paceBox.replaceChildren(...PACES.map(([n, v]) => button(n, () => { pace = v; try { localStorage.setItem('pace', String(v)); } catch { /* storage is off */ } paces(); }, { 'aria-pressed': pace === v }))); paces();
  /** Moves the clock and the cars, all the time. */
  function run() {
    cancelAnimationFrame(frame); let was = performance.now();
    const go = (now: number) => { if (!host.isConnected) return; if (playing) { const dt = Math.min(100, now - was); view.time += (dt / 1000) * pace; view.drift += (dt / 1000) * (pace === 1 ? 14 : pace === 10 ? 26 : 42); if (view.time > 4500) view.time = 900; const s = box.querySelector<HTMLInputElement>('input[type=range]'); if (s) s.value = String(view.time); if (view.scene) { view.redraw(); clock(); } } was = now; frame = requestAnimationFrame(go); };
    frame = requestAnimationFrame(go);
  }
  /** The result in one line, the same on the page and in a video. */
  const headline = (r: Report) => {
    const pc = Math.abs(r.change).toFixed(0), few = (n: number) => (n * 100 < 1 ? 'under 1%' : `${Math.round(n * 100)}%`);
    const steady = r.verdict === 'unsure' && !r.settled && r.low * r.high > 0 && Math.min(Math.abs(r.low), Math.abs(r.high)) > 150 * Math.max(r.gapBefore, r.gapAfter) && Math.abs(r.change) > REAL_CHANGE;
    const title = steady ? `Probably ${r.change < 0 ? 'helps' : 'makes it worse'}: trips about ${pc}% ${r.change < 0 ? 'shorter' : 'longer'}` : { better: `Might help: trips about ${pc}% shorter`, worse: `Might make it worse: trips about ${pc}% longer`, same: 'Little or no difference', unsure: 'Not clear either way', blocked: `Blocks ${few(r.blocked)} of trips` }[r.verdict];
    return { title, steady };
  };
  /** What each change did, worked out once for each result. */
  let made_: { of: Result; list: Project[] } | null = null; const mine = (): Project[] => { if (!result) return []; if (made_?.of !== result) made_ = { of: result, list: projects(edits, { net: baseNet, scene: result.before }, { net, scene: result.after }, flowOf(net).capacity) }; return made_.list; };
  const tens = (v: number) => (Math.round(v / 10) * 10).toLocaleString(), REAL_MIN = 0.5;
  /** "New bridge", or "New bridge 2" when there are several. */
  const called = (p: Project) => { const e = edits.find((q) => q.id === p.id)!, name = describe(e), same = edits.filter((q) => describe(q) === name); return same.length > 1 ? `${name} ${same.indexOf(e) + 1}` : name; };
  /** The result in one line, about the person's own project first. A project that hurts the whole map always says so. */
  const lead = (r: Report) => {
    const all = headline(r).title, used = mine().filter((p) => r.mine[p.id]?.count >= 30), changed_ = mine().filter((p) => p.road && p.road.was && p.road.now); if (r.verdict === 'worse' || r.verdict === 'blocked') return all;
    if (r.users && used.length) { const d = r.users.before - r.users.after, it = used.length > 1 ? 'your new roads' : `your ${called(used[0]).toLowerCase().replace(/^new /, '')}`; return r.settled && Math.abs(d) >= REAL_MIN ? (d > 0 ? `Drivers on ${it} save ${d.toFixed(1)} minutes a trip` : `Drivers on ${it} lose ${(-d).toFixed(1)} minutes a trip`) : `${tens(r.users.count)} vehicles an hour use ${it}`; }
    if (edits.length === 1 && edits[0].type === 'add' && edits[0].kind !== 'path') return `Almost nobody uses your ${called(mine()[0] ?? { id: edits[0].id } as Project).toLowerCase().replace(/^new /, '')}`;
    if (changed_.length === 1 && edits.length === 1) { const q = changed_[0].road!, d = q.now - q.was; if (r.settled && Math.abs(d) >= 1.5) return `${q.name} moves ${d > 0 ? 'faster' : 'slower'}: ${q.was.toFixed(0)} to ${q.now.toFixed(0)} km/h`; }
    return all;
  };
  /** Plain sentences about one project: what it joins, who uses it, and what happens beside it. Used on the page and in the printed report. */
  const story_ = (p: Project, r: Report) => {
    const u = r.mine[p.id], lines: string[] = [], KIND = ['cars', 'jeepneys', 'buses', 'trucks', 'tricycles', 'motorcycles'];
    if (p.joins) lines.push(`Links ${p.joins[0]} and ${p.joins[1]}. It is ${far(p.metres)} long.`); else if (p.metres > 60) lines.push(`${far(p.metres)} long.`);
    if (u && u.count >= 30) { const mix = u.by.map((v, i) => ({ v, n: KIND[i] })).filter((q) => q.v >= 10).sort((a, b) => b.v - a.v).slice(0, 3).map((q) => `${tens(q.v)} ${q.n}`); lines.push(`About ${tens(u.count)} vehicles an hour use it: ${mix.join(', ')}.`); if (p.kmh) lines.push(`Cars cross it at about ${p.kmh.toFixed(0)} km/h. It is ${Math.round(Math.min(1.2, p.full) * 100)}% full${p.full > 0.9 ? ', so it needs more lanes' : p.full < 0.15 ? ', so it has room to spare' : ''}.`); }
    else if (edits.some((e) => e.id === p.id && e.type === 'add' && e.kind !== 'path')) lines.push('Almost no vehicles use it. It may not be quicker than the roads already there. Try joining it to busier roads.');
    if (p.road && p.road.before + p.road.after > 20) lines.push(`${p.road.name}: ${tens(p.road.before)} vehicles an hour before, ${tens(p.road.after)} after. Speed ${p.road.was.toFixed(0)} to ${p.road.now.toFixed(0)} km/h.`);
    if (p.around) { const d = p.around.now - p.around.was; lines.push(Math.abs(d) < 1 ? `Streets within ${NEAR} metres move about as fast as before (${p.around.now.toFixed(0)} km/h).` : `Streets within ${NEAR} metres move ${d > 0 ? 'faster' : 'slower'}: ${p.around.was.toFixed(0)} to ${p.around.now.toFixed(0)} km/h.`); }
    if (p.jam) lines.push(`Watch ${p.jam}: it is jammed close by.`); return lines;
  };
  const nearRow = (q: Project['near'][number]) => h('li', {}, h('b', {}, q.name), h('span', {}, `${tens(Math.abs(q.after - q.before))} ${q.after < q.before ? 'fewer' : 'more'} vehicles an hour`), h('span', { class: q.before < 10 ? 'soft' : q.now - q.was > 1 ? 'up' : q.was - q.now > 1 ? 'down' : 'soft' }, `${q.before < 10 ? 'was empty' : `${q.was.toFixed(0)} to ${q.now.toFixed(0)} km/h`}`));
  const card_ = (p: Project, r: Report) => { const u = r.mine[p.id], e = edits.find((q) => q.id === p.id)!, spot = e.type === 'add' ? e.pts.map((d) => net.proj.to(d.p)) : 'at' in e ? [net.proj.to(e.at.p)] : [];
    return h('section', { class: 'project' }, h('div', { class: 'head' }, h('h3', {}, called(p)), spot.length ? button('Show', () => view.focus(spot), { 'aria-label': `Show ${called(p)} on the map` }) : ''),
      u && u.count >= 30 ? h('div', { class: 'pair' }, ...([['Their trip before', u.before, ''], ['After', u.after, 'after']] as const).map(([n, v, c]) => h('div', { class: c }, h('i', { style: `width:${(v / Math.max(u.before, u.after)) * 100}%` }), h('span', {}, n), h('b', {}, `${v.toFixed(1)} min`)))) : '',
      ...story_(p, r).map((t) => h('p', {}, t)), p.near.length ? h('div', {}, h('b', {}, 'Nearby streets that change most'), h('ul', { class: 'near' }, ...p.near.map(nearRow))) : ''); };
  /** Ten seconds to share: before, after, and what changed. */
  async function film() {
    const r = result!.report, name = story?.title ?? (edits.length === 1 ? describe(edits[0]) : `${edits.length} road changes`); let halt = false;
    const bar = h('progress', { max: 1, value: 0, 'aria-label': 'Video progress' }) as HTMLProgressElement; box.replaceChildren(h('h2', {}, 'Making your video'), h('p', { class: 'soft', role: 'status' }, 'It takes about 12 seconds. Keep this tab open.'), bar, button('Stop', () => { halt = true; })); filming = true; playing = true;
    try {
      const at = (which: 'before' | 'after') => () => { view.time = 1500; play(which); };
      const clip = await record(view.pictures, view.frames, [{ seconds: 4, label: 'Before', start: at('before') }, { seconds: 4, label: 'After', start: at('after') }, { seconds: 3, label: '', start: () => {}, big: lead(r), small: `Whole map: ${r.before.toFixed(1)} min before, ${r.after.toFixed(1)} min after, on average` }], name, (k) => { bar.value = k; }, () => halt || !host.isConnected);
      if (clip) { const file = new File([clip], `what-if-roads.${clip.type.includes('mp4') ? 'mp4' : 'webm'}`, { type: clip.type }); if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'What If Roads', text: name }).catch(() => {}); else { const a = h('a', { href: URL.createObjectURL(file), download: file.name }) as HTMLAnchorElement; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('Video saved to your downloads.'); } }
    } catch (e) { console.warn(e); toast('The video could not be made in this browser.'); } finally { filming = false; if (result) panel(); }
  }
  let filming = false;
  /** The view as one picture, without buttons, with the credit the map data asks for. */
  const snapshot = () => new Promise<HTMLCanvasElement>((done) => { let first = true; const stop = view.frames(() => { if (!first) return; first = false; stop(); const [a, b] = view.pictures(), c = document.createElement('canvas'); c.width = a.width; c.height = a.height; const g = c.getContext('2d')!, k = a.width / a.clientWidth; g.drawImage(a, 0, 0); g.drawImage(b, 0, 0, c.width, c.height); g.font = `${12 * k}px Overpass, sans-serif`; g.textAlign = 'right'; const t = 'What If Roads. Map data © OpenStreetMap contributors'; g.fillStyle = '#ffffffd0'; g.fillRect(c.width - g.measureText(t).width - 16 * k, c.height - 22 * k, c.width, 22 * k); g.fillStyle = '#17222d'; g.fillText(t, c.width - 8 * k, c.height - 7 * k); done(c); }); view.redraw(); view.map.triggerRepaint(); });
  const give = (blob: Blob, name: string) => { const a = h('a', { href: URL.createObjectURL(blob), download: name }) as HTMLAnchorElement; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  async function picture() { (await snapshot()).toBlob((b) => { if (b) { give(b, 'what-if-roads.png'); toast('Picture saved to your downloads.'); } }, 'image/png'); }
  /** Traffic on each named road, before and after, worked out from the test shown on the map. */
  function roadTable(): { name: string; km: number; before: number; after: number; was: number; now: number; used: [number, number] }[] {
    const sum = (sc: Scene, n: Network) => { const m = new Map<string, { m: number; v: number; h: number; c: number }>(), f = flowOf(n); sc.links.forEach((l, i) => { const p = n.pieces[l.piece]; if (!p?.name || p.far || p.cls.endsWith('_link')) return; const len = lineLength(p.line), q = m.get(p.name) ?? m.set(p.name, { m: 0, v: 0, h: 0, c: 0 }).get(p.name)!; q.c += (f.capacity[i] ?? 0) * len; let s = 0, c = 0; for (let b = 3; b < 12; b++) { const v = sc.speed[b * sc.links.length + i]; if (v) { s += v; c++; } } q.m += len; q.v += sc.cars[i] * len; q.h += (sc.cars[i] * len) / 1000 / Math.max(1, c ? s / c : 30); }); return m; };
    const a = sum(result!.before, baseNet), b = sum(result!.after, net); return [...a].map(([name, q]) => { const z = b.get(name); return { name, km: q.m / 1000, before: q.v / q.m, after: z ? z.v / z.m : 0, was: q.v / 1000 / Math.max(1e-6, q.h), now: z ? z.v / 1000 / Math.max(1e-6, z.h) : 0, used: [q.v / (q.c || 1), z ? z.v / (z.c || 1) : 0] as [number, number] }; }).filter((q) => q.km > 0.3 && q.before + q.after > 60).sort((x, y) => Math.abs(y.after - y.before) * y.km - Math.abs(x.after - x.before) * x.km);
  }
  /** A plain report on one or two sheets, for a meeting. It always says how far it can be trusted. */
  async function report(r: Report) {
    const shot = await snapshot(), rows = roadTable(), { title } = headline(r), list = mine(), n = (v: number) => Math.round(v / 10) * 10, link = location.href, img = h('img', { src: shot.toDataURL('image/jpeg', 0.88), alt: 'The map' });
    const sheet = h('dialog', { class: 'sheet', 'aria-label': 'Report' }) as HTMLDialogElement, page = h('article', {}, h('h1', {}, story?.title ?? (edits.length === 1 ? describe(edits[0]) : `${edits.length} road changes`)), h('p', { class: 'soft' }, `${map.name}. ${when.name}. ${new Date().toLocaleDateString('en-PH', { dateStyle: 'long' })}`), img,
      h('h2', {}, lead(r)), ...list.slice(0, 12).flatMap((p) => { const u = r.mine[p.id]; return [h('h3', {}, called(p)), ...(u && u.count >= 30 ? [h('p', {}, `The people who use it: ${u.before.toFixed(1)} minutes a trip before, ${u.after.toFixed(1)} after.`)] : []), ...story_(p, r).map((t) => h('p', {}, t)), ...(p.near.length ? [h('table', {}, h('tr', {}, ...['Nearby street', 'Vehicles an hour before', 'after', 'Speed before', 'after'].map((t) => h('th', {}, t))), ...p.near.map((q) => h('tr', {}, h('td', {}, q.name), h('td', {}, tens(q.before)), h('td', {}, tens(q.after)), h('td', {}, q.before < 10 ? '' : `${q.was.toFixed(0)} km/h`), h('td', {}, `${q.now.toFixed(0)} km/h`))))] : [])]; }),
      h('h3', {}, `The whole map: ${title.replace(/^./, (c) => c.toLowerCase())}`), h('p', {}, `Average trip: ${r.before.toFixed(1)} minutes before, ${r.after.toFixed(1)} after. Across ${r.tests} test days the change was ${r.low.toFixed(1)}% to ${r.high.toFixed(1)}%. ${r.settled ? 'Traffic settled.' : 'Traffic did not fully settle, so do not rely on the exact number.'}`), h('p', {}, `${Math.round(r.faster * 100)}% of trips get clearly faster and ${Math.round(r.slower * 100)}% clearly slower.${r.blocked ? ` ${Math.max(0.1, r.blocked * 100).toFixed(1)}% can no longer be made.` : ''}${r.settled && Math.abs(r.change) > REAL_CHANGE ? ` Together, people ${r.saved > 0 ? 'save' : 'lose'} about ${(Math.round(Math.abs(r.saved) / 10) * 10).toLocaleString()} hours in this hour of traffic.` : ''}`),
      h('h3', {}, 'What changes'), h('ul', {}, ...edits.map((e) => h('li', {}, describe(e)))), gone.length ? h('p', {}, `${many(gone.length)} would have to be cleared.`) : '',
      h('h3', {}, 'By vehicle, average trip in minutes'), h('table', {}, h('tr', {}, ...['Vehicle', 'Before', 'After'].map((t) => h('th', {}, t))), ...r.byVehicle.map((v) => h('tr', {}, h('td', {}, LABEL[VEHICLES[v.v]]), h('td', {}, v.before.toFixed(1)), h('td', {}, v.after.toFixed(1))))),
      h('h3', {}, 'Roads that change most (one test day)'), h('table', {}, h('tr', {}, ...['Road', 'Vehicles an hour before', 'after', 'Speed before', 'after', 'Grade before', 'after'].map((t) => h('th', {}, t))), ...rows.slice(0, 12).map((q) => h('tr', {}, h('td', {}, q.name), h('td', {}, String(n(q.before))), h('td', {}, String(n(q.after))), h('td', {}, `${q.was.toFixed(0)} km/h`), h('td', {}, `${q.now.toFixed(0)} km/h`), h('td', {}, grade(q.used[0])[0]), h('td', {}, grade(q.used[1])[0])))), h('p', { class: 'soft' }, 'Grade: how full the road is on average, from A (free) to F (over its limit). One jammed junction can hide inside a good average.'),
      h('h3', {}, 'What a licensed engineer still has to do'), h('ul', { class: 'todo' }, ...['Count vehicles, turns and people crossing at every junction the idea touches.', 'Survey the land: who owns it, what is under it, and how high the ground is.', 'Design slopes, bends, merging lengths and turning space for buses and trucks.', 'Check flooding and drainage, above all for a tunnel or underpass.', 'Check safety for people walking and cycling.', 'Work out the real cost, and new homes for anyone who must move.', 'Repeat the traffic study with the real counts.'].map((t) => h('li', {}, t))),
      h('h3', {}, 'Before you use this'), h('ul', {}, ...['This is a simple estimate for comparing ideas. It is not a traffic study, and a traffic engineer has not checked it.', `Trips are estimated, not counted. Rush hour is set so that cars average near the speed published for Manila, but single roads are not checked, and big roads such as EDSA carry fewer vehicles here than published counts.`, `Differences under ${REAL_CHANGE}% can be chance.`, 'Cost, land, flooding, parking, stops for loading and people crossing are not included.'].map((t) => h('li', {}, t))), h('p', { class: 'soft' }, 'Open this idea: ', h('a', { href: link }, 'link to the map')), h('p', { class: 'soft' }, 'What If Roads. Map data © OpenStreetMap contributors, Overture Maps Foundation.'));
    const csv = () => give(new Blob([['Road,Length km,Vehicles an hour before,Vehicles an hour after,Speed before km/h,Speed after km/h', ...rows.map((q) => [`"${q.name.replace(/"/g, '""').replace(/^[=+@-]/, "'$&")}"`, q.km.toFixed(2), n(q.before), n(q.after), q.was.toFixed(1), q.now.toFixed(1)].join(','))].join('\n')], { type: 'text/csv' }), 'what-if-roads.csv');
    sheet.append(h('div', { class: 'row fill noprint' }, button('Print or save as PDF', () => print(), { class: 'main' }), button('Numbers for a spreadsheet', csv), button('Close', () => sheet.close())), page); sheet.addEventListener('close', () => { sheet.remove(); document.body.classList.remove('printing'); }); document.body.append(sheet); document.body.classList.add('printing'); sheet.showModal();
  }
  function verdict(r: Report) {
    if (filming) return;
    const mins = (n: number) => `${n.toFixed(1)} min`, few = (n: number) => (n * 100 < 1 ? 'under 1%' : `${Math.round(n * 100)}%`);
    const { title, steady } = headline(r), own = mine();
    const range = `Across ${r.tests} test days, travel time changed by ${r.low.toFixed(1)}% to ${r.high.toFixed(1)}%.`;
    const slider = h('input', { type: 'range', min: 0, max: 5400, step: 10, value: view.time, 'aria-label': 'Time of the test', oninput: (e: Event) => { view.time = +(e.target as HTMLInputElement).value; view.redraw(); clock(); } });
    box.replaceChildren(h('div', { class: 'row' }, h('div', { class: 'seg' }, button('Before', () => play('before'), { 'aria-pressed': side === 'before' }), button('After', () => play('after'), { 'aria-pressed': side === 'after' })), iconButton(playing ? 'pause' : 'play', playing ? 'Pause' : 'Play', () => { playing = !playing; panel(); })), slider,
      h('div', { class: r.verdict === 'worse' || r.verdict === 'blocked' ? r.verdict : r.settled && r.users && r.users.before - r.users.after >= REAL_MIN ? 'better' : r.verdict }, h('p', { class: 'big' }, lead(r))), ...own.slice(0, 3).map((p) => card_(p, r)), ...(own.length > 3 ? [h('details', {}, h('summary', {}, `${own.length - 3} more changes`), ...own.slice(3, 30).map((p) => card_(p, r)))] : []),
      h('h3', {}, 'The whole map'), h('p', {}, h('b', {}, `${title}.`), ` Average trip: ${mins(r.before)} before, ${mins(r.after)} after. ${range}`),
      ...(Math.abs(r.change) > REAL_CHANGE && r.settled ? [h('p', { class: 'users' }, h('b', {}, `Together, people ${r.saved > 0 ? 'save' : 'lose'} about ${(Math.round(Math.abs(r.saved) / 10) * 10).toLocaleString()} hours`), ' in this one hour of traffic.')] : []),
      h('p', {}, `Of all trips on this map, ${few(r.faster)} get clearly faster and ${few(r.slower)} get clearly slower.`), ...(!r.settled ? [h('p', { class: 'warn' }, `Travel times did not fully settle after ${r.rounds} rounds, so ${steady ? 'trust the direction, not the exact number' : 'do not rely on this result'}. Drivers could still save ${(Math.max(r.gapBefore, r.gapAfter) * 100).toFixed(0)}% by switching routes.`)] : []),
      ...(Math.abs(r.change) > 40 ? [h('p', { class: 'warn' }, 'This is an unusually big change. It often means one junction jams and the queue spreads, partly because drivers cannot leave this map to go around. Trust the direction, not the size.')] : []),
      ...(r.unfinished > 0.02 ? [h('p', { class: 'warn' }, `${few(r.unfinished)} of trips were still stuck when the test ended, so the real delay is higher than shown.`)] : []), ...[...new Set(r.warnings)].map((w) => h('p', { class: 'warn' }, w)), ...(r.blocked && r.verdict !== 'blocked' ? [h('p', { class: 'warn' }, `Some trips can no longer be made (${few(r.blocked)}).`)] : []),
      ...(edits.some((e) => e.type === 'add' && e.kind === 'path') ? r.walk : []).map((w) => h('p', {}, w.before === null ? `Walking across the new link takes ${mins(w.after)}. There was no mapped walking route before.` : `Walking between its two ends: ${mins(w.before)} before, ${mins(w.after)} after.`)), ...r.walk.flatMap((w) => { if (!w.near || w.near.walk[1] - w.near.walk[0] < 100) return []; const k = (v: number) => (Math.round(v / 100) * 100).toLocaleString(), at = w.road ? ` of ${w.road}` : ' of it'; return [h('div', { class: 'reach' }, h('b', {}, `${k(w.near.walk[1] - w.near.walk[0])} more people within a 15-minute walk${at}`), h('span', {}, `On foot: ${k(w.near.walk[0])} before, ${k(w.near.walk[1])} after. By bike in 10 minutes: ${k(w.near.bike[0])} before, ${k(w.near.bike[1])} after. This counts homes nearby, not customers.`))]; }), ...(r.switched ? [h('p', {}, `About ${r.switched} short trips switch to walking or cycling.`)] : []), ...(r.coded ? [h('p', {}, r.coded > 0 ? `About ${(Math.round(r.coded / 10) * 10).toLocaleString()} more cars an hour stay home. The times compare only people who still drive. The others still have to travel, and this test cannot show how.` : `About ${(Math.round(-r.coded / 10) * 10).toLocaleString()} more cars an hour come back on the road. The times compare people who drive today.`)] : []),
      ...(planned() ? [h('p', {}, planned())] : []), ...(gone.length ? [h('p', { class: 'warn' }, `The price: ${many(gone.length)} cleared to make room.`)] : []),
      h('div', { class: 'row fill' }, button('Keep editing', () => { result = null; key.hidden = clockText.hidden = true; playing = true; view.setNet(net, new Set(), edits); view.setPins(pins()); flow(); panel(); }), button('Share', share, { class: 'main' })), h('div', { class: 'row fill' }, button('Save', keepIdea), button('New idea', fresh)), h('div', { class: 'row fill' }, button('Report to print', () => report(r)), button('Save a picture', picture)), canRecord() ? button('Make a short video', film) : '',
      h('details', {}, h('summary', {}, 'By vehicle'), h('table', {}, h('tr', {}, ...['Average trip', 'Before', 'After'].map((t) => h('th', {}, t))), ...r.byVehicle.map((v) => h('tr', {}, h('td', {}, LABEL[VEHICLES[v.v]]), h('td', {}, mins(v.before)), h('td', {}, mins(v.after)))))),
      ...(r.roads.length ? [h('details', {}, h('summary', {}, 'Roads that change most'), h('ul', {}, ...r.roads.map((q) => h('li', {}, `${q.name}: ${Math.abs(q.hours).toFixed(0)} vehicle-hours ${q.hours < 0 ? 'less' : 'more'} waiting`))))] : []),
      h('details', {}, h('summary', {}, 'How far to trust this'), h('ul', {}, ...['This is a simple estimate, not a traffic study. Use it to compare ideas, not to predict exact minutes.', 'The roads are from OpenStreetMap. The trips are estimated from road sizes and buildings, not from real traffic counts.', 'Lane counts come from OpenStreetMap where people have mapped them. Elsewhere, and for missing speed limits, a typical value for that kind of road is used. Click a road to see which.', 'Jeepneys and buses pick quick main roads here. Real ones follow fixed routes.', 'It ignores cost, land, flooding, parking, loading stops and new trips a road may attract.', `It tested ${r.trips.toLocaleString()} trips over ${r.tests} days, using the same trips before and after.`].map((t) => h('li', {}, t)))));
  }
  view.setMood(mood()); view.onSlow = () => { if (level === 'low' || look.quality) return; level = level === 'high' ? 'medium' : 'low'; view.setMood(mood()); looks(); toast(`3D detail is now ${level === 'low' ? 'Low' : 'Medium'}, so the replay stays smooth. Change it under the eye button.`); };
  changed(); setTimeout(() => { if (host.isConnected) { prepare(); meter(); } }, 400);
  view.aerial = !!look.aerial; press(); void view.dress(look); if (look.photo) void view.satellite(true); if (look.tilt && !edits.length) { void view.tilt(true, undefined, !!look.top); press(); }
 const spots = () => { const pts = net.pieces.filter((p) => p.isNew || p.closed).flatMap((p) => p.line); if (pts.length) return pts; const at = edits.flatMap((e) => ('at' in e ? [net.proj.to(e.at.p)] : [])); if (at.length) return at; const keys = new Set(turned()); return net.pieces.filter((p) => keys.has(p.key) || edits.some((e) => 'target' in e && (e.target === p.key || (!!p.name && e.target === `road:${p.name}`)))).flatMap((p) => p.line); }, focus = () => view.focus(spots());
  const arrive = () => { if (!(look.tilt ?? edits.some((e) => e.type === 'add' && HIGH.has(e.kind)))) return focus(); void view.tilt(true, spots(), !!look.top); press(); };
  if (edits.length) { arrive(); prepare(); }
  if (greet && !edits.length) {
    greet = false; slot.classList.add('greeting'); const was = look.tilt; void view.tilt(true).then(() => view.tour()); press();
    const go = (then?: () => void) => { hello.remove(); slot.classList.remove('greeting'); view.rest(); look.tilt = was ?? true; press(); then?.(); };
    const hello = h('section', { class: 'hello', 'aria-label': 'Welcome' }, h('div', {}, h('h1', {}, 'Fix Manila traffic. Or make it worse.'), h('p', {}, 'Change any road on the real map, press “Test it”, and watch what happens to everyone’s trip.'), h('div', { class: 'row' }, button('Start building', () => go(), { class: 'main' }), button('Play the city game', () => go(() => void playGame())), button('Show me an idea', () => go(() => openExample(EXAMPLES.find((e) => e.id === 'mckinley')!))))));
    slot.append(hello);
  }
  /** Offers the streets around the middle of the view, when this map does not have them. */
  const here = h('button', { type: 'button', class: 'here', hidden: true, onclick: () => { const at = view.centre; if (map.detail !== 'major' && edits.length && edits.every((e) => 'target' in e || 'at' in e || e.type === 'add' || e.type === 'clear')) { const id = spotAt(at), b = spotBox(id)!, fits = edits.every((e) => (e.type === 'add' ? e.pts.map((d) => d.p) : 'at' in e ? [e.at.p] : []).every(([x, y]) => x > b[1] && x < b[3] && y > b[0] && y < b[2])); if (spotBox(map.id) && fits) return void open(id, edits).then(() => current?.see(at)); if (!confirm('Moving to these streets starts a new idea. Continue?')) return; } void goTo(at); } }); area.append(here);
  view.onStay = (at) => { const [s, w, n, e] = map.bbox, m = 0.004, off = map.detail === 'major' ? view.zoom >= 13.6 : at[1] < s + m || at[1] > n - m || at[0] < w + m || at[0] > e - m; here.hidden = !off || !inMetro(at) || !!result || workers.length > 0 || slot.classList.contains('greeting'); here.textContent = map.detail === 'major' ? 'Only main roads here. Open every street' : 'Open every street here'; };
  const load = (e: Example) => { if (game) { game = null; prepare(); } if (edits.length) past.push(edits); future = []; stop(); edits = e.edits; story = e; changed(); arrive(); prepare(); };
  const keys = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input,select,textarea,dialog') || (about as HTMLDialogElement).open || workers.length || result) return; const z = (e.ctrlKey || e.metaKey) && e.key.toLowerCase();
    if (z === 'z') { e.preventDefault(); (e.shiftKey ? redo : undo).click(); } else if (z === 'y') { e.preventDefault(); redo.click(); }
    else if (e.key === 'Escape' && !menu.hidden) shut(); else if (e.key === 'Escape' && tool) { const t = tool, as = style, had = stops.length || chosen; stop(); if (had) { tool = t; style = as; } showSlots(); panel(); }
    else if (e.key === 'Enter' && stops.length > 1 && !(e.target as HTMLElement).closest('button')) { if (blocked().length) toast('Buildings are in the way. Clear them first, or try another way.'); else build(); }
  };
  addEventListener('keydown', keys);
  return { see(at: Pt) { const [s, w, n, e] = map.bbox, m = 0.003; if (map.detail === 'major' || at[1] < s + m || at[1] > n - m || at[0] < w + m || at[0] > e - m) return false; view.visit(at); return true; }, close() { clearInterval(ticking); removeEventListener('keydown', keys); end(); fire(); cancelAnimationFrame(frame); result = null; noise.close(); view.remove(); }, share, load, tell, play: begin };
}

function route() {
  const q = location.hash.slice(1), idea = q.startsWith('i=') ? decodeIdea(q.slice(2)) : null;
  if (idea) open(idea.area, idea.edits, idea.map); else { greet = !q; open(q.startsWith('a=') ? q.slice(2) : q ? areas[0].id : 'mckinley', [], null, q.startsWith('i=') ? 'That link is broken or incomplete, so the idea could not be opened.' : undefined); }
}
addEventListener('hashchange', route); route();

/** Tells people with an old tab open that a newer version is ready. The idea on screen lives in the address, so nothing is lost by reloading. */
let asked = 0;
async function fresher() {
  if (document.hidden || Date.now() - asked < 240000 || document.querySelector('.newer')) return; asked = Date.now();
  try { const r = await fetch(`./version.json?${asked}`, { cache: 'no-store' }); if (!r.ok || (await r.json()).build === __BUILD__) return; app.append(h('div', { class: 'newer', role: 'status' }, h('span', {}, 'A newer version of this site is ready.'), button('Update now', () => location.reload(), { class: 'main' }))); } catch { /* offline: ask again later */ }
}
addEventListener('focus', () => void fresher()); document.addEventListener('visibilitychange', () => void fresher()); setInterval(() => void fresher(), 300000);

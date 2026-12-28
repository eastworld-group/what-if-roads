import './style.css';
import areas from '../scripts/areas.json';
import { ALL_VEHICLES, VEHICLES, bit, openMap, type DrawPt, type Edit, type MapData, type Pt } from './sim/types';
import { alongRoad, buildNetwork, type Network, type Piece } from './sim/network';
import { buildFlow, cutOff } from './sim/junctions';
import { bearing } from './sim/geo';
import type { Report, Result } from './sim/compare';
import { decodeIdea, encodeIdea } from './share';
import { MapView } from './ui/mapview';

const app = document.getElementById('app')!;
type Child = Node | string | null | false;
function h(tag: string, props: Record<string, any> = {}, ...kids: Child[]): HTMLElement {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : v !== undefined && v !== false && e.setAttribute(k, String(v));
  e.append(...kids.filter((k): k is Node | string => k !== null && k !== false)); return e;
}
const button = (label: string, go: () => void, props: Record<string, any> = {}) => h('button', { type: 'button', onclick: go, ...props }, label);
const LABEL: Record<string, string> = { car: 'Private cars', jeepney: 'Jeepneys', bus: 'Buses', truck: 'Trucks', tricycle: 'Tricycles', motorcycle: 'Motorcycles' };
type Tool = 'road' | 'bridge' | 'path' | 'oneway' | 'uturn' | 'close' | 'lanes' | 'limit';
const TOOLS: [Tool, string, string][] = [
  ['road', 'Add road', 'M4 20C8 10 16 14 20 4'], ['bridge', 'Add bridge', 'M2 16h20M5 16v4M19 16v4M4 16c4-9 12-9 16 0'], ['path', 'Walk + bike bridge', 'M2 18h20M4 18c4-7 12-7 16 0M12 3v2M12 6v4'], ['oneway', 'Make one-way', 'M4 12h15M13 6l6 6-6 6'],
  ['uturn', 'U-turn slot', 'M7 20V10a5 5 0 0 1 10 0v7M13 14l4 4 4-4'], ['close', 'Close road', 'M5 5l14 14M19 5L5 19'], ['lanes', 'Change lanes', 'M5 3v18M19 3v18M12 3v4M12 10v4M12 17v4'], ['limit', 'Limit vehicles', 'M12 3a9 9 0 1 0 .01 0M7 12h10']];
const icon = (d: string) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`; return s; };

function home(message?: string) {
  history.replaceState(null, '', location.pathname);
  app.replaceChildren(h('main', { class: 'home' }, h('div', {}, h('h1', {}, 'What If Roads'), h('p', {}, 'Draw a road idea on a real map, then test whether it might reduce traffic.')),
    message ? h('p', { class: 'warn', role: 'alert' }, message) : null, h('h2', {}, 'Pick an area'),
    h('div', { class: 'areas' }, ...areas.map((a) => h('button', { type: 'button', onclick: () => open(a.id) }, h('b', {}, a.name), h('span', { class: 'soft' }, a.detail === 'major' ? 'Main roads only' : 'All mapped roads, paths and buildings')))),
    h('p', { class: 'soft' }, 'Results are estimates from a simple model, not a traffic study. Map data © OpenStreetMap contributors.')));
}

async function open(id: string, edits: Edit[] = [], mapDate?: string | null) {
  const area = areas.find((a) => a.id === id);
  if (!area) return home('That link points to an area this site does not have.');
  app.replaceChildren(h('main', { class: 'home' }, h('p', { role: 'status' }, `Opening ${area.name}…`)));
  let map: MapData;
  try { const r = await fetch(`./data/${id}.json`); if (!r.ok) throw 0; map = openMap(await r.json()); }
  catch { return home(`The road map for ${area.name} has not been downloaded yet, so it cannot be opened.`); }
  editor(map, edits, !!mapDate && mapDate !== map.osmTimestamp);
}

function editor(map: MapData, edits: Edit[], stale: boolean) {
  let net: Network = buildNetwork(map, edits); const baseNet = buildNetwork(map), baseFlow = buildFlow(baseNet);
  let past: Edit[][] = [], tool: Tool | null = null, draft: DrawPt[] = [], lanes = 2, speed = 40, mask = 1, whole = false, chosen: Piece | null = null, cut = 0, busy = 1, dir: 1 | -1 = 1;
  let result: Result | null = null, worker: Worker | null = null, frame = 0;
  const canvas = h('canvas', { 'aria-label': `Map of ${map.name}` }) as HTMLCanvasElement, sheet = h('section', { class: 'sheet', 'aria-label': 'Tools' }), key = h('div', { class: 'key', hidden: true });
  const undo = button('Undo', () => { if (draft.length) { draft.pop(); sketch(); return panel(); } const p = past.pop(); if (p) { edits = p; changed(); } });
  const reset = button('Reset', () => { if (edits.length || draft.length) { past.push(edits); edits = []; stop(); changed(); toast('All changes removed. Undo brings them back.'); } });
  const area = h('div', { class: 'map' }, canvas, h('div', { class: 'top' }, button('Areas', () => { stop(); worker?.terminate(); home(); }), h('span', { class: 'gap' }), undo, reset), key,
    h('div', { class: 'credit' }, h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' }, '© OpenStreetMap contributors')));
  app.replaceChildren(h('div', { class: 'stage' }, area, sheet));
  const view = new MapView(canvas); view.setMap(map, net);
  const toast = (t: string) => { area.querySelector('.toast')?.remove(); const e = h('div', { class: 'toast', role: 'status' }, t); area.append(e); setTimeout(() => e.remove(), 4000); };
  const nextId = () => Math.max(0, ...edits.map((e) => e.id), ...past.flat().map((e) => e.id)) + 1;
  const link = () => `${location.origin}${location.pathname}#i=${encodeIdea({ area: map.id, map: map.osmTimestamp, edits })}`;

  function changed() {
    result = null; cancelAnimationFrame(frame); view.scene = null; key.hidden = true; net = buildNetwork(map, edits); view.setNet(net); chosen = null; view.picked.clear();
    const lost = edits.length ? cutOff(baseFlow, buildFlow(net)) : []; cut = lost.length; view.alerts = lost.map((n) => net.xy[n] as Pt);
    history.replaceState(null, '', edits.length ? link() : `${location.pathname}#a=${map.id}`); panel();
  }
  const commit = (e: Edit) => { past.push(edits); edits = [...edits, e]; tool = null; draft = []; view.sketch = null; changed(); };
  const sketch = () => { view.sketch = draft.length ? { pts: draft.map((d) => net.proj.to(d.p)), kind: tool ?? 'road' } : null; view.redraw(); };
  function stop() { tool = null; draft = []; chosen = null; view.sketch = null; view.picked.clear(); view.redraw(); }
  const sameRoad = () => net.pieces.filter((p) => p.name === chosen!.name && p.mask > 0);
  const pick = () => { view.picked = new Set(!chosen ? [] : whole && chosen.name ? sameRoad() : net.pieces.filter((p) => p.key === chosen!.key)); view.redraw(); };
  const target = () => (whole && chosen!.name ? `road:${chosen!.name}` : chosen!.key);

  view.onTap = (at) => {
    if (!tool || result) return;
    const usable = (p: Piece) => (tool === 'path' ? p.walk : p.mask > 0 && !p.uturn), hit = view.hit(at, usable);
    if (tool === 'road' || tool === 'bridge' || tool === 'path') { draft.push(hit ? { p: net.proj.from(hit.at), on: hit.piece.key } : { p: net.proj.from(at) }); sketch(); return panel(); }
    if (!hit) return toast('Tap closer to a road, or zoom in first.');
    if (tool === 'uturn') return commit({ id: nextId(), type: 'uturn', at: { p: net.proj.from(hit.at), on: hit.piece.key } });
    chosen = hit.piece; lanes = chosen.lanes; if (!chosen.name) whole = false; pick(); panel();
  };

  const stepper = (label: string, value: number, unit: string, step: number, lo: number, hi: number, set: (n: number) => void) => h('div', { class: 'step' }, h('span', {}, label), h('div', {},
    button('−', () => { set(Math.max(lo, value - step)); panel(); }, { 'aria-label': `Less: ${label}`, disabled: value <= lo }), h('output', {}, `${value}${unit}`), button('+', () => { set(Math.min(hi, value + step)); panel(); }, { 'aria-label': `More: ${label}`, disabled: value >= hi })));
  const allow = () => h('div', { class: 'row' }, ...VEHICLES.map((v) => button(LABEL[v], () => { mask ^= bit(v); panel(); }, { 'aria-pressed': !!(mask & bit(v)) })));
  const compass = (a: Pt, b: Pt) => ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'][(Math.round(bearing(a, b) / (Math.PI / 4)) + 8) % 8];

  function panel() {
    undo.toggleAttribute('disabled', !past.length && !draft.length); reset.toggleAttribute('disabled', !edits.length && !draft.length);
    if (result) return verdict(result.report);
    if (!tool) {
      sheet.replaceChildren(
        ...(stale && edits.length ? [h('p', { class: 'warn' }, 'The map has been updated since this link was made. Check that the idea still looks right.')] : []), ...[...new Set(net.warnings)].map((w) => h('p', { class: 'warn' }, w)),
        ...(cut ? [h('p', { class: 'warn', role: 'alert' }, `This cuts off part of the map. ${cut} junction${cut > 1 ? 's' : ''} can no longer be reached and left by car (red dots).`)] : []),
        h('div', { class: 'tools' }, ...TOOLS.map(([t, name, d]) => h('button', { type: 'button', onclick: () => { stop(); tool = t; mask = t === 'limit' ? 1 : ALL_VEHICLES; lanes = 2; speed = t === 'road' ? 40 : 50; panel(); } }, icon(d), name))),
        h('div', { class: 'row fill' }, ...([[0.7, 'Light traffic'], [1, 'Busy'], [1.3, 'Very busy']] as [number, string][]).map(([v, n]) => button(n, () => { busy = v; panel(); }, { 'aria-pressed': busy === v }))),
        h('div', { class: 'row fill' }, button('Test it', test, { class: 'main', disabled: !edits.length }), edits.length ? button('Share', share) : null), edits.length ? '' : h('p', { class: 'soft' }, 'Pick a tool and make a change to test it.'));
      return;
    }
    const cancel = button('Cancel', () => { stop(); panel(); }), name = TOOLS.find((t) => t[0] === tool)![1];
    if (tool === 'road' || tool === 'bridge' || tool === 'path') {
      const kind = tool, tip = draft.length < 1 ? 'Tap a road to start.' : draft.length < 2 ? 'Tap the next point. Finish on a road to join it.' : kind === 'road' ? 'Add more points or finish. It makes a junction with roads it crosses.' : 'Add more points or finish. It joins other roads only at its two ends.';
      const oneEnd = draft.length > 1 && (!draft[0].on || !draft[draft.length - 1].on);
      sheet.replaceChildren(h('h2', {}, name), h('p', { class: 'soft' }, tip), oneEnd ? h('p', { class: 'warn' }, 'An end is not on a road yet, so it will be a dead end.') : '',
        ...(kind === 'path' ? [] : [stepper('Lanes, both ways', lanes, '', 2, 2, 10, (n) => (lanes = n)), stepper('Speed', speed, ' km/h', 10, 20, 80, (n) => (speed = n)), h('details', {}, h('summary', {}, 'Who can use it'), allow())]),
        h('div', { class: 'row fill' }, cancel, button('Finish', () => commit({ id: nextId(), type: 'add', kind, pts: draft, lanes, speed, mask }), { class: 'main', disabled: draft.length < 2 || !mask })));
      return;
    }
    if (tool === 'uturn') return void sheet.replaceChildren(h('h2', {}, name), h('p', { class: 'soft' }, 'Tap the road where drivers may turn back.'), cancel);
    if (!chosen) return void sheet.replaceChildren(h('h2', {}, name), h('p', { class: 'soft' }, 'Tap the road to change.'), cancel);
    const t = tool, body: Child[] = [];
    if (t === 'oneway') {
      let a: Pt, b: Pt; if (whole && chosen.name) { const r = alongRoad(sameRoad()); a = r.start; b = r.end; } else { a = chosen.line[0]; b = chosen.line[chosen.line.length - 1]; }
      body.push(h('div', { class: 'row fill' }, ...([1, -1] as const).map((d) => button(`Towards ${d > 0 ? compass(a, b) : compass(b, a)}`, () => { dir = d; panel(); }, { 'aria-pressed': dir === d }))));
    }
    if (t === 'lanes') body.push(stepper(chosen.dir ? 'Lanes on this side' : 'Lanes, both ways', lanes, '', 1, 1, 12, (n) => (lanes = n)));
    if (t === 'limit') body.push(h('p', { class: 'soft' }, 'Allowed vehicles:'), allow());
    const apply = () => { const base = { id: nextId(), target: target() }; commit(t === 'oneway' ? { ...base, type: t, dir } : t === 'lanes' ? { ...base, type: t, lanes } : t === 'limit' ? { ...base, type: t, mask } : { ...base, type: 'close' }); };
    sheet.replaceChildren(h('h2', {}, `${name}: ${chosen.name ?? 'unnamed road'}`), chosen.name ? h('div', { class: 'row fill' }, button('This section', () => { whole = false; pick(); panel(); }, { 'aria-pressed': !whole }), button(`All of ${chosen.name}`, () => { whole = true; pick(); panel(); }, { 'aria-pressed': whole })) : '',
      ...body.filter((c): c is Node => !!c), h('div', { class: 'row fill' }, cancel, button('Apply', apply, { class: 'main', disabled: t === 'limit' && !mask })));
  }

  async function share() {
    const url = link();
    try { if (navigator.share) await navigator.share({ title: 'What If Roads', text: `My road idea for ${map.name}`, url }); else { await navigator.clipboard.writeText(url); toast('Link copied.'); } }
    catch (e) { if ((e as Error).name !== 'AbortError') sheet.append(h('p', {}, 'Copy this link:'), h('input', { value: url, readonly: true, style: 'width:100%;font-size:16px' })); }
  }
  function test() {
    const bar = h('progress', { max: 1, value: 0 }) as HTMLProgressElement, note = h('p', { class: 'soft', role: 'status' }, 'Setting up trips…'), end = () => { worker?.terminate(); worker = null; };
    sheet.replaceChildren(h('h2', {}, 'Testing your idea'), bar, note, button('Stop', () => { end(); panel(); })); undo.setAttribute('disabled', ''); reset.setAttribute('disabled', '');
    worker = new Worker(new URL('./sim/worker.ts', import.meta.url), { type: 'module' });
    const fail = (m: string) => { end(); panel(); sheet.prepend(h('p', { class: 'warn', role: 'alert' }, `The test did not finish: ${m}`)); };
    worker.onerror = (e) => fail(e.message || 'the page ran out of room');
    worker.onmessage = ({ data }) => { if (data.error) return fail(data.error); if (!data.result) { bar.value = data.share; note.textContent = data.text; return; } end(); result = data.result; play('after'); };
    worker.postMessage({ map: { ...map, buildings: map.buildings.map((b) => [b[0]]), water: [] }, edits, busy });
  }

  let side: 'before' | 'after' = 'after', playing = true;
  function play(which: 'before' | 'after') {
    side = which; view.scene = result![which]; view.sceneNet = which === 'before' ? baseNet : net; view.setNet(view.sceneNet); view.picked.clear();
    key.hidden = false; key.replaceChildren(...([['Moving', '#2f9e5b', 'solid', 3], ['Slow (dashed)', '#ef8e1b', 'dashed', 4], ['Jammed (thick)', '#d63b3b', 'solid', 7]] as const).map(([n, c, st, w]) => h('span', {}, h('i', { style: `width:24px;border-top:${w}px ${st} ${c}` }), n)));
    if (!view.time) view.time = 900; panel(); cancelAnimationFrame(frame); let was = performance.now();
    const go = (now: number) => { if (!result || !canvas.isConnected) return; if (playing) { view.time += Math.min(100, now - was) * 0.03; if (view.time > 5400) view.time = 300; const s = sheet.querySelector<HTMLInputElement>('input[type=range]'); if (s) s.value = String(view.time); view.redraw(); } was = now; frame = requestAnimationFrame(go); };
    frame = requestAnimationFrame(go);
  }
  function verdict(r: Report) {
    const pc = Math.abs(r.change).toFixed(0), mins = (n: number) => `${n.toFixed(1)} min`, few = (n: number) => (n * 100 < 1 ? 'under 1%' : `${Math.round(n * 100)}%`);
    const title = { better: `Might help: trips about ${pc}% shorter`, worse: `Might make it worse: trips about ${pc}% longer`, same: 'Little or no difference', unsure: 'Not clear either way', blocked: `Blocks ${few(r.blocked)} of trips` }[r.verdict];
    const range = `Across ${r.tests} test days, travel time changed by ${r.low.toFixed(1)}% to ${r.high.toFixed(1)}%.`;
    const slider = h('input', { type: 'range', min: 0, max: 5400, step: 10, value: view.time, 'aria-label': 'Time of the test', oninput: (e: Event) => { view.time = +(e.target as HTMLInputElement).value; view.redraw(); } });
    sheet.replaceChildren(h('div', { class: 'row fill' }, button('Before', () => play('before'), { 'aria-pressed': side === 'before' }), button('After', () => play('after'), { 'aria-pressed': side === 'after' }), button(playing ? 'Pause' : 'Play', () => { playing = !playing; panel(); })), slider,
      h('div', { class: r.verdict }, h('p', { class: 'big' }, title), h('p', { class: 'soft' }, range)), h('div', { class: 'pair' }, h('div', {}, 'Before', h('b', {}, mins(r.before))), h('div', {}, 'After', h('b', {}, mins(r.after)))),
      h('p', {}, `${few(r.faster)} of trips get clearly faster and ${few(r.slower)} get clearly slower.`), ...(!r.settled ? [h('p', { class: 'warn' }, `Travel times did not settle after ${r.rounds} rounds, so do not rely on this result. Drivers could still save ${(Math.max(r.gapBefore, r.gapAfter) * 100).toFixed(0)}% by switching routes.`)] : []),
      ...(r.unfinished > 0.02 ? [h('p', { class: 'warn' }, `${few(r.unfinished)} of trips were still stuck when the test ended, so the real delay is higher than shown.`)] : []), ...[...new Set(r.warnings)].map((w) => h('p', { class: 'warn' }, w)), ...(r.blocked && r.verdict !== 'blocked' ? [h('p', { class: 'warn' }, `${few(r.blocked)} of trips can no longer be made.`)] : []),
      ...r.walk.map((w) => h('p', {}, w.before === null ? `Walking across the new link takes ${mins(w.after)}. There was no mapped walking route before.` : `Walking between its two ends: ${mins(w.before)} before, ${mins(w.after)} after.`)), ...(r.switched ? [h('p', {}, `About ${r.switched} short trips switch to walking or cycling.`)] : []),
      h('div', { class: 'row fill' }, button('Edit idea', () => { cancelAnimationFrame(frame); changed(); }), button('Share', share, { class: 'main' })),
      h('details', {}, h('summary', {}, 'By vehicle'), h('table', {}, h('tr', {}, ...['Average trip', 'Before', 'After'].map((t) => h('th', {}, t))), ...r.byVehicle.map((v) => h('tr', {}, h('td', {}, LABEL[VEHICLES[v.v]]), h('td', {}, mins(v.before)), h('td', {}, mins(v.after)))))),
      ...(r.roads.length ? [h('details', {}, h('summary', {}, 'Roads that change most'), h('ul', {}, ...r.roads.map((q) => h('li', {}, `${q.name}: ${Math.abs(q.hours).toFixed(0)} vehicle-hours ${q.hours < 0 ? 'less' : 'more'} waiting`))))] : []),
      h('details', {}, h('summary', {}, 'How far to trust this'), h('ul', {}, ...['This is a simple estimate, not a traffic study. Use it to compare ideas, not to predict exact minutes.', 'The roads are from OpenStreetMap. The trips are estimated from road sizes and buildings, not from real traffic counts.', 'Where the map has no lane count or speed limit, a typical value for that kind of road is used.', 'Jeepneys and buses pick quick main roads here. Real ones follow fixed routes.', 'It ignores cost, land, flooding, parking, loading stops and new trips a road may attract.', `It tested ${r.trips.toLocaleString()} trips over ${r.tests} days, using the same trips before and after.`].map((t) => h('li', {}, t)))));
  }
  changed(); if (edits.length) { const pts = net.pieces.filter((p) => p.isNew).flatMap((p) => p.line); requestAnimationFrame(() => requestAnimationFrame(() => view.focus(pts))); }
}

function start() {
  const q = location.hash.slice(1), idea = q.startsWith('i=') ? decodeIdea(q.slice(2)) : null;
  if (idea) open(idea.area, idea.edits, idea.map); else if (q.startsWith('a=')) open(q.slice(2)); else home(q.startsWith('i=') ? 'That link is broken or incomplete, so the idea could not be opened.' : undefined);
}
addEventListener('hashchange', start); start();

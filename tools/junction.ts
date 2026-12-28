// A planner's test of one junction: C-5 (E. Rodriguez Jr. Avenue) at R. Lanuza Avenue. Each fix gets the same trips. npm run junction -- <fix, or nothing for the list> <day>
import { readFileSync } from 'fs'; import { addRoutes } from '../src/routes'; import { openMap, type Edit } from '../src/sim/types'; import { testDay } from '../src/sim/compare'; import { RUSH } from '../src/sim/assumptions'; import { buildNetwork } from '../src/sim/network';
const at = { p: [121.07338, 14.57762] as [number, number] };
const under = (id: number, a: [number, number], on: string, b: [number, number], to: string): Edit => ({ id, type: 'add', kind: 'tunnel', as: 'underpass', lanes: 2, speed: 50, oneway: true, pts: [{ p: a, on }, { p: b, on: to }] });
export const FIXES: Record<string, Edit[]> = {
  'no lights': [{ id: 1, type: 'light', at, on: false }],
  roundabout: [{ id: 1, type: 'roundabout', at, size: 30 }],
  'no left turn from C-5': [{ id: 1, type: 'close', target: '942437772000:0' }],
  'one more lane on C-5': ['13853158040:0', '13853158041:0', '13853157024:0', '13853157025:0'].map((target, i) => ({ id: i + 1, type: 'lanes', target, lanes: 5 })),
  'two underpasses for C-5': [under(1, [121.07314, 14.57689], '13853158040:0', [121.07405, 14.57838], '13853158018:2'), under(2, [121.07405, 14.57867], '13853157024:0', [121.07306, 14.57700], '13853157016:0')],
  'underpasses and no lights': [], 'bus lane on C-5': [{ id: 1, type: 'buslane', target: 'road:E. Rodriguez Jr. Avenue' }],
}; FIXES['underpasses and no lights'] = [...FIXES['two underpasses for C-5'], { id: 3, type: 'light', at, on: false }];
const [, , name, day] = process.argv; if (!FIXES[name]) { console.log(Object.keys(FIXES).join('\n')); process.exit(); }
const map = { ...addRoutes(openMap(JSON.parse(readFileSync('public/data/ortigas-c5.json', 'utf8'))), JSON.parse(readFileSync('public/data/routes.json', 'utf8'))), buildings: [], water: [] }, warn = buildNetwork(map, FIXES[name]).warnings, d = testDay(map, FIXES[name], { busy: RUSH.busy, out: RUSH.out, index: +day }, () => {}), road = (n: string) => Math.round(d.hours.find((h) => h[0] === n)?.[1] ?? 0);
console.log([name, day, (((d.sum.a - d.sum.b) / d.sum.b) * 100).toFixed(1), d.gapAfter.toFixed(3), `C-5 ${road('E. Rodriguez Jr. Avenue')} h`, `Lanuza ${road('R. Lanuza Avenue')} h`, `blocked ${d.sum.blocked}`, warn.join(' ')].join('\t'));

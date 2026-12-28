// One test day of a ready-made idea, without the browser. npm run day -- <idea id from src/examples.ts> <day 0, 1 or 2>
import { readFileSync } from 'fs';
import { addRoutes } from '../src/routes'; import { openMap } from '../src/sim/types';
import { testDay } from '../src/sim/compare';
import { RUSH } from '../src/sim/assumptions';
import * as ideas from '../src/examples';

const [, , id, index] = process.argv;
const list = Object.values(ideas).find(Array.isArray) as ideas.Example[];
const idea = list.find((e) => e.id === id);
if (!idea) { console.log('Choose one of:', list.map((e) => e.id).join(', ')); process.exit(1); }
const map = addRoutes(openMap(JSON.parse(readFileSync(`public/data/${idea.area}.json`, 'utf8'))), JSON.parse(readFileSync('public/data/routes.json', 'utf8')));
const t = Date.now();
const d = testDay({ ...map, buildings: [], water: [] }, idea.edits, { busy: RUSH.busy, out: RUSH.out, index: +index || 0 }, () => {});
console.log(`${idea.title}: ${(((d.sum.a - d.sum.b) / d.sum.b) * 100).toFixed(1)}% change in travel time, ${(d.sum.b / d.sum.w / 60).toFixed(1)} min before`);
console.log(`rounds ${d.rounds}, gap before ${d.gapBefore.toFixed(3)}, gap after ${d.gapAfter.toFixed(3)} (0.05 or less is settled), blocked ${d.sum.blocked}, unfinished ${d.sum.unfinished.toFixed(3)}, took ${((Date.now() - t) / 1000).toFixed(1)}s`);

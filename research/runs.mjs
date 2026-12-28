// Phase D: runs every ready-made idea on three days, and checks how well each map settles. Changes nothing in the simulator.
// node research/runs.mjs            Saves the full output in research/runs/. Finished runs are skipped, so it can be stopped and started again.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { constants, setPriority } from 'node:os';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const OUT = 'research/runs', AT_ONCE = 3;
mkdirSync(OUT, { recursive: true });
for (const t of ['day', 'gap']) execFileSync(process.execPath, ['node_modules/rolldown/bin/cli.mjs', `tools/${t}.ts`, '--platform', 'node', '-f', 'esm', '-o', `.cache/${t}.mjs`], { stdio: 'ignore' });

const ideas = [...readFileSync('src/examples.ts', 'utf8').matchAll(/\{ id: '([a-z0-9-]+)', title/g)].map((m) => m[1]);
// The site's own evening rush and number of trips.
const BUSY = readFileSync('src/sim/assumptions.ts', 'utf8').match(/id: 'evening'.*?busy: ([\d.]+)/)[1];
const areas = JSON.parse(readFileSync('scripts/areas.json', 'utf8')).map((a) => a.id);
const todo = [
  ...ideas.flatMap((id) => [0, 1, 2].map((day) => [`day-${id}-${day}`, '.cache/day.mjs', id, String(day)])),
  ...areas.map((id) => [`gap-${id}`, '.cache/gap.mjs', id, BUSY, id === 'metro-manila' ? '24000' : '7000']),
].filter(([name]) => !existsSync(`${OUT}/${name}.txt`));
console.log(`${todo.length} runs to do, busy ${BUSY}`);

const run = ([name, file, ...args]) => new Promise((done) => {
  const t = Date.now(), p = spawn(process.execPath, ['--max-old-space-size=6000', file, ...args]); let said = '';
  try { setPriority(p.pid, constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* it still runs, only at normal priority */ }
  p.stdout.on('data', (d) => { said += d; }); p.stderr.on('data', (d) => { said += d; });
  p.on('close', (code) => { const s = ((Date.now() - t) / 1000).toFixed(0); if (code === 0) writeFileSync(`${OUT}/${name}.txt`, said.replace(/\r\n/g, '\n')); else process.exitCode = 1; console.log(`${name}: ${code === 0 ? 'done' : `FAILED (${code}) ${said.slice(-300)}`} in ${s} s`); done(); });
});
await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let job; (job = todo.shift());) await run(job); }));
console.log(`finished, ${readdirSync(OUT).filter((f) => f.endsWith('.txt')).length} results saved`);

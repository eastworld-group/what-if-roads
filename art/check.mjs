// Checks every .glb of ours in public/models against the rules in docs/PC-TASKS.md and docs/PC-PHASES.md.
// The car_*.glb files are the cloud session's and are left out.
// node art/check.mjs            Set GLTF_VALIDATOR to a folder with gltf-validator installed for the official check too.
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const DIR = new URL('../public/models/', import.meta.url), CITY = ['tree_round', 'tree_palm', 'streetlight', 'traffic_light', 'crane'];
const validator = process.env.GLTF_VALIDATOR && createRequire(join(process.env.GLTF_VALIDATOR, 'x.js'))('gltf-validator');
let bad = 0;
for (const file of readdirSync(DIR).filter((f) => f.endsWith('.glb') && !f.startsWith('car_'))) {
  const bytes = readFileSync(new URL(file, DIR)), name = file.slice(0, -4), wrong = [], city = CITY.includes(name), far = name.endsWith('_far'), built = name.startsWith('b_'), roof = name.startsWith('r_'), street = name.startsWith('s_'), still = city || built || roof || street;
  const most = roof ? [200, 15] : street ? [600, 40] : built ? [1500, 80] : far ? [200, 12] : city ? [400, 100] : [2500, 120];
  const g = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()), prims = (g.meshes ?? []).flatMap((m) => m.primitives), p = prims[0];
  const at = g.accessors[p.attributes.POSITION], tris = g.accessors[p.indices].count / 3, r = (v) => +v.toFixed(2), size = at.max.map((v, i) => r(v - at.min[i]));
  if (g.meshes.length !== 1 || prims.length !== 1) wrong.push('more than one mesh');
  if (g.materials?.length !== 1) wrong.push('needs exactly one material');
  if (g.images?.length || g.textures?.length) wrong.push('has picture textures');
  if (!('COLOR_0' in p.attributes)) wrong.push('no vertex colours');
  if (g.nodes.some((n) => n.translation || n.rotation || n.scale || n.matrix)) wrong.push('has a leftover move, turn or scale');
  if (tris > most[0]) wrong.push('too many triangles');
  if (bytes.length > most[1] * 1024) wrong.push(`over ${most[1]} KB`);
  if (Math.abs(at.min[1]) > 0.005) wrong.push('does not stand at height 0');
  if (!city && !street && [0, 2].some((i) => Math.abs(at.min[i] + at.max[i]) > 0.01)) wrong.push('not centred');
  if (!still && size[0] < size[2]) wrong.push('not facing along X');
  if (validator) { const { issues } = await validator.validateBytes(new Uint8Array(bytes)); if (issues.numErrors || issues.numWarnings) wrong.push(...issues.messages.filter((m) => m.severity < 2).map((m) => m.message)); }
  bad += wrong.length;
  console.log(`${wrong.length ? 'WRONG' : 'ok   '} ${name.padEnd(20)} ${String(tris).padStart(5)} triangles ${(bytes.length / 1024).toFixed(1).padStart(6)} KB  ${size.join(' x ')} m (long x high x wide) ${wrong.join('; ')}`);
}
process.exit(bad ? 1 : 0);

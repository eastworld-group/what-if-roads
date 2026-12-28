import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import type { Pt } from '../sim/types';

const Z = 15, N = 2 ** Z, files = new Map<string, PMTiles>(), tiles = new Map<string, Promise<Pt[][]>>();
const tileX = (lon: number) => ((lon + 180) / 360) * N, tileY = (lat: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N;
async function tile(file: string, x: number, y: number): Promise<Pt[][]> {
  if (!files.has(file)) files.set(file, new PMTiles(`./map/${file}.pmtiles`));
  const got = await files.get(file)!.getZxy(Z, x, y), layer = got && new VectorTile(new PbfReader(new Uint8Array(got.data))).layers.buildings, out: Pt[][] = [];
  for (let i = 0; layer && i < layer.length; i++) {
    const ring = layer.feature(i).loadGeometry()[0]; if (!ring?.length) continue;
    // A building near the edge is stored in two map squares. Count it only where its middle lies.
    const mx = ring.reduce((s, p) => s + p.x, 0) / ring.length, my = ring.reduce((s, p) => s + p.y, 0) / ring.length; if (mx < 0 || my < 0 || mx >= layer.extent || my >= layer.extent) continue;
    out.push(ring.map((p): Pt => [((x + p.x / layer.extent) / N) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + p.y / layer.extent)) / N))) * 180) / Math.PI]));
  }
  return out;
}
/** Real building outlines around some places, one map square at a time, or null if the stretch is too long to check. */
export function tilesNear(file: string, pts: Pt[], margin = 0.004): { key: string; shapes: Promise<Pt[][]> }[] | null {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), w = Math.min(...xs) - margin, e = Math.max(...xs) + margin, s = Math.min(...ys) - margin, n = Math.max(...ys) + margin;
  const x0 = Math.floor(tileX(w)), x1 = Math.floor(tileX(e)), y0 = Math.floor(tileY(n)), y1 = Math.floor(tileY(s)); if ((x1 - x0 + 1) * (y1 - y0 + 1) > 90) return null;
  const jobs: { key: string; shapes: Promise<Pt[][]> }[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = `${file}/${x}/${y}`; if (!tiles.has(k)) { const t = tile(file, x, y); tiles.set(k, t); t.catch(() => tiles.delete(k)); } jobs.push({ key: k, shapes: tiles.get(k)! }); }
  return jobs;
}

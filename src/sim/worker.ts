import type { Edit, MapData } from './types';
import { testDay } from './compare';
export type Ask = { map: MapData; edits: Edit[]; busy: number; day: number };
let last = 0;
self.onmessage = (e: MessageEvent<Ask>) => {
  try {
    const { map, edits, busy, day } = e.data;
    self.postMessage({ day: testDay(map, edits, { busy, index: day }, (share, text) => { if (performance.now() - last > 100) { last = performance.now(); self.postMessage({ share, text }); } }) });
  } catch (err) { self.postMessage({ error: (err as Error).message }); }
};

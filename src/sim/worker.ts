import type { Edit, MapData } from './types';
import { compare } from './compare';
export type Ask = { map: MapData; edits: Edit[]; busy: number };
let last = 0;
self.onmessage = (e: MessageEvent<Ask>) => {
  try {
    const result = compare(e.data.map, e.data.edits, { busy: e.data.busy }, (share, text) => {
      if (performance.now() - last > 100) { last = performance.now(); self.postMessage({ share, text }); }
    });
    self.postMessage({ result });
  } catch (err) { self.postMessage({ error: (err as Error).message }); }
};

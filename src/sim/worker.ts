import { Today, testDay } from './compare';
import type { Edit, MapData } from './types';
type Ask = { map: MapData; busy: number; day: number } | { edits: Edit[] };
/** One test day. It gets the map first and works out today's traffic round by round, so an idea can arrive at any time. */
let map: MapData, busy = 0, day = 0, today: Today | null = null, idle = 0;
const send = (m: unknown) => self.postMessage(m), soon = () => { clearTimeout(idle); if (today && !today.ready) idle = self.setTimeout(work, 0); };
function work() { try { today!.step(); soon(); } catch (err) { send({ error: (err as Error).message }); } }
self.onmessage = ({ data }: MessageEvent<Ask>) => {
  try {
    if ('map' in data) { ({ map, busy, day } = data); today = new Today(map, { busy, index: day }); return soon(); }
    clearTimeout(idle); let last = 0; const result = testDay(map, data.edits, { busy, index: day }, (share, text) => { if (performance.now() - last > 100) { last = performance.now(); send({ share, text }); } }, today!);
    send({ day: result }); soon();
  } catch (err) { send({ error: (err as Error).message }); }
};

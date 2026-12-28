import { Today, nowScene, trial, type Day, type Live } from './compare';
import type { Edit, MapData } from './types';
export type Ask = { map: MapData; busy: number; out: number; day: number } | { edits: Edit[]; turn: number };
export type Tell = { today: Live } | { turn: number; live: Live } | { turn: number; day: Day } | { turn: number; share: number; text: string } | { error: string };
/** One test day that never stops: it first works out today's traffic, then follows every change as it is made. A newer change replaces the one before it. */
let map: MapData, busy = 0, out = 0.65, day = 0, today: Today | null = null, job: ReturnType<typeof trial> | null = null, turn = 0, told = false, idle = 0, last = 0, steps = 0;
const send = (m: Tell) => self.postMessage(m), soon = () => { clearTimeout(idle); if (job || (today && !today.ready)) idle = self.setTimeout(work, 0); };
function work() {
  try {
    if (job) { const r = job.next(); if (r.done) { job = null; send({ turn, day: r.value }); } else if (r.value) send({ turn, live: r.value }); } else today!.step();
    // Traffic is shown after its first round, then again as it improves, until it is ready.
    if (!told && !day && (today!.usual || (today!.latest && steps++ % 5 === 0))) { told = !!today!.usual; send({ today: nowScene(today!) }); } soon();
  } catch (err) { job = null; send({ error: (err as Error).message }); }
}
self.onmessage = ({ data }: MessageEvent<Ask>) => {
  try {
    if ('map' in data) { ({ map, busy, out, day } = data); job = null; told = false; steps = 0; today = new Today(map, { busy, out, index: day }); return soon(); }
    turn = data.turn; job = data.edits.length ? trial(map, data.edits, { busy, out, index: day }, (share, text) => { if (performance.now() - last > 120) { last = performance.now(); send({ turn, share, text }); } }, today!, !day) : null; soon();
  } catch (err) { send({ error: (err as Error).message }); }
};

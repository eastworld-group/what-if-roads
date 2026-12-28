/** Records a short video in the browser: the map, its vehicles and a caption. Nothing is uploaded. */
export interface Part { seconds: number; label: string; big?: string; small?: string; start: () => void }
const TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
export const canRecord = () => typeof MediaRecorder !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype && TYPES.some((t) => MediaRecorder.isTypeSupported(t));

export async function record(layers: () => HTMLCanvasElement[], onFrame: (go: () => void) => () => void, parts: Part[], title: string, progress: (share: number) => void, stopped: () => boolean): Promise<Blob | null> {
  await document.fonts.ready; const W = 1280, H = 720, out = document.createElement('canvas'); out.width = W; out.height = H; const g = out.getContext('2d')!, type = TYPES.find((t) => MediaRecorder.isTypeSupported(t))!;
  const rec = new MediaRecorder(out.captureStream(30), { mimeType: type, videoBitsPerSecond: 6_000_000 }), bits: Blob[] = []; rec.ondataavailable = (e) => { if (e.data.size) bits.push(e.data); };
  let now: Part = parts[0], began = 0; const font = (w: number, s: number) => { g.font = `${w} ${s}px Overpass, sans-serif`; };
  const fit = (t: string, w: number, size: number, max: number) => { font(w, size); while (size > 20 && g.measureText(t).width > max) font(w, --size); return size; };
  const draw = () => {
    for (const c of layers()) { const k = Math.max(W / c.width, H / c.height), w = c.width * k, h = c.height * k; if (c.width) g.drawImage(c, (W - w) / 2, (H - h) / 2, w, h); }
    const shade = g.createLinearGradient(0, H - 260, 0, H); shade.addColorStop(0, '#0d182200'); shade.addColorStop(1, '#0d1822e6'); g.fillStyle = shade; g.fillRect(0, H - 260, W, 260); g.textBaseline = 'alphabetic';
    if (now.big) {
      // The headline may need two lines.
      g.fillStyle = '#0d1822b8'; g.fillRect(0, 0, W, H); g.fillStyle = '#ffd11a'; const [first, rest] = now.big.includes(': ') ? now.big.split(/: (.*)/s) : [now.big, ''], s = Math.min(fit(first, 900, 84, W - 140), rest ? fit(rest, 900, 84, W - 140) : 84); font(900, s); let y = H / 2 - (rest ? s * 0.4 : 0); g.fillText(first, 70, y); if (rest) g.fillText(rest[0].toUpperCase() + rest.slice(1), 70, (y += s * 1.1));
      g.fillStyle = '#fff'; fit(now.small ?? '', 600, 32, W - 140); g.fillText(now.small ?? '', 70, y + 66);
    }
    else { font(900, 34); const w = g.measureText(now.label).width + 44; g.fillStyle = now.label === 'After' ? '#ffd11a' : '#fff'; g.beginPath(); g.roundRect(48, 48, w, 62, 16); g.fill(); g.fillStyle = '#16222e'; g.fillText(now.label, 70, 92); }
    g.fillStyle = '#fff'; fit(title, 800, 38, W - 420); g.fillText(title, 48, H - 62); g.globalAlpha = 0.85; font(600, 20); g.fillText('A simple estimate, not a traffic study. Map © OpenStreetMap contributors', 48, H - 28); g.textAlign = 'right'; font(900, 26); g.fillText('What If Roads', W - 48, H - 30); g.textAlign = 'left'; g.globalAlpha = 1;
  };
  const off = onFrame(draw), all = parts.reduce((s, p) => s + p.seconds, 0); let past = 0; const ended = new Promise<void>((done) => { rec.onstop = () => done(); });
  try {
    for (const p of parts) { now = p; p.start(); if (!began) { await new Promise((r) => setTimeout(r, 900)); began = 1; rec.start(500); } const t0 = performance.now(); while (performance.now() - t0 < p.seconds * 1000) { if (stopped()) return null; progress((past + (performance.now() - t0) / 1000) / all); await new Promise((r) => setTimeout(r, 100)); } past += p.seconds; }
  } finally { off(); if (rec.state !== 'inactive') rec.stop(); else rec.onstop?.(new Event('stop')); }
  await ended; return new Blob(bits, { type: type.split(';')[0] });
}

// Takes the pictures for sharing: public/share.jpg (1200x630) and public/ideas/<idea id>.jpg (480x270), in hidden browsers.
// npm run build, then: node art/share.cjs            Or name only some: node art/share.cjs share mckinley ust
const { mkdirSync, writeFileSync } = require('node:fs'), { join } = require('node:path');
const { serve, browser, ROOT } = require('./site.cjs'), { HIDE } = require('./pictures.cjs');

// Where the camera stands for each picture: centre (null keeps the site's own), zoom, bearing, pitch.
const VIEWS = {
  share: [[121.0246, 14.5552], 17.1, 48, 64],
  'makati-oneway': [[121.0225, 14.5562], 15.9, 40, 55],
  mckinley: [[121.0400, 14.5470], 15.5, -50, 55],
  'mckinley-bgc': [[121.0405, 14.5475], 15.5, 110, 55],
  lawton: [[121.0600, 14.5632], 15.8, 10, 55],
  c5north: [[121.0680, 14.6885], 15.2, 25, 58],
  ortigas: [[121.0830, 14.5880], 16.9, 20, 55],
  nuvali: [[121.0523, 14.2307], 16.5, 30, 50],
  circuit: [[121.0219, 14.5767], 17.0, 40, 55],
  ust: [[121.0911, 14.2553], 17.5, 25, 52],
  'balintawak-uturn': [null, 17.0, 20, 50],
  'balintawak-move': [[121.0100, 14.6574], 16.6, 20, 52],
  'balintawak-tunnel': [[121.0265, 14.6548], 14.3, 60, 50],
};
const only = process.argv.slice(2), wanted = (id) => !only.length || only.includes(id);

/** The ready-made ideas, read from the site's own file. */
async function ideas() {
  const { createServer } = await import('vite'), v = await createServer({ root: ROOT, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  try { return (await v.ssrLoadModule('/src/examples.ts')).EXAMPLES; } finally { await v.close(); }
}
/** The same link the site's Share button makes, see src/share.ts. */
const link = (e) => `i=${Buffer.from(JSON.stringify([1, e.area, null, e.edits])).toString('base64url')}`;

/** Halves the picture in the browser, then saves it at the best quality that fits. */
async function save(page, file, w, h, limit) {
  const png = (await page.screenshot({ type: 'png' })).toString('base64');
  const [kb, q, data] = await page.evaluate(async ([png, w, h, limit]) => {
    const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode();
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h);
    for (let q = 0.9; ; q -= 0.04) { const d = c.toDataURL('image/jpeg', q).split(',')[1], size = d.length * 0.75 / 1024; if (size <= limit || q < 0.35) return [Math.round(size), q.toFixed(2), d]; }
  }, [png, w, h, limit]);
  writeFileSync(file, Buffer.from(data, 'base64')); return `${kb} KB, quality ${q}${kb > limit ? ' TOO BIG' : ''}`;
}

async function shoot(b, id, file, w, h, limit) {
  const card = await b.card(); if (!/RTX/.test(card)) throw new Error(`not on the graphics card: ${card}`);
  await b.look('3D', 'High', id === 'share' ? 'Sunset' : 'Day'); const v = VIEWS[id];
  if (v) await b.fly(v[0] ?? await b.page.evaluate(() => window.wirMap.getCenter().toArray()), v[1], v[2], v[3]);
  await b.page.evaluate(() => { const m = window.wirMap; for (const l of m.getStyle().layers) if (l.type === 'symbol') m.setLayoutProperty(l.id, 'visibility', 'none'); });
  await b.page.addStyleTag({ content: `${HIDE}.steer,.hint,.meter,.head,.warn,.group,.bubble{display:none!important}` });
  await b.page.mouse.move(2, 2); await b.page.waitForTimeout(3500);
  const at = await b.page.evaluate(() => { const m = window.wirMap, c = m.getCenter(); return [[+c.lng.toFixed(4), +c.lat.toFixed(4)], +m.getZoom().toFixed(2), Math.round(m.getBearing()), Math.round(m.getPitch())]; });
  console.log(`${id}: ${await save(b.page, file, w, h, limit)}, camera ${JSON.stringify(at)}`); if (b.said.length) console.log(`${id} said:`, [...new Set(b.said)].slice(0, 3));
}

async function main() {
  const list = (await ideas()).filter((e) => wanted(e.id)); mkdirSync(join(ROOT, 'public/ideas'), { recursive: true }); const stop = await serve();
  const todo = [...(wanted('share') ? [null] : []), ...list];
  const worker = async () => {
    for (let e; (e = todo.shift()) !== undefined;) {
      const id = e?.id ?? 'share', b = await browser(e ? { width: 960, height: 540 } : { width: 2400, height: 1260 });
      try {
        if (e) { await b.page.goto(`http://localhost:${process.env.PORT ?? 4179}/#${link(e)}`); await b.page.waitForSelector('.gl canvas'); await b.page.waitForFunction(() => window.wirMap?.loaded?.(), null, { timeout: 60000 }).catch(() => {}); await b.page.waitForTimeout(2500); await shoot(b, id, join(ROOT, `public/ideas/${id}.jpg`), 480, 270, 40); }
        else { await b.area('makati'); await shoot(b, id, join(ROOT, 'public/share.jpg'), 1200, 630, 250); }
      } catch (x) { console.log(`${id} FAILED: ${x.message.split('\n')[0]}`); process.exitCode = 1; } finally { await b.close(); }
    }
  };
  try { await Promise.all([worker(), worker()]); } finally { stop(); }
  process.exit();
}
main();

// Measures frames per second in the installed Chrome while a Makati replay plays in 3D, at 1920x1080.
// npm run build, then npx vite preview --port 4179, then: node art/speed.cjs on     (or: off = Chrome's graphics acceleration setting off)
// PLAYWRIGHT is the folder where Playwright is installed. Uses a new, empty Chrome profile, never the owner's own.
const { createRequire } = require('node:module'), { mkdtempSync, mkdirSync, writeFileSync } = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path');
const { chromium } = createRequire(join(process.env.PLAYWRIGHT ?? __dirname, 'x.js'))('playwright');
const on = process.argv[2] !== 'off', words = process.argv[3] ?? 'Make all of Makati one-way', shots = join(__dirname, 'raw', 'speed'), name = on ? 'gpu' : 'nogpu';
mkdirSync(shots, { recursive: true });
(async () => {
  const profile = mkdtempSync(join(tmpdir(), 'wir-speed-')); writeFileSync(join(profile, 'Local State'), JSON.stringify({ hardware_acceleration_mode: { enabled: on } }));
  const c = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: false, viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, args: ['--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--window-position=0,0'] });
  const p = c.pages()[0] ?? await c.newPage(); p.setDefaultTimeout(60000); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message)); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/glyph/i.test(m.text()) && console.log('CONSOLE', m.type(), m.text().slice(0, 200)));
  // A download manager on this PC swallows .bin files, which hides all vehicles. Hand them over directly, so the speed is measured with vehicles.
  await p.route(/\.bin$/, (r) => r.fulfill({ path: join(__dirname, '..', 'public', 'models', new URL(r.request().url()).pathname.split('/').pop()), contentType: 'application/octet-stream' }));
  await p.goto('http://localhost:4179/'); await p.waitForSelector('.ask textarea'); await p.waitForTimeout(1500);
  console.log('GRAPHICS', await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return 'no WebGL'; const x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); }));
  await p.locator('.ask textarea').fill(words); const t = Date.now(); await p.keyboard.press('Enter'); await p.waitForSelector('.pair', { timeout: 240000 }); console.log('TEST TOOK', Math.round((Date.now() - t) / 1000), 's');
  const fps = (secs) => p.evaluate((ms) => new Promise((done) => { const gaps = []; let was = performance.now(); const t0 = was, go = (now) => { gaps.push(now - was); was = now; if (now - t0 < ms) return requestAnimationFrame(go); gaps.sort((a, b) => a - b); const sum = gaps.reduce((a, b) => a + b, 0), slow = gaps.slice(-Math.max(1, Math.round(gaps.length / 100))); done(`${(gaps.length / sum * 1000).toFixed(1)} fps, slowest 1% ${(1000 / (slow.reduce((a, b) => a + b, 0) / slow.length)).toFixed(1)} fps, ${gaps.length} frames`); }; requestAnimationFrame(go); }), secs * 1000);
  const press = async (label) => { await p.locator('.looks button', { hasText: new RegExp(`^${label}$`) }).first().click(); await p.waitForTimeout(3500); };
  const measure = async (what) => { const r = await fps(8); await p.screenshot({ path: join(shots, `${name}-${what}.png`) }); console.log('SPEED', name, what.padEnd(22), r); };
  // Choosing a level by hand also stops the site from lowering it by itself.
  const levels = on ? ['Low', 'Medium', 'High'] : ['Low'], box = await p.locator('.gl').boundingBox(), zoom = async (n) => { await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); for (let i = 0; i < n; i++) { await p.mouse.wheel(0, -300); await p.waitForTimeout(350); } await p.waitForTimeout(3000); };
  await p.locator('[aria-label="View options"]').click(); console.log('LEVEL PICKED BY THE SITE', await p.locator('.looks button[aria-pressed="true"]').allInnerTexts());
  await press('3D'); await zoom(6); for (const l of levels) { await press(l); await measure(`1-near-${l}`); }
  await zoom(4); for (const l of levels) { await press(l); await measure(`2-street-${l}`); }
  await press('Night'); await measure(`3-street-night-${levels.at(-1)}`);
  await c.close(); console.log('DONE');
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1); });

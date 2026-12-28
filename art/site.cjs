// Opens the built site in the installed Chrome without showing a window, for speed.cjs and pictures.cjs.
// Run `npm run build` first. PLAYWRIGHT is the folder where Playwright is installed.
const { createRequire } = require('node:module'), { mkdtempSync, writeFileSync, rmSync } = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path'), { spawn } = require('node:child_process');
const { chromium } = createRequire(join(process.env.PLAYWRIGHT ?? __dirname, 'x.js'))('playwright');
const ROOT = join(__dirname, '..'), PORT = +(process.env.PORT ?? 4179), HOME = `http://localhost:${PORT}/`;

/** Starts the site on this computer only. Call the answer to stop it. */
async function serve() {
  const s = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' }); process.on('exit', () => s.kill());
  for (let i = 0; i < 60; i++) { try { if ((await fetch(HOME)).ok) return () => s.kill(); } catch { /* not ready */ } await new Promise((r) => setTimeout(r, 200)); } s.kill(); throw new Error('the site did not start');
}

/** One hidden browser with an empty profile. `gpu: false` is Chrome's own setting "Use graphics acceleration" turned off. */
async function browser({ gpu = true, uncapped = false, width = 1920, height = 1080 } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'wir-')); writeFileSync(join(profile, 'Local State'), JSON.stringify({ hardware_acceleration_mode: { enabled: gpu } }));
  const args = [...(gpu ? ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] : []), ...(uncapped ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])];
  const c = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true, viewport: { width, height }, deviceScaleFactor: 1, args });
  // Keeps a handle on the map while MapLibre builds it, so the camera can be sent to exact places.
  await c.addInitScript(() => Object.defineProperty(Object.prototype, '_fadeDuration', { configurable: true, set(v) { Object.defineProperty(this, '_fadeDuration', { value: v, writable: true, configurable: true, enumerable: true }); if (this.jumpTo) window.wirMap = this; } }));
  const p = c.pages()[0] ?? await c.newPage(); p.setDefaultTimeout(30000); const said = [];
  p.on('pageerror', (e) => said.push(`page error: ${e.message}`)); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/glyph|GPU stall/i.test(m.text()) && said.push(`${m.type()}: ${m.text().slice(0, 220)}`));
  const card = () => p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), x = g?.getExtension('WEBGL_debug_renderer_info'); return g ? String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : 'no WebGL'; });
  const site = {
    page: p, said, card,
    async area(id) { await p.goto(`${HOME}#a=${id}`); await p.waitForSelector('.gl canvas'); await p.waitForFunction(() => window.wirMap?.loaded?.(), null, { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(1200); },
    /** Picks buttons on the view card by their label, such as '3D', 'Night' or 'High'. */
    async look(...labels) { const eye = p.locator('[aria-label="View options"]'); if (await eye.getAttribute('aria-expanded') !== 'true') await eye.click(); for (const l of labels) { await p.locator('.looks button', { hasText: new RegExp(`^${l}$`) }).first().click(); await p.waitForTimeout(700); } await eye.click(); },
    async fly(center, zoom, bearing = 0, pitch = 55) { await p.evaluate((o) => window.wirMap.jumpTo(o), { center, zoom, bearing, pitch }); await p.waitForFunction(() => window.wirMap.areTilesLoaded(), null, { timeout: 30000 }).catch(() => said.push('map tiles still loading')); await p.waitForTimeout(2500); },
    /** Types a request, waits for the test and leaves the replay playing. Answers how many seconds it took. */
    async test(words, limit = 300) { await p.locator('.ask textarea').first().fill(words); const t = Date.now(); await p.keyboard.press('Enter'); await p.waitForSelector('.pair', { timeout: limit * 1000 }); return Math.round((Date.now() - t) / 1000); },
    async close() { await c.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); },
  };
  return site;
}
module.exports = { serve, browser, ROOT };

// Types a request into the site and takes pictures before, during and after the test.
// Needs Playwright. Start the site first: npm run build, then npx vite preview --port 4179
// node tools/ask.cjs "Make all of Makati one-way" makati 90
const { chromium } = require('playwright'); const { mkdirSync } = require('fs'); const D = 'shots/'; mkdirSync(D, { recursive: true });
// Use software graphics only on a computer without a graphics card: set SOFT=1.
const args = process.env.SOFT ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [];
(async () => { const [, , words, name, secs] = process.argv; const b = await chromium.launch({ args }); const p = await (await b.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2 })).newPage(); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|glyph|Glyph/.test(m.text()) && console.log(m.type(), m.text().slice(0, 250)));
  await p.goto('http://localhost:4179/'); await p.waitForSelector('.ask textarea'); await p.waitForTimeout(1500); await p.screenshot({ path: D + `a-${name}-0.png` });
  await p.locator('.ask textarea').fill(words); const t = Date.now(); await p.keyboard.press('Enter'); await p.waitForSelector('progress', { timeout: 20000 }); await p.waitForTimeout(2500); await p.screenshot({ path: D + `a-${name}-1.png` }); console.log((await p.locator('.panel').innerText()).replace(/\n+/g, ' | ').slice(0, 400));
  try { await p.waitForSelector('.pair', { timeout: +secs * 1000 }); console.log('test took s', Math.round((Date.now() - t) / 1000)); await p.waitForTimeout(1500); console.log((await p.locator('.panel').innerText()).replace(/\n+/g, ' | ').slice(0, 900)); } catch { console.log('not finished', await p.locator('.panel').innerText()); }
  await p.screenshot({ path: D + `a-${name}-2.png` }); await b.close(); })().catch((e) => { console.log('FAIL', e.message); process.exit(1); });

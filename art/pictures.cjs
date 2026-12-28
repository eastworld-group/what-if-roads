// Takes the look-check pictures: six places on High, by day and by night, in hidden browsers.
// npm run build, then: node art/pictures.cjs            Saves docs/look/<place>-day.jpg and -night.jpg, 1920x1080, at most 300 KB.
const { mkdirSync, writeFileSync } = require('node:fs'), { join } = require('node:path');
const { serve, browser, ROOT } = require('./site.cjs');

const PLACES = [
  ['ayala', 'makati', [121.0245, 14.5560], 16.6, 40],
  ['bgc', 'bgc-c5', [121.0505, 14.5505], 16.4, 20],
  ['magallanes', 'near:121.0175,14.5415', [121.0175, 14.5415], 16.4, 30],
  ['guadalupe', 'near:121.0465,14.568', [121.0465, 14.5680], 16.6, -30],
  ['balintawak', 'balintawak-circle', [121.0015, 14.6572], 16.2, 20],
  ['ortigas', 'near:121.06,14.586', [121.0600, 14.5860], 16.3, 30],
].filter(([name]) => process.argv.length < 3 || process.argv.includes(name));
const HIDE = '.panel,.dock,.side,.looks,.site,.brand,.clock,.key,.toast,.greeting,.maplibregl-control-container{display:none!important}';

/** Saves a JPEG at the best quality that fits. */
async function save(page, file, limit) {
  for (let quality = 88; ; quality -= 6) { const shot = await page.screenshot({ type: 'jpeg', quality }); if (shot.length <= limit * 1024 || quality < 40) { writeFileSync(file, shot); return `${Math.round(shot.length / 1024)} KB, quality ${quality}`; } }
}

async function main() {
  mkdirSync(join(ROOT, 'docs/look'), { recursive: true }); const stop = await serve(), todo = [...PLACES];
  const worker = async () => {
    for (let job; (job = todo.shift());) {
      const [name, area, center, zoom, bearing] = job, b = await browser();
      try {
        await b.area(area); const card = await b.card(); if (!/RTX/.test(card)) throw new Error(`not on the graphics card: ${card}`);
        await b.look('3D', 'High');
        for (const time of ['Day', 'Night']) {
          await b.look(time); await b.fly(center, zoom, bearing, 58); await b.page.waitForTimeout(5000);
          const style = await b.page.addStyleTag({ content: HIDE }); console.log(`${name} ${time}: ${await save(b.page, join(ROOT, `docs/look/${name}-${time.toLowerCase()}.jpg`), 300)}`); await style.evaluate((e) => e.remove());
        }
        if (b.said.length) console.log(`${name} said:`, [...new Set(b.said)].slice(0, 5));
      } catch (e) { console.log(`${name} FAILED: ${e.message.split('\n')[0]}`); process.exitCode = 1; } finally { await b.close(); }
    }
  };
  try { await Promise.all([worker(), worker(), worker()]); } finally { stop(); }
}
if (require.main === module) main();
module.exports = { save, HIDE };

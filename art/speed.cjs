// Frame times in 3D while a replay plays, at 1920x1080, in a hidden Chrome on the real graphics card.
// node art/speed.cjs <area> [seconds] [words]      node art/speed.cjs makati 20
// NOGPU=1 turns Chrome's graphics acceleration off and measures Low only.
const { execFileSync } = require('node:child_process'), { serve, browser } = require('./site.cjs');
const area = process.argv[2] ?? 'makati', secs = +(process.argv[3] ?? 20), words = process.argv[4] ?? 'Make everything in Makati one-way', gpu = !process.env.NOGPU, AYALA = [121.0244, 14.5565];
const memory = () => { try { return +execFileSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits']).toString().trim(); } catch { return NaN; } };
/** Times the page's own frames. The map redraws on every one while the replay plays. */
const frames = (p, ms) => p.evaluate((ms) => new Promise((done) => { const gaps = [], t0 = performance.now(); let was = t0; const go = (now) => { gaps.push(now - was); was = now; if (now - t0 < ms) return requestAnimationFrame(go); gaps.shift(); gaps.sort((a, b) => a - b); const at = (q) => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))], sum = gaps.reduce((a, b) => a + b, 0); done({ fps: gaps.length / sum * 1000, mean: sum / gaps.length, p99: at(0.99), worst: gaps.at(-1), n: gaps.length }); }; requestAnimationFrame(go); }), ms);
(async () => {
  const before = memory(), stop = await serve(), s = await browser({ gpu, uncapped: true }), card = await s.card(); console.log('CARD', card); if (gpu && !/RTX 3070/.test(card)) throw new Error('not the RTX 3070, so the numbers would not count');
  try {
    await s.area(area); console.log('TEST', area, 'took', await s.test(words, 540), 's');
    const slow = await s.page.context().newCDPSession(s.page), clock = () => s.page.locator('.clock').innerText().catch(() => '');
    const run = async (level, hour, k) => { await s.look('3D', level, hour); await s.fly(AYALA, 16.6, 20); await slow.send('Emulation.setCPUThrottlingRate', { rate: k }); await s.page.waitForTimeout(1500); const c0 = await clock(), r = await frames(s.page, secs * 1000), used = memory(), c1 = await clock(); await slow.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      console.log(`SPEED ${area} | ${gpu ? 'RTX 3070' : 'no acceleration'} | ${level} | ${hour} | processor ${k === 1 ? 'normal' : `${k}x slower`} | ${r.fps.toFixed(1)} fps | average ${r.mean.toFixed(1)} ms | 99% under ${r.p99.toFixed(1)} ms | worst ${r.worst.toFixed(1)} ms | graphics memory +${used - before} MB | replay ${c0 === c1 ? 'STOPPED' : 'moving'}`); };
    if (gpu) { for (const l of ['Low', 'Medium', 'High']) for (const h of ['Day', 'Night']) await run(l, h, 1); for (const l of ['Low', 'Medium', 'High']) await run(l, 'Day', 4); } else await run('Low', 'Day', 1);
    await s.page.screenshot({ path: `${__dirname}/raw/speed-${area}${gpu ? '' : '-nogpu'}.png` });
  } finally { console.log('SAID', [...new Set(s.said)].slice(0, 8)); await s.close(); stop(); }
  console.log('DONE'); process.exit(0);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 700)); process.exit(1); });

// Runs a video through the UI, prints the report and saves the overlay at evenly spaced times.
// Usage: node scripts/inspect.mjs <video> <outDir> [url]   (no url = local dev server)
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const [video, out, url] = process.argv.slice(2);
let server, base = url;
if (!base) {
  server = await createServer({ server: { port: 5197 }, logLevel: 'silent' });
  await server.listen();
  base = 'http://localhost:5197';
}
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 1100 } });
  await page.goto(base);
  await page.setInputFiles('#file', video);
  await page.waitForSelector('#results:not([hidden]), #error:not([hidden])', { timeout: 300_000 });
  if (await page.isVisible('#error')) { console.log('REJECTED', await page.innerText('#error')); process.exitCode = 0; }
  else {
    console.log(await page.innerText('#warnings'), await page.innerText('#summary'), await page.innerText('#reps'));
    await page.evaluate(() => document.querySelectorAll('details').forEach(d => d.open = true));
    console.log(await page.innerText('#findings'));
    const sheet = await page.evaluate(async () => {
      const v = document.querySelector('#video'), o = document.querySelector('#overlay');
      v.pause();
      const w = 400, h = Math.round(w * v.videoHeight / v.videoWidth);
      const c = document.createElement('canvas'); c.width = w * 4; c.height = h * 2;
      const g = c.getContext('2d');
      for (let k = 0; k < 8; k++) {
        v.currentTime = (k + 0.5) * v.duration / 8;
        await new Promise(r => v.onseeked = r);
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        g.drawImage(v, (k % 4) * w, Math.floor(k / 4) * h, w, h);
        g.drawImage(o, (k % 4) * w, Math.floor(k / 4) * h, w, h);
      }
      return c.toDataURL('image/png');
    });
    (await import('node:fs')).writeFileSync(`${out}/overlay.png`, Buffer.from(sheet.split(',')[1], 'base64'));
  }
} finally {
  await browser.close();
  await server?.close();
}

// Uploads videos through the real UI in headless Edge and saves screenshots.
// Usage: node scripts/e2e.mjs <outDir> <url|-> <video...>   ('-' starts a local dev server)
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

let [out, base, ...videos] = process.argv.slice(2);
let server;
if (base === '-') {
  server = await createServer({ server: { port: 5198 }, logLevel: 'error' });
  await server.listen();
  base = 'http://localhost:5198';
}
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  for (const video of videos) {
    const page = await browser.newPage({ viewport: { width: 900, height: 1100 } });
    page.on('pageerror', e => console.log('page error:', e.message));
    await page.goto(base);
    const started = Date.now();
    await page.setInputFiles('#file', video);
    await page.waitForSelector('#results:not([hidden]), #error:not([hidden])', { timeout: 300_000 });
    const failed = await page.isVisible('#error');
    console.log(`\n== ${video}: ${failed ? 'REJECTED' : 'results'} after ${(Date.now() - started) / 1000}s`);
    if (!failed) {
      await page.waitForFunction(() => !document.querySelector('#coach').textContent.includes('is writing'), null, { timeout: 120_000 });
      console.log((await page.innerText('#results')).slice(0, 1800));
      await page.locator('.player').screenshot({ path: `${out}/${video.replace('.mp4', '')}_player.png` });
    } else console.log(await page.innerText('#error'));
    await page.screenshot({ path: `${out}/${video.replace('.mp4', '')}_page.png`, fullPage: true });
    await page.close();
  }
} finally {
  await browser.close();
  await server?.close();
}

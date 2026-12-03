// Exercises the manual "click the plate" fallback on the live site. Usage: node scripts/click-check.mjs <url> <video> <outDir>
import { chromium } from 'playwright-core';
const [base, video, out] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 900, height: 1100 } });
page.on('pageerror', e => console.log('page error:', e.message));
await page.goto(base);
await page.setInputFiles('#file', video);
await page.waitForSelector('#results:not([hidden])', { timeout: 300_000 });
await page.click('#pickbar');
await page.waitForTimeout(1500);
const box = await page.locator('#overlay').boundingBox();
const size = await page.$eval('#overlay', c => [c.width, c.height]);
// plate centre on the first frame of sample.mp4, in video pixels
await page.mouse.click(box.x + 496 / size[0] * box.width, box.y + 577 / size[1] * box.height);
await page.waitForSelector('#progress:not([hidden])');
await page.waitForSelector('#results:not([hidden]), #error:not([hidden])', { timeout: 300_000 });
await page.waitForTimeout(1500);
console.log('after click:', await page.isVisible('#results') ? await page.innerText('#summary') : await page.innerText('#error'));
console.log('warnings:', (await page.innerText('#warnings')) || 'none');
await page.locator('.player').screenshot({ path: `${out}/after_click.png` });
await browser.close();

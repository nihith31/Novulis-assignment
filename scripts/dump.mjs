// Saves raw tracking data as JSON for debugging. Usage: node scripts/dump.mjs <video> <out.json>
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { copyFileSync, rmSync, writeFileSync } from 'node:fs';

const [video, out] = process.argv.slice(2);
copyFileSync(video, 'public/_dump.mp4');
const server = await createServer({ server: { port: 5196 }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:5196/');
  const data = await page.evaluate(async () => {
    const { createPose, loadVideo } = await import('/src/pose.ts');
    const { extractMotion } = await import('/src/pipeline.ts');
    const v = await loadVideo('/_dump.mp4');
    const frames = await extractMotion(v, await createPose(), () => {});
    return { width: v.videoWidth, height: v.videoHeight, frames };
  });
  writeFileSync(out, JSON.stringify(data));
} finally {
  await browser.close();
  await server.close();
  rmSync('public/_dump.mp4', { force: true });
}

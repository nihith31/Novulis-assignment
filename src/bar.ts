// Tracks the plate nearest the camera by its circular outline. The plate centre lies on the bar axis.
// A circle is scored by the brightness step along its rim, so no training data is needed.
import type { Point } from './types';

export const WORK_WIDTH = 405; // downscaled width used for the search
const ANGLES = Array.from({ length: 72 }, (_, i) => (i / 72) * Math.PI * 2);
const MIN_EDGE_SHARE = 0.5;    // below this share of rim points with an edge, report "not tracked"

export interface Gray { data: Float32Array; width: number; height: number }
export interface Circle { x: number; y: number; r: number; confidence: number }

export function toGray(rgba: Uint8ClampedArray, width: number, height: number): Gray {
  const data = new Float32Array(width * height);
  for (let i = 0; i < data.length; i++) data[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  return { data, width, height };
}

function scoreCircle(g: Gray, cx: number, cy: number, r: number): { score: number; share: number } {
  let sum = 0, hits = 0;
  for (const a of ANGLES) {
    const c = Math.cos(a), s = Math.sin(a);
    const ox = Math.round(cx + (r + 2) * c), oy = Math.round(cy + (r + 2) * s);
    const ix = Math.round(cx + (r - 2) * c), iy = Math.round(cy + (r - 2) * s);
    if (ox < 0 || oy < 0 || ox >= g.width || oy >= g.height || ix < 0 || iy < 0 || ix >= g.width || iy >= g.height) continue;
    const step = g.data[oy * g.width + ox] - g.data[iy * g.width + ix]; // positive: dark disc, lighter surround
    sum += Math.max(-60, Math.min(60, step));
    if (step > 20) hits++;
  }
  return { score: sum / ANGLES.length, share: hits / ANGLES.length };
}

function search(g: Gray, x0: number, x1: number, y0: number, y1: number, r0: number, r1: number, step: number) {
  let best = { x: 0, y: 0, r: 0, score: -Infinity, share: 0 };
  for (let r = r0; r <= r1; r += step)
    for (let y = y0; y <= y1; y += step)
      for (let x = x0; x <= x1; x += step) {
        const s = scoreCircle(g, x, y, r);
        // slight preference for larger circles, so the plate rim beats the hub
        if (s.score + r * 0.05 > best.score) best = { x, y, r, score: s.score + r * 0.05, share: s.share };
      }
  return best;
}

/** First detection around the shoulder. `size` is the shoulder-to-hip length in working pixels. */
export function findPlate(g: Gray, shoulder: Point, size: number, click?: Point): Circle | null {
  const centre = click ?? shoulder;
  const dx = click ? 10 : 0.5 * size;
  const up = click ? 10 : 0.7 * size, down = click ? 10 : 0.3 * size;
  const coarse = search(g, centre.x - dx, centre.x + dx, centre.y - up, centre.y + down,
    Math.round(0.28 * size), Math.round(0.75 * size), 2);
  const fine = search(g, coarse.x - 2, coarse.x + 2, coarse.y - 2, coarse.y + 2, coarse.r - 2, coarse.r + 2, 1);
  return fine.share >= MIN_EDGE_SHARE ? { x: fine.x, y: fine.y, r: fine.r, confidence: fine.share } : null;
}

/** Follows the plate from its last position. Radius may drift only slightly from the first detection. */
export function followPlate(g: Gray, last: Circle, baseR: number): Circle | null {
  const reach = 16;
  const r0 = Math.max(Math.round(baseR * 0.93), last.r - 2), r1 = Math.min(Math.round(baseR * 1.07), last.r + 2);
  const best = search(g, last.x - reach, last.x + reach, last.y - reach, last.y + reach, r0, r1, 1);
  return best.share >= MIN_EDGE_SHARE ? { x: best.x, y: best.y, r: best.r, confidence: best.share } : null;
}

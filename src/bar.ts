// Tracks the plate nearest the camera by its circular outline. The plate centre lies on the bar axis.
// A rim point counts when the pixel just inside has the plate's colour and the pixel just outside differs from it,
// so it works for black or coloured plates without training data.
import type { Point } from './types';

export const WORK_WIDTH = 405; // downscaled width used for the search
const ANGLES = Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2);
const COS = ANGLES.map(Math.cos), SIN = ANGLES.map(Math.sin);
const SAME = 45;               // max colour distance (sum over RGB) from the plate colour just inside the rim
const EDGE = 55;               // min colour distance across the rim
const MIN_EDGE_SHARE = 0.5;    // below this share of rim points, report "not tracked"

export interface Picture { data: Uint8ClampedArray; width: number; height: number } // RGBA
export type Colour = number[]; // RGB
export interface Circle { x: number; y: number; r: number; confidence: number; colour: Colour }
const SAME_PLATE = 90;         // a followed or re-found circle must stay this close to the first plate colour

const inner = new Int32Array(ANGLES.length), outer = new Int32Array(ANGLES.length);
const channel = [new Uint8Array(ANGLES.length), new Uint8Array(ANGLES.length), new Uint8Array(ANGLES.length)];

export function scoreCircle(g: Picture, cx: number, cy: number, r: number, expect?: Colour, found?: Colour): number {
  const { data, width, height } = g;
  let n = 0;
  for (let k = 0; k < ANGLES.length; k++) {
    const ox = Math.round(cx + (r + 2) * COS[k]), oy = Math.round(cy + (r + 2) * SIN[k]);
    const ix = Math.round(cx + (r - 2) * COS[k]), iy = Math.round(cy + (r - 2) * SIN[k]);
    if (ox < 0 || oy < 0 || ox >= width || oy >= height || ix < 0 || iy < 0 || ix >= width || iy >= height) continue;
    inner[n] = (iy * width + ix) * 4;
    outer[n] = (oy * width + ox) * 4;
    for (let c = 0; c < 3; c++) channel[c][n] = data[inner[n] + c];
    n++;
  }
  if (n < ANGLES.length * 0.7) return 0;
  const plate = channel.map(v => v.slice(0, n).sort()[n >> 1]); // median colour just inside the rim
  if (expect && Math.abs(plate[0] - expect[0]) + Math.abs(plate[1] - expect[1]) + Math.abs(plate[2] - expect[2]) > SAME_PLATE) return 0;
  if (found) { found[0] = plate[0]; found[1] = plate[1]; found[2] = plate[2]; }
  let hits = 0;
  for (let k = 0; k < n; k++) {
    const i = inner[k], o = outer[k];
    const off = Math.abs(data[i] - plate[0]) + Math.abs(data[i + 1] - plate[1]) + Math.abs(data[i + 2] - plate[2]);
    if (off > SAME) continue;
    const step = Math.abs(data[o] - data[i]) + Math.abs(data[o + 1] - data[i + 1]) + Math.abs(data[o + 2] - data[i + 2]);
    if (step > EDGE) hits++;
  }
  return hits / ANGLES.length;
}

function search(g: Picture, x0: number, x1: number, y0: number, y1: number, r0: number, r1: number, step: number,
                prefer: (x: number, y: number, r: number) => number, expect?: Colour) {
  let best = { x: 0, y: 0, r: 0, rank: -Infinity, share: 0 };
  for (let r = r0; r <= r1; r += step)
    for (let y = y0; y <= y1; y += step)
      for (let x = x0; x <= x1; x += step) {
        const share = scoreCircle(g, x, y, r, expect);
        const rank = share + prefer(x, y, r);
        if (rank > best.rank) best = { x, y, r, rank, share };
      }
  return best;
}

/** First detection around the shoulder. `size` is the shoulder-to-hip length in working pixels. */
function toCircle(g: Picture, best: { x: number; y: number; r: number; share: number }, expect?: Colour): Circle | null {
  if (best.share < MIN_EDGE_SHARE) return null;
  const colour: Colour = [0, 0, 0];
  scoreCircle(g, best.x, best.y, best.r, expect, colour);
  return { x: best.x, y: best.y, r: best.r, confidence: best.share, colour: expect ?? colour };
}

export function findPlate(g: Picture, shoulder: Point, size: number, click?: Point, expect?: Colour): Circle | null {
  const centre = click ?? shoulder;
  const dx = click ? 10 : 1.1 * size;  // an angled camera puts the near plate well to one side of the shoulder
  const up = click ? 10 : 0.7 * size, down = click ? 10 : 0.3 * size;
  const bigger = (_x: number, _y: number, r: number) => r * 0.006; // so the outer rim beats inner rings and the hub
  const coarse = search(g, Math.round(centre.x - dx), centre.x + dx, Math.round(centre.y - up), centre.y + down,
    Math.round(0.28 * size), Math.round(0.75 * size), 2, bigger, expect);
  const fine = search(g, coarse.x - 2, coarse.x + 2, coarse.y - 2, coarse.y + 2, coarse.r - 2, coarse.r + 2, 1, bigger, expect);
  return toCircle(g, fine, expect);
}

/** Follows the plate from its last position. Radius may drift only slightly from the first detection. */
export function followPlate(g: Picture, last: Circle, baseR: number): Circle | null {
  const reach = 16;
  const r0 = Math.max(Math.round(baseR * 0.93), last.r - 2), r1 = Math.min(Math.round(baseR * 1.07), last.r + 2);
  const best = search(g, last.x - reach, last.x + reach, last.y - reach, last.y + reach, r0, r1, 1,
    (x, y) => -0.002 * Math.hypot(x - last.x, y - last.y), last.colour); // among near ties, stay where we were
  return toCircle(g, best, last.colour);
}

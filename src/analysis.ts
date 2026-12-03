// Turns tracked frames into repetitions and measurements. Pure functions, no browser APIs.
import type { Frame, Landmark, Point } from './types';

export const IDX = {
  left:  { shoulder: 11, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 },
  right: { shoulder: 12, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 },
} as const;
export type Side = keyof typeof IDX;
export type Joint = keyof typeof IDX.left;

/** Below this MediaPipe visibility a point is treated as estimated rather than seen. */
export const SEEN = 0.5;
/** Below this it is not used for a verdict at all. */
export const USABLE = 0.3;

const median = (v: number[]) => {
  if (!v.length) return NaN;
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

export function nearSide(frames: Frame[]): Side {
  const score = (side: Side) => mean(frames.flatMap(f => f.landmarks
    ? [IDX[side].hip, IDX[side].knee, IDX[side].ankle].map(i => f.landmarks![i].visibility) : [0]));
  return score('left') >= score('right') ? 'left' : 'right';
}

export function joint(f: Frame, side: Side, name: Joint): Landmark | null {
  return f.landmarks ? f.landmarks[IDX[side][name]] : null;
}

/**
 * Throws away a whole bar track that is not credible, rather than judging from it. A bar resting on the back has a
 * clear rim and moves with the shoulders. Limits were set from two clips (one good track, one wrong one).
 */
export const MIN_TRACK_CONFIDENCE = 0.52; // below: discard the track
export const SOLID_BAR = 0.7;             // below: show the path as estimated and give no bar verdicts
export const MAX_BAR_SHOULDER_DRIFT = 0.45; // in torso lengths
export function rejectBadBarTrack(frames: Frame[]): Frame[] {
  const both = frames.filter(f => f.bar && f.landmarks);
  if (!both.length) return frames;
  const mid = (L: Landmark[], a: number, b: number) => ({ x: (L[a].x + L[b].x) / 2, y: (L[a].y + L[b].y) / 2 });
  const torso = median(both.map(f => {
    const s = mid(f.landmarks!, 11, 12), h = mid(f.landmarks!, 23, 24);
    return Math.hypot(s.x - h.x, s.y - h.y);
  }));
  const spread = (v: number[]) => {
    const s = [...v].sort((a, b) => a - b);
    return s[Math.floor(0.95 * (s.length - 1))] - s[Math.floor(0.05 * (s.length - 1))];
  };
  const drift = Math.max(
    spread(both.map(f => (f.bar!.x - mid(f.landmarks!, 11, 12).x) / torso)),
    spread(both.map(f => (f.bar!.y - mid(f.landmarks!, 11, 12).y) / torso)));
  const good = median(both.map(f => f.bar!.confidence)) >= MIN_TRACK_CONFIDENCE && drift <= MAX_BAR_SHOULDER_DRIFT;
  return good ? frames : frames.map(f => ({ ...f, bar: null }));
}

export function estimatedBar(frames: Frame[]): boolean {
  const c = frames.flatMap(f => f.bar ? [f.bar.confidence] : []);
  return c.length > 0 && median(c) < SOLID_BAR;
}

/** Visibility given to points behind the plate: below SEEN (so "estimated"), above USABLE (so still drawn). */
const HIDDEN = 0.45;

/** The pose model reports high confidence even for joints behind the plate, so override it. */
export function markOccluded(frames: Frame[]): Frame[] {
  return frames.map(f => !f.bar || !f.landmarks ? f : { ...f, landmarks: f.landmarks.map(p =>
    Math.hypot(p.x - f.bar!.x, p.y - f.bar!.y) < f.bar!.r ? { ...p, visibility: Math.min(p.visibility, HIDDEN) } : p) });
}

export interface Quality { ok: boolean; problems: string[]; warnings: string[] }

/** Rejects recordings that cannot be assessed, with a reason the user can act on. */
export function sideViewSpread(frames: Frame[]): number {
  return median(frames.filter(f => f.landmarks).map(f => {
    const L = f.landmarks!;
    const torso = Math.hypot((L[11].x + L[12].x - L[23].x - L[24].x) / 2, (L[11].y + L[12].y - L[23].y - L[24].y) / 2);
    return (Math.abs(L[11].x - L[12].x) + Math.abs(L[23].x - L[24].x)) / 2 / torso;
  }));
}
export const FRONT_VIEW = 0.35;
export const SQUARE_VIEW = 0.2; // above this the camera is angled and distorts angles and distances
export const NOT_SIDE_VIEW = 'This does not look like a side view. Place the camera level with your hips, directly to one side.';

export function checkQuality(frames: Frame[], width: number, height: number): Quality {
  const problems: string[] = [], warnings: string[] = [];
  const seen = frames.filter(f => f.landmarks);
  if (seen.length < frames.length * 0.7) {
    return { ok: false, warnings, problems: ['A person was not detected in most of the video. Film the whole body with good light.'] };
  }
  // Side view: left and right shoulders and hips nearly overlap. Front view: they are far apart.
  const spread = sideViewSpread(seen);
  if (spread > FRONT_VIEW) problems.push(NOT_SIDE_VIEW);
  else if (spread > SQUARE_VIEW) warnings.push('The camera is not square to your side. Checks that depend on angles or distances are marked "cannot assess".');

  const side = nearSide(frames);
  const feet = seen.filter(f => (['heel', 'toe', 'ankle'] as const).every(n => {
    const p = joint(f, side, n)!;
    return p.visibility >= USABLE && p.x > 0 && p.y > 0 && p.x < width && p.y < height * 0.995;
  }));
  if (feet.length < seen.length * 0.8) problems.push('Your feet are cut off or hidden. Keep the whole shoe in frame.');
  if (frames.filter(f => f.bar).length < frames.length * 0.6) {
    warnings.push('The bar could not be tracked reliably, so no bar path is shown and bar checks are "cannot assess". Use "Click the plate" to try again.');
  }
  return { ok: !problems.length, problems, warnings };
}

export interface Rep { number: number; start: number; bottom: number; end: number } // frame indexes

/** A rep is a drop of the hip by more than 25% of thigh length followed by a return. */
export function findReps(frames: Frame[], side: Side): Rep[] {
  const raw = frames.map(f => joint(f, side, 'hip')?.y ?? NaN);
  const hip = raw.map((_, i) => median(raw.slice(Math.max(0, i - 3), i + 4).filter(v => !Number.isNaN(v))));
  const thigh = median(frames.flatMap(f => {
    const h = joint(f, side, 'hip'), k = joint(f, side, 'knee');
    return h && k ? [Math.hypot(h.x - k.x, h.y - k.y)] : [];
  }));
  const sorted = hip.filter(v => !Number.isNaN(v)).sort((a, b) => a - b);
  if (!sorted.length || !thigh) return [];
  const standing = sorted[Math.floor(sorted.length * 0.1)]; // image y grows downwards
  const drop = hip.map(y => (y - standing) / thigh);

  const reps: Rep[] = [];
  for (let i = 0; i < drop.length; i++) {
    if (!(drop[i] > 0.25)) continue;
    let start = i;
    while (start > 0 && drop[start] > 0.05) start--;
    let end = i, bottom = i;
    while (end < drop.length - 1 && !(drop[end] < 0.12)) { if (hip[end] > hip[bottom]) bottom = end; end++; }
    const returned = drop[end] < 0.12;
    while (end < drop.length - 1 && drop[end] > 0.05 && drop[end + 1] < drop[end]) end++;
    if (returned) reps.push({ number: reps.length + 1, start, bottom, end }); // unfinished reps are dropped
    i = end;
  }
  return reps;
}

export interface Measurement {
  value: number | null;
  frame: number;          // evidence frame index
  confidence: number;     // 0-1, lowest visibility of the points used
  estimated: boolean;     // true if any point used was not clearly seen
  note?: string;          // why value is null
}

const deg = (rad: number) => rad * 180 / Math.PI;

export function measureRep(frames: Frame[], side: Side, rep: Rep): Record<string, Measurement> {
  const range = Array.from({ length: rep.end - rep.start + 1 }, (_, i) => rep.start + i);
  const near = range.filter(i => Math.abs(i - rep.bottom) <= 2);
  // +1 when the lifter faces right (toes to the right of heels), -1 when facing left
  const facing = Math.sign(median(range.flatMap(i => {
    const t = joint(frames[i], side, 'toe'), h = joint(frames[i], side, 'heel');
    return t && h ? [t.x - h.x] : [];
  }))) || 1;
  const footLength = median(range.flatMap(i => {
    const t = joint(frames[i], side, 'toe'), h = joint(frames[i], side, 'heel');
    return t && h ? [Math.hypot(t.x - h.x, t.y - h.y)] : [];
  }));

  /** Evaluate `fn` on frames where every named joint is usable. */
  const over = (indexes: number[], names: Joint[], fn: (p: Record<Joint, Point>, i: number) => number) =>
    indexes.flatMap(i => {
      const pts = names.map(n => joint(frames[i], side, n));
      if (pts.some(p => !p || p.visibility < USABLE)) return [];
      const rec = Object.fromEntries(names.map((n, k) => [n, pts[k]!])) as unknown as Record<Joint, Point>;
      return [{ i, v: fn(rec, i), c: Math.min(...pts.map(p => p!.visibility)) }];
    });

  type Sample = { i: number; v: number; c: number };
  const result = (samples: Sample[], needed: number, pick: (s: Sample[]) => { v: number; i: number }, what: string,
                  fromBar = false): Measurement => {
    if (samples.length < needed || !samples.length) {
      return { value: null, frame: rep.bottom, confidence: 0, estimated: true, note: `${what} was not visible clearly enough.` };
    }
    const { v, i } = pick(samples);
    const confidence = median(samples.map(s => s.c));
    return { value: Math.round(v * 100) / 100, frame: i, confidence: Math.round(confidence * 100) / 100, estimated: confidence < (fromBar ? SOLID_BAR : SEEN) };
  };
  const atBottom = (s: Sample[]) => ({ v: median(s.map(x => x.v)), i: rep.bottom });
  const largest = (s: Sample[]) => s.reduce((a, b) => (b.v > a.v ? b : a));
  // a running median, so a tracking glitch of a few frames cannot become the "largest" value
  const smooth = (s: Sample[]) => s.map((x, k) => ({ ...x, v: median(s.slice(Math.max(0, k - 4), k + 5).map(y => y.v)) }));
  const peak = (s: Sample[]) => largest(smooth(s));
  const mostOf = (n: number) => Math.ceil(n * 0.7);

  const backAngle = (p: Record<Joint, Point>) =>
    deg(Math.atan2(p.hip.y - p.shoulder.y, (p.shoulder.x - p.hip.x) * facing));

  // Bar measurements need the plate on most of the rep
  const bar = range.flatMap(i => frames[i].bar ? [{ i, x: frames[i].bar!.x, c: frames[i].bar!.confidence }] : []);
  const midfoot = median(over(range, ['heel', 'toe'], p => (p.heel.x + p.toe.x) / 2).map(s => s.v));
  const offsets = Number.isNaN(midfoot) ? [] : bar.map(b => ({ i: b.i, v: Math.abs(b.x - midfoot) / footLength, c: b.c }));

  // First third of the hip's climb out of the bottom
  const hipY = (i: number) => joint(frames[i], side, 'hip')?.y ?? NaN;
  const third = hipY(rep.bottom) - (hipY(rep.bottom) - hipY(rep.end)) / 3;
  const climb: number[] = [];
  for (let i = rep.bottom; i <= rep.end; i++) { climb.push(i); if (hipY(i) <= third) break; }
  const backNow = over(near, ['shoulder', 'hip'], backAngle);
  const startBack = median(backNow.map(s => s.v));
  const early = over(climb, ['shoulder', 'hip'], p => backAngle(p) - startBack);

  // A real heel lift raises the heel in the picture AND relative to the toe. Taking the smaller of the two ignores
  // both drift of the whole foot and jitter of the toe point alone.
  const heelAboveToe = (p: Record<Joint, Point>) => p.toe.y - p.heel.y;
  const first = over(range.slice(0, 5), ['heel', 'toe'], p => p.heel.y).map(s => s.v);
  const heelStart = median(first);
  const relStart = median(over(range.slice(0, 5), ['heel', 'toe'], heelAboveToe).map(s => s.v));

  return {
    femur_angle_deg: result(over(near, ['hip', 'knee'], p =>
      deg(Math.atan2(p.hip.y - p.knee.y, Math.abs(p.hip.x - p.knee.x)))), 3, atBottom, 'The hip or knee'),
    back_angle_deg: result(backNow, 3, atBottom, 'The shoulder or hip'),
    knee_past_toe: result(over(near, ['knee', 'toe'], p => (p.knee.x - p.toe.x) * facing / footLength), 3, atBottom, 'The knee or toe'),
    bar_midfoot_max_offset: result(offsets, mostOf(range.length), peak, 'The bar or feet', true),
    bar_horizontal_range: result(bar.map(b => ({ i: b.i, v: b.x, c: b.c })), mostOf(range.length), s => {
      const hi = largest(s), lo = s.reduce((a, b) => (b.v < a.v ? b : a));
      return { v: (hi.v - lo.v) / footLength, i: hi.i };
    }, 'The bar', true),
    early_back_angle_change_deg: result(early, mostOf(climb.length), peak, 'The shoulder or hip on the way up'),
    heel_rise: result(Number.isNaN(heelStart) ? [] : over(range, ['heel', 'toe'], p => Math.min(heelStart - p.heel.y, heelAboveToe(p) - relStart) / footLength),
      mostOf(range.length), peak, 'The heel'),
  };
}

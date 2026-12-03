import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkQuality, findReps, markOccluded, measureRep, nearSide, rejectBadBarTrack } from '../src/analysis';
import { judge, loadSkill } from '../src/rules';
import type { Frame, Landmark } from '../src/types';

const skill = loadSkill(readFileSync('skill/criteria.yaml', 'utf8'));

/** Synthetic left-facing lifter. depth 0 = standing, 1 = hip 20px below the knee. */
function frame(i: number, depth: number, over: { width?: number; shoulderVis?: number } = {}): Frame {
  const L: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  const put = (l: number, r: number, x: number, y: number, v = 0.95) => {
    L[l] = { x, y, visibility: v };
    L[r] = { x: x + (over.width ?? 5), y, visibility: v * 0.4 };
  };
  const hipY = 500 + depth * 220, hipX = 500 + depth * 120;
  put(23, 24, hipX, hipY);
  put(25, 26, 500 - depth * 100, 700);
  put(11, 12, hipX - depth * 200, hipY - 200 - (1 - depth) * 80, over.shoulderVis ?? 0.95);
  put(27, 28, 500, 900); put(29, 30, 530, 920); put(31, 32, 430, 920);
  return { t: i / 30, landmarks: L, bar: { x: 480, y: hipY - 250, r: 60, confidence: 0.9 } };
}
const squat = (peak: number, over = {}) => [
  ...Array(20).fill(0), ...Array.from({ length: 60 }, (_, i) => peak * Math.sin(Math.PI * i / 59)), ...Array(20).fill(0),
].map((d, i) => frame(i, d, over));

function run(frames: Frame[]) {
  const side = nearSide(frames), reps = findReps(frames, side);
  return { reps, findings: reps.flatMap(r => judge(skill, r, measureRep(frames, side, r), frames.map(f => f.t))) };
}
const verdict = (f: ReturnType<typeof run>['findings'], id: string) => f.find(x => x.criterion === id)!.result;

describe('repetitions', () => {
  it('counts each rep and finds its bottom', () => {
    const { reps } = run([...squat(1), ...squat(1)]);
    expect(reps).toHaveLength(2);
    expect(reps[0].bottom).toBeGreaterThan(45);
    expect(reps[0].bottom).toBeLessThan(55);
  });
  it('ignores a standing person', () => expect(run(squat(0.05)).reps).toHaveLength(0));
});

describe('verdicts', () => {
  it('passes a deep squat on depth', () => expect(verdict(run(squat(1)).findings, 'depth')).toBe('meets'));
  it('fails a half squat on depth', () => expect(verdict(run(squat(0.5)).findings, 'depth')).toBe('does_not_meet'));
  it('refuses to judge a hidden shoulder', () =>
    expect(verdict(run(squat(1, { shoulderVis: 0.1 })).findings, 'back_angle')).toBe('cannot_assess'));
  it('follows a changed rule without code changes', () => {
    const strict = structuredClone(skill);
    strict.criteria.find(c => c.id === 'depth')!.limits = { meets: { min: 60 }, fails: { min: 45 } };
    const frames = squat(1), side = nearSide(frames), rep = findReps(frames, side)[0];
    expect(verdict(judge(strict, rep, measureRep(frames, side, rep), frames.map(f => f.t)), 'depth')).toBe('does_not_meet');
  });
});

describe('occlusion', () => {
  it('does not judge from a shoulder hidden behind the plate, whatever the pose model claims', () => {
    const covered = squat(1).map(f => ({ ...f, bar: { x: f.landmarks![11].x, y: f.landmarks![11].y, r: 60, confidence: 0.9 } }));
    expect(verdict(run(markOccluded(covered)).findings, 'back_angle')).toBe('cannot_assess');
    expect(verdict(run(markOccluded(covered)).findings, 'depth')).toBe('meets');
  });
});

describe('unreliable evidence', () => {
  it('drops a bar track that does not move with the shoulders', () => {
    const stuck = squat(1).map(f => ({ ...f, bar: { x: 480, y: 200, r: 60, confidence: 0.9 } }));
    expect(rejectBadBarTrack(stuck).every(f => f.bar === null)).toBe(true);
  });
  it('drops a bar track with a weak rim', () => {
    const weak = squat(1).map(f => ({ ...f, bar: { ...f.bar!, confidence: 0.45 } }));
    expect(rejectBadBarTrack(weak).every(f => f.bar === null)).toBe(true);
  });
  it('keeps a weak but plausible bar track for display only', () => {
    const weak = rejectBadBarTrack(squat(1).map(f => ({ ...f, bar: { ...f.bar!, confidence: 0.6 } })));
    expect(weak.every(f => f.bar)).toBe(true);
    expect(verdict(run(weak).findings, 'vertical_bar_path')).toBe('cannot_assess');
  });
  it('does not fail heels because of a two-frame glitch', () => {
    const frames = squat(1);
    for (const i of [60, 61]) frames[i].landmarks![29] = { ...frames[i].landmarks![29], y: 850 };
    expect(verdict(run(frames).findings, 'feet_flat')).toBe('meets');
  });
  it('still detects a sustained heel lift, and ignores the whole foot drifting', () => {
    const move = (points: number[]) => squat(1).map((f, i) => {
      if (i > 35 && i < 70) for (const k of points) f.landmarks![k] = { ...f.landmarks![k], y: f.landmarks![k].y - 40 };
      return f;
    });
    expect(verdict(run(move([29])).findings, 'feet_flat')).toBe('does_not_meet');
    expect(verdict(run(move([29, 31])).findings, 'feet_flat')).toBe('meets');
  });
  it('gives no angle verdict from a camera that is not square', () => {
    const frames = squat(1), side = nearSide(frames), rep = findReps(frames, side)[0];
    const f = judge(skill, rep, measureRep(frames, side, rep), frames.map(x => x.t), true);
    expect(verdict(f, 'back_angle')).toBe('cannot_assess');
    expect(verdict(f, 'depth')).toBe('meets');
  });
});

describe('quality gate', () => {
  it('accepts a side view', () => expect(checkQuality(squat(1), 1000, 1000).ok).toBe(true));
  it('rejects a front view', () => expect(checkQuality(squat(1, { width: 150 }), 1000, 1000).problems[0]).toMatch(/side view/));
  it('rejects an empty video', () =>
    expect(checkQuality([{ t: 0, landmarks: null }], 1000, 1000).ok).toBe(false));
});

describe('skill file', () => {
  it('cites a reference page between 1 and 35 for every criterion', () =>
    expect(skill.criteria.every(c => c.page >= 1 && c.page <= 35)).toBe(true));
});

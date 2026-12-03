import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { markOccluded, rejectBadBarTrack } from './analysis';
import { findPlate, followPlate, toGray, WORK_WIDTH, type Circle } from './bar';
import { trackVideo } from './pose';
import type { Frame, Point } from './types';

/** Runs pose and plate tracking in one pass. `barClick` (video pixels) overrides auto-detection. */
export async function extractMotion(
  video: HTMLVideoElement,
  pose: PoseLandmarker,
  onProgress: (done: number, total: number, frame: Frame) => void,
  barClick?: Point,
): Promise<Frame[]> {
  const scale = WORK_WIDTH / video.videoWidth;
  const small = document.createElement('canvas');
  small.width = WORK_WIDTH;
  small.height = Math.round(video.videoHeight * scale);
  const ctx = small.getContext('2d', { willReadFrequently: true })!;
  let last: Circle | null = null;
  let baseR = 0;
  let misses = 0;
  const bars: (Circle | null)[] = [];

  const frames = await trackVideo(video, pose, (frame, image, i, total) => {
    ctx.drawImage(image, 0, 0, small.width, small.height);
    const gray = toGray(ctx.getImageData(0, 0, small.width, small.height).data, small.width, small.height);
    let found: Circle | null = last ? followPlate(gray, last, baseR) : null;
    const L = frame.landmarks;
    // (re)detect when there is nothing to follow, or the plate has been lost for half a second
    if (!found && L && (!last || misses > 15)) {
      const shoulder = { x: ((L[11].x + L[12].x) / 2) * scale, y: ((L[11].y + L[12].y) / 2) * scale };
      const hip = { x: ((L[23].x + L[24].x) / 2) * scale, y: ((L[23].y + L[24].y) / 2) * scale };
      const size = Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y);
      const click = barClick && !last ? { x: barClick.x * scale, y: barClick.y * scale } : undefined;
      found = findPlate(gray, shoulder, size, click);
      if (found) baseR = found.r;
    }
    if (found) { last = found; misses = 0; } else misses++;
    bars.push(found && { x: found.x / scale, y: found.y / scale, r: found.r / scale, confidence: found.confidence });
    onProgress(i + 1, total, frame);
  });
  return markOccluded(rejectBadBarTrack(frames.map((f, i) => ({ ...f, bar: bars[i] }))));
}

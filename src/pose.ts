import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Frame } from './types';

export const SAMPLE_FPS = 30;

export async function createPose(): Promise<PoseLandmarker> {
  const files = await FilesetResolver.forVisionTasks('/mediapipe');
  const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: `/models/pose_landmarker_heavy.task`, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
  });
  try { return await make('GPU'); } catch { return await make('CPU'); }
}

export async function loadVideo(url: string): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.src = url;
  await new Promise<void>((ok, fail) => {
    video.onloadeddata = () => ok();
    video.onerror = () => fail(new Error('This browser cannot play the video. Use MP4 (H.264) or WebM.'));
  });
  return video;
}

function seek(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(new Error('The video stopped responding while reading frames.')), 10_000);
    video.onseeked = () => { clearTimeout(timer); ok(); };
    video.currentTime = t;
  });
}

export interface Region { x: number; y: number; w: number; h: number } // video pixels
type Raw = { x: number; y: number; visibility?: number }[];

/** A squatting lifter keeps shoulders above hips above ankles. Anything else is a misdetection. */
export function isUpright(L: { y: number }[]): boolean {
  const shoulder = L[11].y + L[12].y, hip = L[23].y + L[24].y, ankle = L[27].y + L[28].y;
  return shoulder < hip && hip < ankle;
}

function cut(video: HTMLVideoElement, region: Region, canvas: HTMLCanvasElement) {
  canvas.width = region.w;
  canvas.height = region.h;
  canvas.getContext('2d')!.drawImage(video, region.x, region.y, region.w, region.h, 0, 0, region.w, region.h);
}

/**
 * Clutter such as a rack can make the model see the lifter upside down on the full frame.
 * Sample a few frames, and crop around the person only if that finds them more reliably. Assumes a fixed camera.
 */
export async function findRegion(video: HTMLVideoElement, pose: PoseLandmarker): Promise<Region> {
  const W = video.videoWidth, H = video.videoHeight;
  const full: Region = { x: 0, y: 0, w: W, h: H };
  const centre: Region = { x: Math.round(W * 0.1), y: Math.round(H * 0.15), w: Math.round(W * 0.8), h: Math.round(H * 0.8) };
  const times = Array.from({ length: 8 }, (_, i) => (i + 0.5) * video.duration / 8);
  const canvas = document.createElement('canvas');
  await pose.setOptions({ runningMode: 'IMAGE' });

  const attempt = async (region: Region) => {
    const found: Raw[] = [];
    for (const t of times) {
      await seek(video, t);
      cut(video, region, canvas);
      const L = pose.detect(canvas).landmarks[0];
      if (L && isUpright(L)) {
        found.push(L.map(p => ({ x: region.x + p.x * region.w, y: region.y + p.y * region.h })));
      }
    }
    return found;
  };
  /** Box around every upright detection, with room for the bar and plates. */
  const around = (found: Raw[]): Region => {
    const xs = found.flatMap(L => L.map(p => p.x)), ys = found.flatMap(L => L.map(p => p.y));
    const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
    const x = Math.max(0, Math.round(Math.min(...xs) - 0.6 * Math.max(bw, bh / 2)));
    const y = Math.max(0, Math.round(Math.min(...ys) - 0.2 * bh));
    return { x, y, w: Math.min(W - x, Math.round(bw + 1.2 * Math.max(bw, bh / 2))), h: Math.min(H - y, Math.round(bh * 1.35)) };
  };

  let best = full;
  let bestFound = await attempt(full);
  if (bestFound.length < times.length) {
    for (const candidate of [centre, null]) {
      const region = candidate ?? (bestFound.length ? around(bestFound) : null);
      if (!region) continue;
      const found = await attempt(region);
      if (found.length > bestFound.length) { best = region; bestFound = found; }
    }
  }
  await pose.setOptions({ runningMode: 'VIDEO' });
  return best;
}

/** Steps through the video at a fixed rate. `onFrame` receives the drawn frame for other trackers. */
export async function trackVideo(
  video: HTMLVideoElement,
  pose: PoseLandmarker,
  onFrame: (frame: Frame, image: HTMLCanvasElement, index: number, total: number) => void,
): Promise<Frame[]> {
  const region = await findRegion(video, pose);
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const crop = document.createElement('canvas');
  const total = Math.floor(video.duration * SAMPLE_FPS);
  const frames: Frame[] = [];
  for (let i = 0; i < total; i++) {
    const t = (i + 0.5) / SAMPLE_FPS; // mid-frame, so seeking never lands on a boundary
    await seek(video, t);
    ctx.drawImage(video, 0, 0);
    cut(video, region, crop);
    const found = pose.detectForVideo(crop, Math.round(t * 1000)).landmarks[0];
    const frame: Frame = {
      t,
      landmarks: found && isUpright(found)
        ? found.map(p => ({ x: region.x + p.x * region.w, y: region.y + p.y * region.h, visibility: p.visibility ?? 0 }))
        : null,
    };
    frames.push(frame);
    onFrame(frame, canvas, i, total);
  }
  return frames;
}

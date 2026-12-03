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

/** Steps through the video at a fixed rate. `onFrame` receives the drawn frame for other trackers. */
export async function trackVideo(
  video: HTMLVideoElement,
  pose: PoseLandmarker,
  onFrame: (frame: Frame, image: HTMLCanvasElement, index: number, total: number) => void,
): Promise<Frame[]> {
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const total = Math.floor(video.duration * SAMPLE_FPS);
  const frames: Frame[] = [];
  for (let i = 0; i < total; i++) {
    const t = (i + 0.5) / SAMPLE_FPS; // mid-frame, so seeking never lands on a boundary
    await seek(video, t);
    ctx.drawImage(video, 0, 0);
    const found = pose.detectForVideo(canvas, Math.round(t * 1000)).landmarks[0];
    const frame: Frame = {
      t,
      landmarks: found
        ? found.map(p => ({ x: p.x * canvas.width, y: p.y * canvas.height, visibility: p.visibility ?? 0 }))
        : null,
    };
    frames.push(frame);
    onFrame(frame, canvas, i, total);
  }
  return frames;
}

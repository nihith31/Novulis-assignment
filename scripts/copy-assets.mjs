// Serve the MediaPipe runtime and pose model from our own origin. Neither is committed to the repository.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';

cpSync('node_modules/@mediapipe/tasks-vision/wasm', 'public/mediapipe', { recursive: true });

const model = 'public/models/pose_landmarker_heavy.task';
if (!existsSync(model)) {
  const res = await fetch('https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task');
  if (!res.ok) throw new Error(`Pose model download failed: ${res.status}`);
  mkdirSync('public/models', { recursive: true });
  writeFileSync(model, Buffer.from(await res.arrayBuffer()));
}

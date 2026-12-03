export interface Point { x: number; y: number }
export interface Landmark extends Point { visibility: number }
export interface Frame {
  t: number;                    // seconds
  landmarks: Landmark[] | null; // 33 MediaPipe points in pixels; null = no person found
  bar?: { x: number; y: number; r: number; confidence: number } | null; // plate centre; null = not tracked
}

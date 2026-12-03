import { estimatedBar, IDX, SEEN, USABLE, type Rep, type Side } from './analysis';
import { SAMPLE_FPS } from './pose';
import type { Frame } from './types';

/** Draws the tracked points for the video's current time. */
export function drawOverlay(canvas: HTMLCanvasElement, frames: Frame[], side: Side, reps: Rep[], time: number) {
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, canvas.width, canvas.height);
  const i = Math.max(0, Math.min(frames.length - 1, Math.floor(time * SAMPLE_FPS)));
  const f = frames[i];
  if (!f) return;
  const u = canvas.width / 400; // drawing unit that scales with the video
  const rep = reps.find(r => i >= r.start && i <= r.end);

  // bar path: the current rep, or everything so far between reps
  g.strokeStyle = '#ffea00'; g.lineWidth = 1.5 * u;
  g.setLineDash(estimatedBar(frames) ? [5 * u, 4 * u] : []); // a weak track is drawn dashed
  g.beginPath();
  let pen = false;
  for (let k = rep ? rep.start : 0; k <= i; k++) {
    const b = frames[k].bar;
    if (!b) { pen = false; continue; } // gaps stay visible: no invented path
    pen ? g.lineTo(b.x, b.y) : g.moveTo(b.x, b.y);
    pen = true;
  }
  g.stroke();
  if (f.bar) {
    g.beginPath(); g.arc(f.bar.x, f.bar.y, f.bar.r, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#ffea00'; g.beginPath(); g.arc(f.bar.x, f.bar.y, 3 * u, 0, Math.PI * 2); g.fill();
  }
  g.setLineDash([]);

  const L = f.landmarks;
  if (L) {
    const names = ['shoulder', 'hip', 'knee', 'ankle', 'heel', 'toe'] as const;
    const p = names.map(n => L[IDX[side][n]]);
    const bones: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [3, 5]];
    g.lineWidth = 2 * u;
    for (const [a, b] of bones) {
      if (p[a].visibility < USABLE || p[b].visibility < USABLE) continue;
      const weak = p[a].visibility < SEEN || p[b].visibility < SEEN;
      g.setLineDash(weak ? [5 * u, 4 * u] : []);
      g.strokeStyle = weak ? '#ff9100' : '#00e676';
      g.beginPath(); g.moveTo(p[a].x, p[a].y); g.lineTo(p[b].x, p[b].y); g.stroke();
    }
    p.forEach(pt => {
      if (pt.visibility < USABLE) return; // too uncertain to draw at all
      const weak = pt.visibility < SEEN;
      g.setLineDash(weak ? [3 * u, 2 * u] : []);
      g.beginPath(); g.arc(pt.x, pt.y, 4 * u, 0, Math.PI * 2);
      if (weak) { g.strokeStyle = '#ff9100'; g.stroke(); } else { g.fillStyle = '#00e676'; g.fill(); }
    });
    const heel = p[4], toe = p[5];
    if (heel.visibility >= USABLE && toe.visibility >= USABLE) {
      g.setLineDash([6 * u, 6 * u]); g.strokeStyle = '#40c4ff'; g.lineWidth = 1.5 * u;
      const x = (heel.x + toe.x) / 2;
      g.beginPath(); g.moveTo(x, toe.y); g.lineTo(x, canvas.height * 0.15); g.stroke();
    }
    g.setLineDash([]);
  }

  if (rep) {
    const label = `Rep ${rep.number}${Math.abs(i - rep.bottom) <= 4 ? '  BOTTOM' : ''}`;
    g.font = `bold ${16 * u}px system-ui`;
    g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(8 * u, 8 * u, g.measureText(label).width + 16 * u, 26 * u);
    g.fillStyle = '#fff'; g.fillText(label, 16 * u, 27 * u);
  }
}

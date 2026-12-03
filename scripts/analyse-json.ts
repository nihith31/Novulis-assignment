// Usage: npx vite-node scripts/analyse-json.test-run.ts <tracking.json>
import { readFileSync } from 'node:fs';
import { checkQuality, findReps, measureRep, nearSide, sideViewSpread, SQUARE_VIEW } from '../src/analysis';
import { judge, loadSkill } from '../src/rules';
const d = JSON.parse(readFileSync(process.argv.at(-1)!, 'utf8'));
const skill = loadSkill(readFileSync('skill/criteria.yaml', 'utf8'));
console.log('quality', checkQuality(d.frames, d.width, d.height));
const side = nearSide(d.frames), reps = findReps(d.frames, side);
console.log('side', side, 'reps', reps.map(r => ({ ...r, tBottom: d.frames[r.bottom].t.toFixed(2) })));
for (const r of reps) for (const f of judge(skill, r, measureRep(d.frames, side, r), d.frames.map((x: any) => x.t), sideViewSpread(d.frames) > SQUARE_VIEW))
  console.log(r.number, f.criterion.padEnd(18), f.result.padEnd(14), f.value, 't=' + f.time, 'conf', f.confidence);

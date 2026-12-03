// Usage: node --env-file=.env node_modules/vite-node/./dist/cli.mjs scripts/agent-check.ts <tracking.json>
import { readFileSync } from 'node:fs';
import { coach } from '../api/feedback';
import { findReps, measureRep, nearSide } from '../src/analysis';
import { judge, loadSkill } from '../src/rules';
const d = JSON.parse(readFileSync(process.argv.at(-1)!, 'utf8'));
const skill = loadSkill(readFileSync('skill/criteria.yaml', 'utf8'));
const side = nearSide(d.frames);
const rows = findReps(d.frames, side).flatMap(r => judge(skill, r, measureRep(d.frames, side, r), d.frames.map((f: any) => f.t)))
  .map(({ rep, criterion, result, value, time, estimated }) => ({ rep, criterion, result, value, time, estimated }));
const t = Date.now();
console.log(JSON.stringify(await coach(rows), null, 1), (Date.now() - t) / 1000, 's');

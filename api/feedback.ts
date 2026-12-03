// Server function: a small tool-using agent that explains verdicts already decided by the rule engine.
// It reads the skill files itself, so the browser cannot inject standards. The API key stays here.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

const NIM_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const RESULTS = ['meets', 'does_not_meet', 'cannot_assess'];
const MAX_TURNS = 6;

interface Row { rep: number; criterion: string; result: string; value: number | null; time: number; estimated?: boolean; angled?: boolean }
export interface Coaching { summary: string; priorities: { criterion: string; action: string }[] }

const tool = (name: string, description: string, properties: object, required: string[]) =>
  ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
const TOOLS = [
  tool('get_results', 'All findings for all repetitions', {}, []),
  tool('get_criterion', 'The reference standard for one criterion id', { id: { type: 'string' } }, ['id']),
  tool('submit_feedback', 'Submit the final explanation', {
    summary: { type: 'string' },
    priorities: { type: 'array', maxItems: 3, items: { type: 'object',
      properties: { criterion: { type: 'string' }, action: { type: 'string' } }, required: ['criterion', 'action'] } },
  }, ['summary', 'priorities']),
];

/** Rejects replies that name unknown criteria or quote numbers found nowhere in the evidence. */
export function validate(out: any, rows: Row[], evidence: string): string | null {
  if (typeof out?.summary !== 'string' || !out.summary.trim() || !Array.isArray(out.priorities)) {
    return 'summary (string) and priorities (array) are required';
  }
  const ids = new Set(rows.map(r => r.criterion));
  for (const p of out.priorities) {
    if (!ids.has(p?.criterion) || typeof p.action !== 'string') return `unknown criterion "${p?.criterion}"`;
  }
  const filming = [out.summary, ...out.priorities.map((p: any) => p.action)].join(' ')
    .match(/\b(re-?film|film|filming|re-?record|record|recording|camera)\b/i);
  if (filming) return `do not give filming or camera advice ("${filming[0]}"); point to the highlighted frame instead`;
  const reps = new Set(rows.map(r => r.rep)).size;
  const allowed = new Set([...(evidence.match(/\d+(\.\d+)?/g) ?? []), '1', '2', '3', String(reps), String(rows.length)]);
  const text = [out.summary, ...out.priorities.map((p: any) => p.action)].join(' ');
  const invented = (text.match(/\d+(\.\d+)?/g) ?? []).filter(n => !allowed.has(n));
  return invented.length ? `these numbers are not in the evidence: ${invented.join(', ')}` : null;
}

export async function coach(rows: Row[], env = process.env, root = process.cwd()) {
  const skillText = readFileSync(join(root, 'skill', 'SKILL.md'), 'utf8');
  const criteria: any[] = parse(readFileSync(join(root, 'skill', 'criteria.yaml'), 'utf8')).criteria;
  const messages: any[] = [
    { role: 'system', content: skillText },
    { role: 'user', content: 'Explain the results of my squat set. Use the tools.' },
  ];
  let evidence = '';
  const usage = { prompt_tokens: 0, completion_tokens: 0 };

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const res = await fetch(NIM_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.NVIDIA_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: env.NVIDIA_MODEL, messages, tools: TOOLS, temperature: 0, max_tokens: 2000 }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) throw new Error(`Model service returned ${res.status}`);
    const body: any = await res.json();
    usage.prompt_tokens += body.usage?.prompt_tokens ?? 0;
    usage.completion_tokens += body.usage?.completion_tokens ?? 0;
    const message = body.choices[0].message;
    messages.push({ role: 'assistant', content: message.content ?? '', tool_calls: message.tool_calls });

    if (!message.tool_calls?.length) {
      messages.push({ role: 'user', content: 'Reply by calling submit_feedback.' });
      continue;
    }
    for (const call of message.tool_calls) {
      let args: any = {};
      try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* reported below */ }
      let reply: unknown;
      if (call.function.name === 'get_results') reply = rows.map(r => r.result !== 'cannot_assess' ? r : { ...r,
        why: r.value === null ? 'The points needed were not tracked clearly enough.'
          : r.angled ? 'The camera was not square to the lifter, which distorts this measurement.'
          : r.estimated ? 'A body point this depends on was hidden (for example behind the plate), so the number is only an estimate.'
          : 'It was measured, but fell between the pass and fail limits of this app, so it is too close to call. Not a camera or tracking failure.' });
      else if (call.function.name === 'get_criterion') {
        const c = criteria.find(x => x.id === args.id);
        // limits are deliberately withheld: they are the app's tolerances, not reference requirements
        reply = c ? { id: c.id, title: c.title, reference_page: c.page, quote: c.quote, measures: c.measures,
          caveat: c.caveat ?? c.reason, feedback_meets: c.feedback_meets, feedback_fails: c.feedback_fails } : { error: 'unknown id' };
      } else if (call.function.name === 'submit_feedback') {
        const problem = validate(args, rows, evidence);
        if (!problem) return { coaching: args as Coaching, model: env.NVIDIA_MODEL, usage, turns: turn + 1 };
        reply = { rejected: problem };
      } else reply = { error: 'unknown tool' };
      const content = JSON.stringify(reply);
      if (call.function.name !== 'submit_feedback') evidence += content;
      messages.push({ role: 'tool', tool_call_id: call.id, content });
    }
  }
  throw new Error('The model did not produce a valid answer.');
}

export async function POST(request: Request): Promise<Response> {
  if (!process.env.NVIDIA_API_KEY || !process.env.NVIDIA_MODEL) {
    return Response.json({ error: 'The AI explanation is not configured on this server.' }, { status: 503 });
  }
  let rows: Row[];
  try {
    const body = await request.json() as { findings: Row[] };
    if (!Array.isArray(body.findings) || !body.findings.length || body.findings.length > 300) throw new Error();
    // keep only known fields with the expected types, so no free text reaches the model
    rows = body.findings.map(f => {
      if (!/^[a-z_]{1,40}$/.test(f.criterion) || !RESULTS.includes(f.result)) throw new Error();
      return { rep: Number(f.rep), criterion: f.criterion, result: f.result,
        value: f.value === null ? null : Number(f.value), time: Number(f.time), estimated: f.estimated === true, angled: f.angled === true };
    });
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }
  try {
    return Response.json(await coach(rows));
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'The AI explanation is unavailable right now. The results below are unaffected.' }, { status: 502 });
  }
}

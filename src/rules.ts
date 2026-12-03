// Deterministic verdicts. All standards and limits come from skill/criteria.yaml.
import { parse } from 'yaml';
import type { Measurement, Rep } from './analysis';

export type Verdict = 'meets' | 'does_not_meet' | 'cannot_assess';
interface Bounds { min?: number; max?: number }
export interface Criterion {
  id: string; title: string; page: number; section: string; quote: string;
  view: 'yes' | 'partly' | 'no';
  reason?: string; metric?: string; unit?: string; measures?: string; caveat?: string;
  limits?: { meets: Bounds; fails: Bounds }; limits_basis?: 'document' | 'engineering_assumption';
  feedback_meets?: string; feedback_fails?: string;
  close_margin?: number;
  needs_square_view?: boolean;
}
export interface Skill { version: number; style: string; criteria: Criterion[] }

export interface Finding {
  rep: number; criterion: string; title: string; page: number; section: string;
  result: Verdict; value: number | null; unit: string; time: number; frame: number;
  confidence: number; estimated: boolean; angled: boolean; explanation: string; feedback: string; uncertainty: string;
}

export function loadSkill(yamlText: string): Skill {
  const skill = parse(yamlText) as Skill;
  for (const c of skill.criteria) {
    if (!c.id || !c.page || !c.quote) throw new Error(`Skill criterion ${c.id ?? '?'} is missing id, page or quote.`);
    if (c.view !== 'no' && (!c.metric || !c.limits)) throw new Error(`Skill criterion ${c.id} needs a metric and limits.`);
  }
  return skill;
}

const inside = (v: number, b: Bounds) => (b.min === undefined || v >= b.min) && (b.max === undefined || v <= b.max);

export function judge(skill: Skill, rep: Rep, measurements: Record<string, Measurement>, times: number[], angled = false): Finding[] {
  return skill.criteria.filter(c => c.view !== 'no').map(c => {
    const m = measurements[c.metric!];
    if (!m) throw new Error(`Skill criterion ${c.id} uses unknown metric "${c.metric}".`);
    let result: Verdict = 'cannot_assess';
    let explanation = m.note ?? '';
    const distorted = angled && c.needs_square_view === true;
    if (m.value !== null && distorted) {
      explanation = `${c.measures} No verdict: the camera is not square to your side, which distorts this measurement.`;
    } else if (m.value !== null && m.estimated) {
      // an estimated point is never enough for a pass or fail
      explanation = `${c.measures} Estimated ${m.value} ${c.unit}, but a point it depends on was hidden, so no verdict is given.`;
    } else if (m.value !== null) {
      if (inside(m.value, c.limits!.meets)) result = 'meets';
      else if (!inside(m.value, c.limits!.fails)) result = 'does_not_meet';
      const basis = c.limits_basis === 'document' ? 'reference limit' : "this app's tolerance, not from the reference";
      explanation = `${c.measures} Measured ${m.value} ${c.unit}. ` + (result === 'cannot_assess'
        ? `This is borderline (${basis}), so no verdict is given.`
        : `Judged with ${basis}.`);
    }
    const close = m.value !== null && !m.estimated && !distorted && c.close_margin !== undefined && [c.limits!.meets.min, c.limits!.meets.max]
      .some(edge => edge !== undefined && Math.abs(m.value! - edge) <= c.close_margin!);
    return {
      rep: rep.number, criterion: c.id, title: c.title, page: c.page, section: c.section,
      result, value: m.value, unit: c.unit ?? '', time: Math.round(times[m.frame] * 100) / 100, frame: m.frame,
      confidence: m.confidence, estimated: m.estimated, angled: distorted, explanation,
      feedback: result === 'meets' ? c.feedback_meets! : result === 'does_not_meet' ? c.feedback_fails!
        : `Not judged. The reference says: "${c.quote}"`,
      uncertainty: [close ? 'Close call: the measurement is within tracking error of the pass line.' : '', c.caveat, m.value !== null && m.estimated ? 'Some points used here were partly hidden and are estimates.' : '']
        .filter(Boolean).join(' '),
    };
  });
}

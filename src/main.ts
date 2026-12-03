import criteriaYaml from '../skill/criteria.yaml?raw';
import { checkQuality, estimatedBar, findReps, FRONT_VIEW, measureRep, nearSide, NOT_SIDE_VIEW, sideViewSpread,
  SQUARE_VIEW,
  type Rep, type Side } from './analysis';
import { drawOverlay } from './overlay';
import { extractMotion } from './pipeline';
import { createPose, loadVideo } from './pose';
import { judge, loadSkill, type Finding, type Verdict } from './rules';
import type { Frame, Point } from './types';

const EARLY_CHECK_FRAMES = 60, MAX_SECONDS = 60, MAX_BYTES = 200 * 1024 * 1024;
const LABEL: Record<Verdict, string> = { meets: 'Meets standard', does_not_meet: 'Does not meet', cannot_assess: 'Cannot assess' };

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
/** Builds elements with text content only, so no model or file text is ever parsed as HTML. */
function el(tag: string, text = '', className = ''): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

const video = $<HTMLVideoElement>('video');
const overlay = $<HTMLCanvasElement>('overlay');
let state: { frames: Frame[]; side: Side; reps: Rep[] } | null = null;
let current: File | null = null;
let url = '';
let run = 0; // ignores results from a superseded analysis

function show(view: 'upload' | 'progress' | 'error' | 'results') {
  for (const id of ['upload', 'progress', 'error', 'results']) $(id).hidden = id !== view;
}
function fail(problems: string[]) {
  $('problems').replaceChildren(...problems.map(p => el('li', p)));
  show('error');
}
function status(text: string, done?: number) {
  $('status').textContent = text;
  const bar = $<HTMLProgressElement>('bar');
  done === undefined ? bar.removeAttribute('value') : (bar.value = done);
}

async function analyse(file: File, barClick?: Point) {
  const id = ++run;
  current = file;
  if (file.size > MAX_BYTES) return fail(['The file is larger than 200 MB. Trim or compress it.']);
  show('progress');
  try {
    status('Reading the video');
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(file);
    const probe = await loadVideo(url);
    if (probe.duration > MAX_SECONDS) return fail([`The video is ${Math.round(probe.duration)} seconds long. The limit is ${MAX_SECONDS}.`]);
    status('Loading the tracking model (about 30 MB the first time)');
    const pose = await createPose();
    const early: Frame[] = [];
    const frames = await extractMotion(probe, pose, (done, total, frame) => {
      // reject an obvious front view after 2 seconds instead of processing the whole file
      if (done <= EARLY_CHECK_FRAMES) early.push(frame);
      if (done === EARLY_CHECK_FRAMES && sideViewSpread(early) > FRONT_VIEW) throw new Error(NOT_SIDE_VIEW);
      if (id !== run) throw new Error('superseded');
      status(`Tracking your body and the bar: frame ${done} of ${total}`, done / total);
    }, barClick);
    pose.close();

    const quality = checkQuality(frames, probe.videoWidth, probe.videoHeight);
    if (!quality.ok) return fail(quality.problems);
    const side = nearSide(frames);
    const reps = findReps(frames, side);
    if (!reps.length) return fail(['No complete squat repetition was found. Film from standing, down, and back to standing.']);

    const skill = loadSkill(criteriaYaml);
    const times = frames.map(f => f.t);
    const angled = sideViewSpread(frames) > SQUARE_VIEW;
    const findings = reps.flatMap(r => judge(skill, r, measureRep(frames, side, r), times, angled));
    state = { frames, side, reps };

    video.src = url;
    video.onloadedmetadata = () => {
      overlay.width = video.videoWidth;
      overlay.height = video.videoHeight;
      video.playbackRate = Number($<HTMLSelectElement>('speed').value);
      video.currentTime = frames[reps[0].bottom].t;
    };
    if (estimatedBar(frames)) {
      quality.warnings.push('The bar path is an estimate (drawn dashed): the plate outline was hard to follow, so bar checks are "cannot assess".');
    }
    $('warnings').replaceChildren(...quality.warnings.map(w => el('p', w, 'cannot_assess')));
    renderSummary(findings, reps.length);
    renderReps(reps, frames);
    renderFindings(findings, reps);
    $('unchecked').replaceChildren(...skill.criteria.filter(c => c.view === 'no')
      .map(c => el('li', `${c.title} (reference p. ${c.page}). ${c.reason}`)));
    show('results');
    void explain(findings, id);
  } catch (e) {
    if (id !== run) return;
    console.error(e);
    fail([e instanceof Error ? e.message : 'Something went wrong while analysing the video.']);
  }
}

function renderSummary(findings: Finding[], reps: number) {
  const counts = el('div', '', 'counts');
  for (const v of Object.keys(LABEL) as Verdict[]) {
    counts.append(el('span', `${findings.filter(f => f.result === v).length} ${LABEL[v].toLowerCase()}`, `badge ${v}`));
  }
  const failed = [...new Set(findings.filter(f => f.result === 'does_not_meet').map(f => f.title))];
  $('summary').replaceChildren(
    el('p', `${reps} repetition${reps === 1 ? '' : 's'} found.`), counts,
    el('p', failed.length ? `Work on: ${failed.join('; ')}.` : 'Nothing that could be judged was below the standard.'),
  );
}

function jump(time: number) {
  video.pause();
  video.currentTime = time;
  video.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function renderReps(reps: Rep[], frames: Frame[]) {
  $('reps').replaceChildren(...reps.map(r => {
    const b = el('button', `Rep ${r.number} bottom (${frames[r.bottom].t.toFixed(1)} s)`, 'secondary');
    b.onclick = () => jump(frames[r.bottom].t);
    return b;
  }));
}

function renderFindings(findings: Finding[], reps: Rep[]) {
  $('findings').replaceChildren(...reps.map(r => {
    const box = document.createElement('details');
    box.open = r.number === 1;
    const mine = findings.filter(f => f.rep === r.number);
    const n = (v: Verdict) => mine.filter(f => f.result === v).length;
    box.append(el('summary', `Rep ${r.number}: ${n('meets')} met, ${n('does_not_meet')} not met, ${n('cannot_assess')} cannot assess`));
    for (const f of mine) {
      const item = el('div', '', 'finding');
      const head = el('p');
      head.append(el('span', LABEL[f.result], `badge ${f.result}`), el('strong', f.title));
      const when = el('button', `${f.time.toFixed(2)} s`, 'link');
      when.onclick = () => jump(f.time);
      const meta = el('p', `Rep ${f.rep} · reference p. ${f.page}, "${f.section}" · evidence at `, 'meta');
      meta.append(when, f.value === null ? ' · no measurement' : ` · ${f.value} ${f.unit}`);
      item.append(head, meta, el('p', f.explanation), el('p', f.feedback));
      if (f.uncertainty) item.append(el('p', `Uncertainty: ${f.uncertainty}`, 'meta'));
      box.append(item);
    }
    return box;
  }));
}

async function explain(findings: Finding[], id: number) {
  const box = $('coach');
  box.replaceChildren(el('p', 'The AI coach is writing an explanation (about 20 seconds)…', 'note'));
  try {
    const res = await fetch('/api/feedback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ findings: findings.map(({ rep, criterion, result, value, time, estimated, angled }) =>
        ({ rep, criterion, result, value, time, estimated, angled })) }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    if (id !== run) return;
    const list = el('ol');
    for (const p of data.coaching.priorities) {
      const title = findings.find(f => f.criterion === p.criterion)?.title ?? p.criterion;
      list.append(el('li', `${title}: ${p.action}`));
    }
    box.replaceChildren(el('h2', 'Coach’s explanation'), el('p', data.coaching.summary), list,
      el('p', `Written by AI (${data.model}) from the results above. It cannot change them.`, 'note'));
  } catch (e) {
    if (id !== run) return;
    box.replaceChildren(el('p', (e instanceof Error && e.message) || 'The AI explanation is unavailable. The results are unaffected.', 'note'));
  }
}

function tick() {
  if (state && !$('results').hidden) drawOverlay(overlay, state.frames, state.side, state.reps, video.currentTime);
  requestAnimationFrame(tick);
}
tick();

const input = $<HTMLInputElement>('file');
input.onchange = () => input.files?.[0] && analyse(input.files[0]);
const drop = $('drop');
drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = e => {
  e.preventDefault();
  drop.classList.remove('over');
  const file = e.dataTransfer?.files[0];
  if (file) void analyse(file);
};
document.querySelectorAll<HTMLElement>('[data-reset]').forEach(b => b.onclick = () => {
  run++; state = null; video.pause(); input.value = ''; show('upload');
});
$<HTMLSelectElement>('speed').onchange = e => { video.playbackRate = Number((e.target as HTMLSelectElement).value); };

// Manual fallback: click the plate centre on the first frame, then the analysis re-runs from there.
$('pickbar').onclick = () => {
  jump(0);
  overlay.classList.add('picking');
  $('pickbar').textContent = 'Now click the centre of the near plate';
};
overlay.onclick = e => {
  const box = overlay.getBoundingClientRect();
  const point = { x: (e.clientX - box.left) / box.width * overlay.width, y: (e.clientY - box.top) / box.height * overlay.height };
  overlay.classList.remove('picking');
  $('pickbar').textContent = 'Bar missing or wrong? Click the plate';
  if (current) void analyse(current, point);
};

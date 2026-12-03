# AI Squat Analysis: Plan and Checklist

## 1. What is being graded
- A newly uploaded side-view video goes through upload > analysis > annotation > feedback.
- The supplied reference drives the assessment, with page citations.
- Accuracy and honest "cannot assess" count for more than polish.
- Time box: 4-6 hours. Report actual time.
- In the review they may supply a new video or change a rule. You must be able to explain the code.

Common sample: https://youtube.com/shorts/TRvg083BrXY (link extracted from the PDF; not yet opened or checked).

## 2. Design (agreed: analysis runs in the browser, hosted on Vercel)

| Layer | Choice | Reason |
|---|---|---|
| App | Static web app (Vite + TypeScript) on Vercel | Free hosted link |
| Pose | MediaPipe Pose Landmarker for web, on the user's device | Has heel and toe points, needed to estimate midfoot |
| Bar path | Track the plate/bar end; auto-detect, user click as fallback | Pose models do not detect barbells |
| Reps and bottom | Smoothed hip height over time | Simple and testable |
| Verdicts | TypeScript rule engine reading `skill/criteria.yaml` | Repeatable; editing a rule changes the result |
| Agent | Vercel server function calling NVIDIA NIM, with `skill/SKILL.md` and tools that read the measurements | Keeps the key off the browser; cannot change verdicts or add rules |
| Model | `NVIDIA_MODEL`: `nvidia/nemotron-3-ultra-550b-a55b` | Tested. `mistralai/mistral-large-4-1t-a52b` timed out after 90 s |
| Overlay | Canvas synced to the video | No video re-encoding needed |

Flow: choose video > quality gate (view, framing, visibility) > pose and bar tracking > rep segmentation > measurements > rules > agent feedback > results page.

The video stays on the device; only measurements go to the server function and NVIDIA. If the agent call fails, verdicts still show, with a notice.
"Upload progress" becomes loading and processing progress. State this in the app and build note.

## 3. Draft criteria from the reference
Page numbers are **reference pages** (combined PDF page minus 3). Verify each one before use.

| Criterion | Ref. page | From side view | Note |
|---|---|---|---|
| Depth: hip below top of patella | 2, 15 | Yes, estimated | Pose gives joint centres, not hip crease or patella top. Borderline = cannot assess |
| Bar over midfoot, vertical path | 6, 8, 11 | Yes | No numeric tolerance in the document |
| Back angle about 45 degrees | 22 | Yes, estimated | "About"; no range given. Depends on bar position |
| Knees slightly in front of toes at bottom | 22 | Yes, if feet visible | No distance given |
| Hips drive up, chest does not lead | 22-23, 35 | Partly | Compare hip rise with back angle change |
| Eyes down, 4-5 feet ahead | 24-26 | Weak proxy | Head angle is not gaze |
| Feet flat | 22 | Partly | Heel lift only |
| Bar just below scapular spine | 29 | Unlikely | Plates and clothing hide it |
| Stance width, toes about 30 degrees | 19 | No | Needs front or top view |
| Knees out, parallel to feet | 14, 22 | No | Needs front view |
| Grip, thumbs, wrists | 28 | Usually no | Occluded |
| Lumbar and thoracic extension | 32 | No, not reliably | No spine points |
| Unrack, step back, rack | 30, 33 | Only if filmed | |
| Breath held | 32 | No | |

**Threshold rule:** where the document gives no tolerance, any value we use is stored as `engineering_assumption`, shown as such in the app, and never presented as a document requirement. Measurements inside the error margin return "cannot assess".

## 4. Work plan (about 6 hours)

| Phase | Time | Done when |
|---|---|---|
| 0. Setup, **first Vercel deploy**, **sample video spike**, model test | 0:45 | Hosted page loads; sample landmarks checked by eye; one NIM call works |
| 1. Skill from the reference | 0:45 | Criteria, citations and assessability verified against pages |
| 2. Pose, bar, reps, measurements | 1:45 | Overlay matches the video; rep count matches a manual count |
| 3. Rules and agent feedback | 1:00 | Each finding has every required field |
| 4. Upload UI and results page | 0:45 | A new video works end to end on the hosted link, failures are shown |
| 5. Testing and evidence | 0:40 | Sample plus one unsuitable video documented |
| 6. README, build note, demo prep | 0:20 | Submission list complete |

Phase 0 comes first because plates often hide the hip in side view and the sample may not be a clean side view. If time runs short, cut gaze, feet-flat and visual polish, not verification.

## 5. Checklist

### Needed before starting
- [x] Node, npm, git
- [x] NVIDIA NIM API key obtained
- [x] GitHub and Vercel accounts
- [ ] Key saved in `.env` as `NVIDIA_API_KEY=...` (and `.env` in `.gitignore`)
- [ ] Same variable added in Vercel project settings
- [ ] Copy of the sample video saved locally
- [ ] One difficult or unsuitable video (front view, cropped feet or occluded)
- [ ] Ideally a second good side-view set with several reps
- [ ] GitHub repository created for this folder

### Skill
- [ ] `skill/SKILL.md` and `skill/criteria.yaml`
- [ ] Page citation and short quote per criterion
- [ ] Assessable / partly / not assessable for each
- [ ] Assumptions labelled
- [ ] Changing a rule changes the result without code edits

### Upload and processing
- [ ] Formats, duration and size limits, recording tips shown
- [ ] Loading and processing progress, clear errors (including unsupported codec)
- [ ] Rejects or flags wrong view, poor framing, no person, no reps

### Annotation
- [ ] Hips, knees, ankles, shoulders, feet
- [ ] Bar path
- [ ] Rep numbers and bottom frames
- [ ] Observed vs estimated points look different
- [ ] Low confidence handled, not drawn as fact

### Findings
- [ ] Rep, criterion, source section
- [ ] Meets / does not meet / cannot assess
- [ ] Timestamp that jumps the video, measurement, explanation
- [ ] Feedback from the reference, plus uncertainty
- [ ] Overall summary

### Verification
- [ ] Rep count and bottom frames checked by hand
- [ ] Landmarks and bar path checked on several frames per rep
- [ ] Depth verdicts compared with your own judgment
- [ ] Every citation checked against its page
- [ ] Agent output checked for unsupported claims
- [ ] Tests for geometry and rules
- [ ] Fresh upload tested on a clean run

### Submission
- [ ] Working Vercel link
- [ ] Repository, skill, setup steps, environment variable names
- [ ] Build note: architecture, models, time, costs, trade-offs, limitations
- [ ] AI-use account with one real mistake you caught
- [ ] Evidence for sample and difficult video
- [ ] 15-minute walkthrough: 5 min customer pitch, 10 min demo
- [ ] Rehearse: change a rule, debug a wrong result, run an unseen video

## 6. Assumptions to confirm
1. Hosted web app on Vercel; a recent desktop Chrome or Edge is the tested target.
2. One person, one barbell, fixed camera.
3. Limits: MP4 (H.264) or WebM, MOV only if the browser can play it; up to 60 seconds and 200 MB.
4. The reference describes the low-bar squat; other styles are assessed against it, and the app says so.

## 7. Log as we go
The time box has not started. Work done before it: reading the assignment, this plan, model and hosting research.
Keep start and stop times, API costs, and mistakes found. The build note and AI-use account need them.

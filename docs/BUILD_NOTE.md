# Build note

**App:** https://squatanalysis.vercel.app/ · **Source:** https://github.com/nihith31/Novulis-assignment

## Architecture
Browser: video > pose tracking and plate tracking > quality gate > reps > measurements > rule engine > overlay and findings.
Server: one Vercel function runs a tool-using agent that explains the findings.

## Model and tool choices
- **MediaPipe Pose Landmarker (heavy):** runs on-device and has heel and toe points, needed to estimate midfoot.
- **Plate tracker (own code):** circle search for a uniformly coloured disc with a distinct rim. No training data; depends on a visible round plate.
- **NVIDIA NIM, Nemotron 3 Ultra:** answered a tool call in 2.4 s. Mistral Large 4 was tried first and timed out at 90 s.
- **TypeScript, Vite, Vitest, Vercel.** Claude Code was used to write and test the code.

## Key trade-offs
| Choice | Gain | Cost |
|---|---|---|
| Process in the browser | Free hosting; video stays on the device | Speed depends on the device; "upload progress" is really processing progress |
| Rules decide, AI explains | Repeatable, and a rule edit changes the result | The agent adds little judgement of its own |
| Refuse to judge borderline or hidden points | No invented precision | 8 of 14 checks on the sample are "cannot assess" |
| 30 samples per second, frame by frame | Overlay stays in step | About 70 s for an 8 s clip |

## Assumptions
- The reference gives **no numeric tolerances**. Every limit marked `engineering_assumption` in
  `skill/criteria.yaml` was chosen by us and is labelled that way in the app. They have not been validated.
- One lifter, one barbell, fixed camera, starting upright.
- Other squat styles are still judged against the low-bar standard in the reference.

## Time
All on 3 December 2026 (IST), by wall clock:

| Session | Time | Minutes | Work |
|---|---|---|---|
| 1 | 16:11 - 16:54 | 42 | Build, deploy, first verification |
| 2 | 17:09 - 17:56 | 47 | Second video, tracking fixes |
| 3 | 18:03 - 18:13 | 10 | Demo preparation |
| **Total** | | **99 (about 1 h 40 min)** | |

Not included: reading the assignment, planning, model and hosting research, and collecting test videos, all before
or between sessions. Review and rehearsal after 18:13 are also not included.

## Costs
- **Per video:** pose and bar tracking run on the user's device. The explanation used about 5,300-8,500 input and
  750-1,100 output tokens. It ran on an NVIDIA developer key with no charge observed; production pricing was not checked.
- **Hosting:** Vercel free plan. Its terms limit it to non-commercial use, so a commercial product needs a paid plan.
- **Build:** hosting and model calls incurred no observed charge. The AI coding assistant (Claude Code) cost was not
  measured per project.

## Known limitations
- Tested on one clean side view, one angled clip and one front view. Behaviour on other videos is unknown.
- A coloured plate at an angle tracks only weakly: the path is shown as an estimate and bar checks are "cannot assess".
- On angled views, only depth is judged.
- Depth uses joint centres, not the hip crease and top of kneecap.
- The shoulder is often hidden by the plate, so back angle and hip drive frequently cannot be assessed.
- Camera angle and perspective affect bar-over-midfoot and bar-path values.
- Stance, knee width, gaze, bar position, grip, spine, breathing and racking are not assessed.
- The AI explanation takes 20-50 s. Its check catches unknown criteria, invented numbers and filming advice, not every
  possible unsupported sentence.
- The explanation endpoint has no sign-in or rate limit.
- Not tested on phones, Safari or Firefox.

## Next steps
A labelled set of squat videos to validate tolerances; estimate the hip crease from the body outline; handle occluded
shoulders from the visible back line; run tracking in a worker to keep the page responsive.

# Squat Check

Upload a side-view barbell squat video. The app tracks the lifter and bar, finds each rep, and checks it against
the supplied reference. Verdicts come from `skill/`; an AI agent only explains them.

## Run locally
Needs Node 20 or later and a recent Chrome or Edge.

    npm install
    cp .env.example .env     # then add your key
    npm run dev              # http://localhost:5173
    npm test

| Environment variable | Purpose |
|---|---|
| `NVIDIA_API_KEY` | NVIDIA NIM key (server only) |
| `NVIDIA_MODEL` | e.g. `nvidia/nemotron-3-ultra-550b-a55b` |

Deploy: import the repository in Vercel and add both variables.

## How it works
1. `src/pose.ts`, `src/pipeline.ts`: MediaPipe pose (30 samples per second) in the browser.
2. `src/bar.ts`: finds the near plate as a circle of one colour and follows it.
3. `src/analysis.ts`: quality gate, reps, bottoms, measurements, hidden-point marking.
4. `src/rules.ts` + `skill/criteria.yaml`: meets / does not meet / cannot assess.
5. `api/feedback.ts` + `skill/SKILL.md`: tool-using agent explains the results. Its output is rejected if it names an
   unknown criterion or a number not in the evidence.

The video never leaves the device. Only rep numbers, criterion ids, results, values and times go to the server.

## Changing a rule
Edit `skill/criteria.yaml` (limits, quote, page, feedback) and redeploy, or let `npm run dev` reload it.
Limits marked `engineering_assumption` are this app's tolerances: the reference gives none.

## Known limitations
- Tested on a clean side view (2 reps), an angled clip and a front view. Accuracy on other videos is unknown.
- Plate tracking can be weak (seen with a blue plate at an angle): the path is dashed and bar checks read "cannot assess".
- Depth uses joint centres, not the hip crease or top of kneecap.
- The bar tracker expects a visible round plate on the camera side.
- One person; fixed camera.
- Analysis takes roughly 8 times the clip length on the test laptop.
- The explanation endpoint has no sign-in or rate limit.
- The agent's output check catches invented numbers and ids, not every invented claim.

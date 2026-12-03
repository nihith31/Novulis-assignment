# Evidence

Hosted app: https://squatanalysis.vercel.app/ . Runs below used headless Microsoft Edge on a Windows laptop
(GTX 1650 Max-Q).

## Common sample (7.9 s, side view, 2 reps)
| Rep | Bottom | Depth | Knees | Heels | Hip drive | Bar/midfoot | Bar path | Back angle |
|---|---|---|---|---|---|---|---|---|
| 1 | 2.15 s | meets (1.08 deg) | meets | meets | cannot (hidden shoulder) | cannot (borderline) | cannot (borderline) | cannot (hidden shoulder) |
| 2 | 6.28 s | meets (0.25 deg, close call) | meets | meets | cannot (hidden shoulder) | cannot (borderline) | cannot (borderline) | cannot (hidden shoulder) |

Totals: 6 meets, 0 does not meet, 8 cannot assess. About 70 s to results.

![Rep 1 bottom](evidence/sample_rep1_bottom.png)

### What was checked, and how
- **Rep count:** 2, matching a visual count of the clip.
- **Landmarks:** hips, knees, ankles and feet inspected by eye on 8 sampled frames. Not every frame was checked.
- **Hidden points:** the shoulder is behind the plate near the bottom and is drawn dashed as estimated.
- **Bar:** plate outline found in all 236 sampled frames; circle position inspected on 8 of them (image below,
  taken with the earlier greyscale tracker; the current tracker gives the same results on this clip).
- **Depth:** both bottom frames inspected. The hip crease appears slightly below the top of the knee in both. Both are
  close to the line, and the camera model estimates joint centres rather than these surface landmarks.
- **Not checked:** no independent ground truth (motion capture or a coach) for any angle or distance.

![Bar path over 8 frames](evidence/sample_bar_path_8_frames.png)

## Unsuitable recording (24 s, front view, graphics overlaid, mixed exercises)
Rejected after about 17-20 s: "This does not look like a side view." No findings are produced.

![Rejection](evidence/unsuitable_rejected.png)

## Difficult recording (11.7 s, camera angled from behind, rack in front, blue plate, 1 rep)
First attempt, all wrong: skeleton upside down for 3.5 s; app rejected it as "feet cut off". After cropping, the bar
circle sat on the torso and head yet gave two "does not meet" results, and a heel drift gave another although the
shoe stays flat in the frames.

Now: 1 rep; depth meets; the other 6 checks cannot assess; the user is told why. After the tracker was changed to use
colour, a bar path is drawn **dashed (estimated)**: it follows the blue plate, has gaps near the deepest point, and the
circle sits slightly inside the true rim. Rim confidence is 0.56 against 0.83 on the common sample.
- Skeleton inspected by eye on 8 frames: follows the lifter.
- Depth not independently confirmed; the angled, raised view adds error that we have not measured.
- Plate position inspected by eye on 8 frames only. No bar verdict is given from it.
- The confidence limits (0.52 discard, 0.7 trusted) and the shoulder-drift limit were chosen using these two clips, so
  they are not independently validated.

![Overlay on the difficult clip](evidence/difficult_angled_overlay.png)

## Manual fallback
Clicking the plate centre on the first frame re-ran the analysis with the same counts and a correctly placed circle.
It has only been shown to work where automatic detection already worked.

![After click](evidence/manual_plate_click.png)

## Source grounding
`python scripts/check_citations.py <Assignment.pdf>`: all 15 quotes in `skill/criteria.yaml` were found on their
cited reference page. This checks the quotes, not whether our measurement is a faithful reading of each one.

## Final feedback
The AI explanation was read on several runs. Problems found and handled are listed (see `../AI_LOG.md`).

## Automated tests
`npm test`: 21 tests on rep detection, verdicts, a changed rule, the quality gate, hidden and unreliable evidence and
the check on AI output. They use synthetic poses, so they test the logic, not tracking accuracy.

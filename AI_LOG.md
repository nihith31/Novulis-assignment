# How AI was used (running log)

## Mistake caught 1: the agent invented a cause
First live run of the coaching agent on the sample. It said "the camera angle prevented assessment of bar path,
bar-over-midfoot position, and back angle". False: all three were measured and were borderline. It also suggested a
"slightly wider stance" so the plate would not hide the shoulder, which is not in the reference.
Cause: the tool returned `cannot_assess` with no reason, so the model made one up. The number check could not catch
this because the claim contained no numbers.
Fix: the server now sends the reason with each cannot-assess result, and SKILL.md rules 8-9 forbid other causes.

## Mistake caught 2: hidden shoulder shown as observed
The first screenshot of the overlay showed the shoulder behind the near plate drawn as "seen". MediaPipe reported
visibility 1.0 for it, so back angle and hip drive were being judged from a guessed point.
Fix: any landmark inside the tracked plate circle is marked estimated (`markOccluded`), and the rule engine gives no
pass/fail from estimated points. Covered by a test.

## Mistake caught 3: the written rule was not enough
On the hosted site the coach advised "Film from an angle where the shoulder stays visible", although SKILL.md rule 9
already forbade camera advice. Fix: the server now rejects such replies and asks the model to retry. Tested.
Lesson: instructions in a prompt are requests; checks in code are guarantees (for the patterns they cover).

## Mistake caught 4: confident failures from a bar tracker that was on the lifter's head
A second video (angled camera, rack in front, blue plate) exposed three faults that the first clip hid:
- The pose model saw the lifter upside down for 3.5 s, with high reported confidence. The app blamed "feet cut off".
- The bar tracker followed the torso and head, yet produced two "does not meet" results.
- A two-frame skeleton glitch produced "does not meet" for heels lifting.
Fixes: automatic crop plus an upright check; discard bar tracks with weak rims or that do not move with the
shoulders; running median on peak values; no angle or distance verdicts from an angled camera.
Caught by looking at the overlay, not at the pass/fail output, which looked plausible.

## Judgement call: not tuning to the test clip
The colour-based tracker followed the blue plate but scored 0.56, under the 0.7 limit. Lowering the limit until the
clip passed would have let weak tracks produce verdicts. Instead a middle tier draws the path as estimated and issues
no bar verdicts.

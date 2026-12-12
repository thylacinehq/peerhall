# MVP readiness

A layer is MVP-ready only when it passes every gate below. "Built" is not "ready".
Every push runs `npm run ready` (in `prototype/`) for the machine checks, and every release updates the status table here.
No new layer starts building while the layer before it fails a gate that blocks the alpha.

## The gates

| # | Gate | Passes when |
|---|---|---|
| G1 | **Real data** | It works on real class material (real PDFs, a real chat export, real notices), not only the demo seed. Say which sample was used. |
| G2 | **Keeps your work** | What a student adds survives a reload, and after Supabase, a second device. |
| G3 | **Tested** | Unit tests pin the logic, and the main flow is a step in `scripts/e2e.mjs`. `npm run ready` passes. |
| G4 | **Fails well** | Empty, wrong file, huge file, offline and slow states each show a plain message. Nothing crashes or hangs. |
| G5 | **Phone first** | Checked by eye at 390 and 1440 px: no sideways scroll, touch targets at least 44 px, first-load budget met. |
| G6 | **Safe** | Security review done for its inputs and data; untrusted files are capped; the student can delete what it stores. |
| G7 | **Legal** | The privacy notice covers the data it touches; anything shared has a takedown path. |
| G8 | **Measured** | We can tell whether students use it (a count or an event), without collecting more than the privacy notice says. |
| G9 | **Used** | At least one real student finished the flow without help, and we wrote down where they got stuck. |

G1, G2, G6 and G9 block the alpha. G8 blocks the second class.

## Status (2026-12-12, 0.11.0 in progress)

| Layer | G1 Real data | G2 Keeps | G3 Tested | G4 Fails well | G5 Phone | G6 Safe | G7 Legal | G8 Measured | G9 Used | Ready? |
|---|---|---|---|---|---|---|---|---|---|---|
| L0 Design | n/a | n/a | yes | n/a | yes | n/a | n/a | n/a | no | no |
| L1 Data model | no: demo seed only | device only | yes (58 DB tests) | n/a | n/a | yes (audit 2026-12-12) | drafts | no | no | no |
| L2 App shell | no | device only | yes | partly | yes | yes (audit 2026-12-12) | drafts | no | no | no |
| L3 Notices in | no: invented chats and notices | no: lost on reload | yes | partly | yes | yes (audit 2026-12-12) | drafts | no | no | no |
| L4 Library and search | no: generated PDFs, 30 real PDFs needed | device only (IndexedDB) | yes | partly: no scanned-page reading | yes | yes (audit 2026-12-12) | drafts | no | no | no |
| L5 AI answers | not built | | | | | | | | | no |

**What moves the most boxes:** the 30 real PDFs and one real chat export (G1), the Supabase project (G2), and one class trying it (G9). Most of the remaining gaps are those three.

## How to update this

1. Run `npm run ready`. If it fails, fix it before anything else.
2. For the layer you changed, walk every gate and change the box only with evidence: the sample used, the test name, the screenshot, the note from the student.
3. Put the new status line in the release notes.

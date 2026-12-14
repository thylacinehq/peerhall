# Flow log: fixing Peerhall step by step

Source of the flow: the "Peerhall: every screen, and where its data comes from" board
(claude.ai artifact 5daad349-7dab-4325-9b7d-4b7a83103502), section 1 "First run".
We walk it in order, on the REAL build (production settings), one feature at a time.

## How every feature is done (founder's rule, 2026-12-14)
1. **Plan team** writes what each step must do: the happy path, every state (loading, empty, error,
   offline, not allowed), edge cases, and what other apps do. Output: a spec per step.
2. **Flow team** walks the real build step by step like a student, on phone and laptop sizes,
   and records every defect with a screenshot. Output: a defect list per step.
3. **Debug team** fixes the defects, with tests, on a branch.
4. Coordinator merges to **staging**, runs the gate, and shows the founder the flow.
5. **Founder checks the flow.** Only then: promote to production.
6. Every step gets a status below. Anything not fixed is marked **Later** with the reason, never dropped.

Status: `fixed` (founder checked) · `fixed, awaiting check` · `in progress` · `open` · `later (reason)`

## Feature 1: First run (landing to first action)

| # | Step (board) | What it must do | Status | Notes / defects |
|---|---|---|---|---|
| 1.1 | Landing | Syllabus tree, search, sign in | in progress | Round 2: sign-in buttons now on the first phone screen (was below the fold). Landing search before sign-in: waiting on founder's pick (#4). |
| 1.2 | Invite preview | A classmate's link (/j/CODE) shows the class first | open | |
| 1.3 | Age and terms | 18+ and terms, once, before any account | fixed, awaiting check | Founder 2026-12-14: asked again and again after Google, could not continue. Cause: consent saved only on the device; the server save needed a class, so it silently failed and joining was refused. Fixed (consent-sync + session-only consent API). Verified live 2026-12-14 with a real email code on 2 devices. Gap (later): a new device still shows the box once before sign-in, because we cannot know who you are yet. Unit test for 'no class yet' still owed. |
| 1.4 | Sign in | Google, or a 6-digit email code | fixed, awaiting check | Founder 2026-12-14: Google screen showed supabase.co; Back from Google froze the page; no Back on "Use email". Fixed: Google popup on our own site (falls back to the old redirect if Google's script fails), page recovers on Back, Back + Esc on both email steps. Verified: email code live; Google only simulated (needs the founder's real login). Founder 2026-12-13: tapping Google did nothing ("browser held back the quick prompt"): the button used One Tap, which browsers suppress after a dismissal. Fixed: Google's own button opens the popup every time; if Google draws nothing, ours returns with the redirect. Verified on the preview (popup opens on phone and laptop). |
| 1.4a | Sign-in problems | Cancelled, wrong code, expired code, college blocks Google | fixed, awaiting check | Round 2: wrong code clears, resend confirms, "too many tries" shows the wait instead of "sent", in-app browser (Instagram/WhatsApp) warning, revoked session clears itself and shows sign-in. Later: expired code (10 min) not live-tested; browser Back from the email step leaves the site (no history entry). |
| 1.4b | Under 18 | Refused kindly, nothing stored | fixed, awaiting check | Round 2: under-18 ends in "OK, leave", stores nothing; signed-in users get "Not now, sign me out". |
| 1.5 | Your name | Shown to your class | open | |
| 1.6 | Join class | Code, then confirm it's yours | open | |
| 1.6a | No code | Ask anyone in the class, or start the class yourself | fixed, awaiting check | Round 2: typo-tolerant college search live (muthot / MITS find Muthoot); only semesters with a loaded syllabus offered, others get "syllabus isn't on Peerhall yet" + Tell Peerhall + continue. Later: load the official college list (only MITS today) and more semesters' syllabi. Founder 2026-12-13: "Which university or board?" first was confusing, search bar had no label or hint. Fixed: college first (university derived), guess from sign-in email domain, labelled + hinted fields everywhere (test enforces), results listed under the box, 5 steps. Later: "Not confirmed yet" badge on colleges may confuse. |
| 1.7 | Home, first run | One action: add a PDF or a notice | fixed, awaiting check | Round 2: a class with no subjects explains why and offers invite + syllabus request instead of disabled buttons. "Invite classmates" (copy, share, WhatsApp) on Classroom and Me. |
| 1.8 | Second device | Same account, no repeated questions, same class and data | in progress | Consent now from the server (verified live). Same class on device 2 not yet tested with a joined class. |

## Fixed and checked
(none yet)

## Later
- Legal draft banner and terms version: needs founder's company facts.
- Invite wording polish, leftover Home sidebar copy (minor).
- Load the official college list and other semesters' syllabi.
- Layout checker occasionally crashes on a navigation race (passes on rerun): make it retry.

## Batch 1: first run, Apple specs (2026-12-14)
Branch `feat/batch1-first-run` (not merged to proto/web). Real preview: https://staging.peerhall.pages.dev (deploy 10971e2f).
- Awaiting check: reader layout E (Notes list folds while reading, chip strip on phones).
- Awaiting check: foundation (press states everywhere, 44px buttons, toast with undo, sheet focus, reduced motion), phone tab bar keeps Notebook on Messages/Help and hides in a chat.
- Awaiting check: consent sheet holds focus, Escape = Not now; sign-in card top-aligned, "You're in" beat, paste-anything code, welcome back, resend countdown.
- Awaiting check: start/join class top-anchored, live class slip, WhatsApp paste, no raw timezone id, draft survives reload, sign-out clears drafts.
- Awaiting check: Home one hero, 2-column grid, first-run empty Today, 404 page, offline bar.
- Later: 26 buttons drawn under 44px (tap area OK), Notes undo onto shared toast (Batch 3), group-hover pointer:fine guard, CSS at 14.5/15 KB, FirstRunToday not reachable in demo, DOM tests need jsdom.
Gate: npm run ready READY, 1069 tests, e2e 40, layout 0, JS 112/125 KB.

## Batch 3: notes and reader, Apple specs (2026-12-14)
Branch `feat/batch3-notes-reader` (not merged to proto/web). Status: built, awaiting check.
- Awaiting check: delete and hide use the shared toast (named, bottom centre, pauses on hover/focus, Ctrl/Cmd+Z); the toast's end commits the delete. Confirm copy no longer says "cannot be undone". Sidebar and header counts leave out files in their undo window (and hidden ones); the empty state waits for the last card's exit. Cleanup "Remove from my view" has Undo.
- Awaiting check: Notes structure. All files above Just came in (3 rows, Show all n); forwarded-copies pill merged into the status line; "Add a file" (icon-only on phones). Series 2 tile removed: exam-portion ring and hatched 0p in the tree, one exam-gap line on phones. Phones: Where button (action sheet), subject chip strip with a module sheet, one tag per card, file menu as an action sheet on touch. Mine: your files first, Hidden, then "Storage and tidying" closed. Bad module link says so.
- Awaiting check: Add a file. Drop zone (drop, paste, choose), Name field prefilled from the file name, quiet upload warning, hint under the disabled primary, ink progress with a page counter. The "Who made this?" step is unchanged; above it, the wrong-subject catch ("Most pages look like CN, not DAA. Move it to CN?") re-places the pages. One primary after upload; the result says who can see it and shows a page strip.
- Awaiting check: reader. "Wrong topic?" is a panel (current topic checked and disabled, modules by name, 44px chips, Cancel); a move shows everywhere, is kept on this device, has Undo, and reads "Fixed by you". This page card first; toolbar chip removed; strip tooltips name the topic; zoom says Fit until drawn; "You were on page N. Jump back" for 6s; header button "Message {name}"; byline through one helper ("a classmate" when missing); skeleton while loading.
- Awaiting check: check placements. Undo on Looks right, Fix and Mark every page checked; Checked beat before a row leaves; teal to ink; one-line summary with "What are labels?"; Download receipt names the file; review keeps the folded Notes strip.
- Awaiting check: cards. Bookmark Save that fills, byline (uploader, age, "You read to p N"), new-since dots, two title lines reserved, 12px floor, board name from the data, Intl dates.
- Later: View Transitions reflow after a card leaves and focus moving to the next card; the 2s on-screen fade of "new" dots (they clear on the next visit); a full-page "drop anywhere on Notes" overlay; "Pick up where you left off" row on Notes (Home owns resume); count-ups on the status line (Batch 5); page placeholders taking the file's colour and the strip as one slider tab stop; phone placement-chip auto-scroll; the reader's shared-file fix is device-only until the server has a placement path; the Storage disclosure summary does not show sizes yet; DOM tests still need jsdom.
Gate: npm run ready READY, 1114 tests, e2e 44, layout 0, JS 113/125 KB, CSS 14.5/15 KB.

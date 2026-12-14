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

## Batch 4: Me, messages, help, Apple specs (2026-12-14)
Branch `feat/batch4-me-messages` (not merged to proto/web). Status: built, awaiting check.
- Awaiting check: /me in four regions (Notebook, People, Settings, Account and data), phone jump row that lights the region in view, sidebar jump list (Help uses it too), privacy said once.
- Awaiting check: danger styling for Delete account, Delete everything, Block and Sign out everywhere; the safe choice takes focus; Sign out everywhere confirms in a sheet, not window.confirm.
- Awaiting check: a chat sits on the composer, day separators, grouped runs with one time each, device clock, composer back to one line after send, quiet disabled Send, held messages neutral, Report only on tap/hover, Edit and resend, drafts per chat ("Draft: ...", cleared on sign-out).
- Awaiting check: Help with no placeholder (officer from one constant, "being appointed" until named), `?about=` preselects, reference number on send, Notebook sidebar and back row.
- Awaiting check: download toast names the file and size (demo too), switch says "Not saved. Try again." when refused, demo shows the typed name, empty inbox points to Classroom, "This device" storage row.
- Later: storage row is read-only (no offline cache exists to clear, and clearing would delete the only copy of uploads); unread dots need server data; context line under the name waits for the single "time until exam" source; "Add a Series 2 mark" literal (Batch 5 curriculum pass); arrow nudge on Send; Terms/Privacy/Takedown still read FACTS in LegalDoc, so point FACTS at data/grievance.ts when the roles team lands.

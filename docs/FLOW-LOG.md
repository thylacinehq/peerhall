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

## Where we are now: laptop redesign (2026-12-30)
Branch `phase1/core-promise`. Everything under "Built" is in 0.19.0, on staging (founder asked, 2026-12-30). The main site has 0.17.1.
Next: the founder checks staging, then says yes to the main site.

### Built
- [x] Home: one next step, one add bar, class calendar, Read next. Founder: go.
- [x] Home sidebar "Now, then": class on now, the rest of the day, one question at a time. Founder picked it. No visible scroll bar, no shade difference beside the tiles.
- [x] Same 24px space on all four sides of laptop pages, left and right cards level. Not People yet (edge to edge until it is rebuilt); Terms and Privacy keep a narrow text column.
- [x] Add bar opens and closes as one piece; a half-typed notice is kept. Awaiting founder's check.
- [x] Tapping the place you are in scrolls to the top and resets it, laptop and phone. Awaiting founder's check.
- [x] Notes with Earlier semesters, People, and You with study days and targets: the earlier designs, built. New drawings of all three are below.
- [x] Everything in 0.18.1 joined in.
- [x] New landing page (one camera, one story), no status pills. Signed-out visitors get it on any private link, and after signing out. Awaiting founder's check on a phone.
- [x] Speed pass over the whole app: same pixels, fewer requests, less redrawing. Awaiting founder's check.

### Drawn, waiting for the founder's yes
- [ ] Class (reminder asked for)
- [ ] Notes (reminder asked for)
- [ ] Subject, with the margin at full height
- [ ] All questions, opened from Class, and one opened question
- [ ] Search, People and You in Home's frame

### To do next
- [ ] Build each screen above once it has a yes, Class first. Notices in Manrope, not the reading serif. Notes keeps its bookmark and "..." menu. People keeps the line saying messages are checked.
- [ ] Timetable, Settings and Help in the same frame (to decide). On wide screens Settings and Help put the switch far from its label.
- [ ] One teal button on Home: with a notice typed and its date settled, Add and Start are both teal.
- [ ] Moderation link on You for staff on a laptop (to decide).
- [ ] Phone version of the redesign.

### Needs a backend
- [ ] Questions, All questions and "Asked you" (rules under Later).
- [x] SGPA, CGPA, marks and targets: built in 0.21.0 (migration 20270102000100). Awaiting the founder's check on localhost.
- [ ] The guide's notes; study days older than 35 days; group chats; who is studying now. Demo only until then.

### Release, each step needs the founder's yes
- [ ] Commit and push the redesign.
- [ ] Staging: run `npm run ready`, deploy. The three migrations are applied. 20261214001350 stays held back.
- [ ] Founder deploys the functions r2-sign and report-public; 20261214001350 comes after that.
- [ ] Production: version bump, changelog, tag, release. Still on 0.17.1.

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
- **Questions, with "Asked you" on Home (founder, 2026-12-29).** Needs a backend; today the questions on Home are demo samples, "Send answer" sends nothing, and signed-in students never see the box. Build it together with the All questions page.
  - Source: class questions, never private chats. A question lives once, on its module; Class, All questions and the Subject margin show the same one, and Home shows only those meant for you.
  - It reaches "Asked you" when a classmate picks you by name, or when nobody has answered for a while and you are solid in that module (how long: not decided).
  - An answer from Home goes onto the question for the whole class. It leaves your list when an answer helps.
  - Privacy: only you see why you were picked. The asker and the class never see anyone's module strength.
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

## Batch 2: the daily loop, Apple specs (2026-12-14)
Branch `feat/batch2-daily-loop` (not merged, not pushed). Specs: `docs/specs/apple/search-practice.md`, `classroom.md`, section 4 of `00-system.md`.
- Awaiting check: search to practice bridge. A pasted question on a shaky module leads with "Practise 3 cards"; past-question results link to practice; Close and Done return to the exact search (state.from).
- Awaiting check: practice results by ink, glyph and label (copper only for guessing and skips), per-card summary with return days (Intl weekday), equal 44px buttons, top-anchored, placeholder kept tile removed, Ask a human opens over the session, 1-n / G F S / Enter keys, "Saved. 1 of 3 done." toast on close, NoDeck offers pages and ask.
- Awaiting check: search quality. Whole-word marks, near-duplicate snippets dropped, suggestion only for near misses, "Showing results for dijkstra. Search djikstra instead", field grows to 4 lines, real "Reading 2 of 5 files" line, scope chosen once (laptop sidebar radiogroup with counts; in-page row hidden at lg), recents with forget one / forget all, empty state with Ask (no made-up node).
- Awaiting check: classroom. Notices first with the composer on top; three-tile row and "10 new notices" pill removed; marks and notes coverage in subject rows; Import moved into the composer; guessed date prints "Due 5 Jan or 1 May?" in copper (preview and import sheet); "New since you looked" divider; Now strip; added card flies into its row with a 1.2s highlight and Undo; Clear and Remove undo; chip focus not clipped; one teal in view.
- Awaiting check: timetable. "Edit my copy", picked cell clears on mode switch, period detail is a bottom sheet on phones, errors in bad-ink.
- Later: practice sliding confidence thumb and per-card summary row opening the fix; search hairline under the sticky field, search-glyph empty icon (StateView is shared); "11 more pages" opens the file at the next hit, not an in-file search (the reader has no ?q= yet); "Pick up Module 3" line on Today (Home is Batch 1); classroom exam-card count-up and exam-eve copy (Batch 5); timetable now line across today's column and the period detail in the laptop side column; Add-to-class toast offers Undo, not "View" (the shared toast has one action); big-screen left anchoring of the classroom; header still wraps Timetable to its own row on phones; 11.5px text in the import sheet (Batch 5 12px audit); a single "time until exam" source.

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

## Batch 4: Me, messages, help, Apple specs (2026-12-14)
Branch `feat/batch4-me-messages` (not merged to proto/web). Status: built, awaiting check.
- Awaiting check: /me in four regions (Notebook, People, Settings, Account and data), phone jump row that lights the region in view, sidebar jump list (Help uses it too), privacy said once.
- Awaiting check: danger styling for Delete account, Delete everything, Block and Sign out everywhere; the safe choice takes focus; Sign out everywhere confirms in a sheet, not window.confirm.
- Awaiting check: a chat sits on the composer, day separators, grouped runs with one time each, device clock, composer back to one line after send, quiet disabled Send, held messages neutral, Report only on tap/hover, Edit and resend, drafts per chat ("Draft: ...", cleared on sign-out).
- Awaiting check: Help with no placeholder (officer from one constant, "being appointed" until named), `?about=` preselects, reference number on send, Notebook sidebar and back row.
- Awaiting check: download toast names the file and size (demo too), switch says "Not saved. Try again." when refused, demo shows the typed name, empty inbox points to Classroom, "This device" storage row.
- Later: storage row is read-only (no offline cache exists to clear, and clearing would delete the only copy of uploads); unread dots need server data; context line under the name waits for the single "time until exam" source; "Add a Series 2 mark" literal (Batch 5 curriculum pass); arrow nudge on Send; Terms/Privacy/Takedown read FACTS in LegalDoc, now pointed at data/grievance.ts (done in the integration merge).

## 0.20.0: every laptop screen, and signing in (2026-12-30)
Status: on staging since 2026-12-31 (c95dae9), awaiting the founder's check there.
- Built from the drawings: Search, results, People, You, Settings, Account, Help, Subject, All questions, one question, Class, Timetable, Notes, the reader, page review (it had no drawing), and signing in as the last page of the landing story.
- Founder's changes on the way: the name is handwritten on a sharper page, and it sits in the middle of that page. Starting a class writes the class under the name, in the format the black box had, with the "-" kept (2026-12-31).
- Class questions have a backend (migration 20261230000100, applied and logged).
- Hidden until its server part is on: message requests to and from people outside the class (founder, 2026-12-31).
- Later: a teacher badge approved after proof (issue #7), a shorter way to Messages on a phone, saving typed grades and marks, module strength for real classes.

## 0.20.1: a way back from every page (founder, 2026-12-31)
Status: founder checked it on localhost and asked for staging, 2026-12-31. Three agents clicked through every page first.
- Rule: the six menu places have no arrow; every page below one has the same arrow, top left. It goes back one step inside the app, else to the page above. Sheets keep Close and Escape.
- Terms and Privacy in the shared page frame, with the company name and contact email. Still to add: an address and the grievance officer.
- The sign-in page writes in EMS Tech, the Explain pen's hand, instead of EMS Qwandry (founder: one hand for both).
- Later: Escape does not close the open box on Class ("Ask your class") and Home ("Paste a notice"); Help forgets a typed message when you leave it; an open moderation case on a phone is not in the history; no way back on an invite after "Join this class"; "Show more" lists and an opened module close again when you come back.

## Next: semester clock (founder, 2026-12-31)
Status: not started. Planned for 0.21.0, after 0.20.0 is on staging.
Why: "New term?" on Class counts 6 months (12 where a stage is a year) from the day the class was made, not from when the semester began, so it can ask months late.
- [ ] Starting a class asks when this semester ends (This month, In 2-3 months, Not sure). It can be skipped.
- [ ] The last exam date in a posted timetable replaces that guess.
- [ ] About a week after that date, Class asks if the semester is over: move on, or Not yet. A class never moves by itself.
- [ ] A "Move to next semester" button that is always there.
- No fixed length for every college; use the college's own word for a stage. Needs a migration, tested and logged.

## Next: one chat for the whole class (founder, 2027-01-02)
Status: not started. Order against the semester clock not decided.
Why: with real accounts only one-to-one chat with a classmate works. Group chats are demo only, so a class still needs its WhatsApp group.
- [ ] First, the AI check: the `moderate-message` function deployed and `VITE_FEATURE_MODERATION=1`. One bad message in a class chat reaches everyone.
- [ ] Plan and flow for the founder to check: where it sits beside Messages and class questions, who can post, mute, and how a notice or a question moves out of the chat to its own place.
- [ ] Every member is in it from the day they join and out of it when they leave.
- [ ] Group chats on the real database (`conversations.kind` has groups; the app shows them in the demo only).
- [ ] Try it with two real accounts. One-to-one chat has not had that check either.

## Next: a tutor that gives the page back (founder, 2027-01-02)
Status: not started. In this order; each needs a flow the founder has checked.
Why: "Explain this page" plays like a video. The student only presses Next.
- [ ] **Your turn.** Every couple of steps the pen stops and asks the student to tap the answer on the page. The reply is about that tap. Start with questions whose answer is on the page; write the questions and replies with the lesson, so a tap costs no AI call. Always skippable, no score. First a clickable demo on one Dijkstra page, no AI.
- [ ] Before students get it: someone who knows the subject checks about 20 real pages, for wrong facts as well as wrong marks.
- [ ] **"I'm lost" on every step:** simpler, show an example, or why. Redraws that step only.
- [ ] **Ask by pointing in the middle of a lesson** (the lasso exists), then carry on from the same step.
- [ ] **Remember what went wrong:** a missed step comes back as a quick question before the exam. Practice is demo only today.
- [ ] **Ask by voice.** Last: speech works differently on each browser and phone, so test that first.
- [ ] Ready-made shapes (circuits and the like), since the tutor cannot sketch freely.
- [ ] Compare Flash-Lite with a stronger model on the same real pages before choosing the model for hard ones.

## Release checks (2027-01-02)
- [ ] Add the accessibility check (`scripts/a11y.mjs`) to `npm run ready`. Only CI runs it, so 0.21.1 went out with CI red.

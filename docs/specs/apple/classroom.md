---
screen: Classroom
routes: /classroom, /classroom/timetable, /classroom/:subjectId
source: prototype/src/features/classroom/ (ClassroomPage, PasteNotice, ImportChat, InviteClassmates, SeenVia, TimetablePage, SubjectPage)
reviewed: 2026-12-14, demo build, 1440x810 / 390x844 / 1920x1080
evidence: screenshots in C:\Users\rishi\AppData\Local\Temp\claude\s\255819453165\scratchpad\classroom\ (filenames cited inline)
---

# Classroom: design spec

The Classroom answers one question: **"What did my class say that I need to act on?"** Notices are the job. Marks, notes coverage and the exam countdown already live on Today, Notes and each subject page, so here they are support. Today they lead. This spec flips that.

## Motion tokens (add to `styles/index.css` `:root`, reuse everywhere below)

| Token | Value | Use |
|---|---|---|
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` (exists) | everything that enters or settles |
| `--ease-in` | `cubic-bezier(0.4, 0, 1, 1)` | exits only |
| `--ease-std` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | press release, colour/border changes |
| `--t-press` | `90ms` | press-down scale |
| `--t-release` | `160ms` | release back to 1 |
| `--t-hover` | `120ms` | hover colour/border |
| `--t-appear` | `180ms` | `.anim-appear` (exists) |
| `--t-sheet` | `220ms` | `.anim-sheet` / `.anim-slide` (exist) |
| `--t-exit` | `140ms` | any exit, always shorter than its entry |
| `--t-count` | `240ms` | number ticks |

Shared press rule (new utility `.press`, apply to every `.btn`, chip, row link and grid cell):
`transition: transform var(--t-release) var(--ease-std), background-color var(--t-hover), border-color var(--t-hover), color var(--t-hover);` and `:active { transform: scale(0.97); transition-duration: var(--t-press); transition-timing-function: ease-out; }`. Rows wider than 400px press to `scale(0.99)`, not 0.97, so big cards do not lurch.

Shared focus rule: `:focus-visible { outline: 2px solid var(--verdigris); outline-offset: 2px; }` with no transition (focus must be instant). Never rely on `box-shadow` for focus inside an `overflow` container: it gets clipped (see problem 5).

Reduced motion (`prefers-reduced-motion: reduce`): all translate/scale/height animations become a 1ms opacity change (the existing pattern). Press scale is off. Colour transitions stay (they are not motion). Counters render the final number. The skeleton sweep stays off (exists). Indeterminate progress keeps moving as an opacity pulse (house rule: waiting must look alive).

No animation ever blocks input: entries use `animation-fill-mode: both` on opacity/translate only, never `pointer-events: none` during entry.

---

## 1. /classroom

### 1a. Structure (as it should be)

```
Page (max-w 1180, existing paddings)
|- Header                                    P1
|   |- h1 class label ("S5 CSE B")
|   |- subline: college · programme · term label from curriculum · N students
|   |- actions: [Timetable] (secondary)      -- "Import class chat" MOVES into the composer; "10 new notices" pill REMOVED
|- Now strip (one line, links to timetable)  P2   NEW
|- Main column (lg: 2/3)                     
|   |- Notices section  "From your class"    P1   MOVED to the top, was last
|   |   |- Composer (collapsed -> expanded)  P1   = today's "Paste a notice" tile, rebuilt
|   |   |   |- textarea / one-line field
|   |   |   |- "Try one" examples (only when empty and the student has never added a notice)
|   |   |   |- Preview card (right on lg, below on phone), Not-sure box, Add / Clear
|   |   |   |- "or import a chat export" text button -> ImportChatSheet
|   |   |- "New since <time>" divider       P1   NEW
|   |   |- Notice rows (5, then "Show all N")
|   |   |- Empty state
|- Side column (lg: 1/3)
|   |- Exam card (Series 2: N days, x/y solid, ticks, "Practise DAA M3")  P2  KEPT, slimmer
|   |- Subjects list                         P2   MERGED with the Notes tile and the marks chart
|   |   |- Subject row: code · name · teacher · mark · module chips (state tick + hatched if no notes)
|   |   |- "Also this semester" (disclosure, closed)
|   |- Invite classmates (REAL only)          P3   MOVED from above the grid to the side; collapses once copied
```

Removals / merges, with the reason:
- **Remove the 3-up tile row** (Series 1 marks / Notes / Series 2). It is a banned three-card grid and it pushes notices 4 screens down on phone (`phone-scroll-4.png`, notices start at y=2978px of a 3674px scroll). Marks per subject go into the subject row as `26/50` (the lowest is already flagged on the subject page). Notes coverage moves into the module chips: a chip with no notes gets the existing `.hatch` fill. The legend line "Each block is a module. Hatched means no notes yet." moves under the subject list.
- **Remove the "10 new notices" pill.** It is not a control, and the number is the total, not new (`room-1440.png`). Replace with the "New since" divider in the stream and an unread count in the section heading: "From your class · 3 new".
- **Move "Import class chat"** out of the header into the composer as a tertiary action. It is a way to add notices, so it belongs with adding notices. On phone it reads "Import a chat export (.txt or .zip)", because phones cannot drag and drop.
- **Merge the "Added: ..." line** (`paste-added-1440.png`): today it appears in the composer's left column while the card disappears into the hatched placeholder and the stream sits off-screen. Instead the card visibly moves into the stream (see 1b, "Add to class").
- **One teal per viewport.** Teal goes to "Add to class" while the composer has a card. At rest the exam card's "Practise DAA M3" is teal, because the composer has no live card then. Never show both teal at once: while a preview card exists, the Practise button drops to `btn-secondary`.

Priority order on phone (single column): Header, Now strip, Composer (collapsed), Stream, Exam card, Subjects, Invite.

### 1b. Per-element detail

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | Reduced motion |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Header **Timetable** btn | `btn-secondary`, 36px tall, 44px hit area via `::after` (exists) | bg `--rule`, 120ms | scale .97 90ms, release 160ms `--ease-std` | 2px verdigris outline, offset 2 | n/a | n/a | n/a | none (page chrome) | none | as left | no scale |
| **Now strip** (new) | one 40px row in `bg-sheet`, rounded-full: `Now · ML, until 10 am · Next DAA 10:00` in ink-2, codes in mono. Outside class hours: `No more classes today · Tomorrow starts 9:00 with DAA`. Weekend/holiday: `No classes today`. Hidden when there is no timetable | border `--ink-3`, chevron moves 2px right, 120ms | scale .99 | outline | n/a | `.skel` bar 40px x 60% width | n/a | `appear` 180ms with the header | n/a | 180ms `--ease-out` | opacity only |
| Now strip **progress hairline** | 2px bar under the text, width = % of the current period elapsed, `--ink-3` | n/a | n/a | n/a | n/a | n/a | n/a | grows from 0 to its value over 240ms `--ease-out` on mount | n/a | updates once a minute, `transition: width 600ms linear` | snaps to its value, no transition |
| **Composer field** (collapsed) | single-line 48px field, rounded-[18px], placeholder "Paste a notice from the class group, an email or a circular" | border `--ink-3` 120ms | n/a | border verdigris + `0 0 0 4px var(--verdigris-soft)` (exists, keep: this field is not inside an overflow box) | n/a | n/a | n/a | n/a | n/a | n/a | n/a |
| Composer field (expanded) | expands to `min-h-[9rem]` on focus, on paste, or when it has text. Collapses on blur only when empty | same | n/a | same | n/a | n/a | n/a | height 48px to 144px, 200ms `--ease-out` (use `interpolate-size: allow-keywords` with `height: auto`; fallback: explicit `max-height` transition) | collapse 140ms `--ease-in` | as left | instant height change |
| **Try one** chips | `h-7` pill, `border-rule`, `hit` 44px. Shown only while empty AND the student has added no notice before (remember in store `seenComposerExamples`) | border `--ink-3`, text ink, 120ms | scale .97 | outline (not box-shadow) | n/a | n/a | n/a | stagger `appear` 30ms apart, 180ms | fade 140ms `--ease-in` when the field gets text | as left | opacity only, no stagger |
| **Preview card** placeholder (empty) | lg only: hatched `bg-sunk` box, copy "The card this makes shows here: what it is, which subject, and when." Phone: not rendered (it wastes 144px of a short screen) | n/a | n/a | n/a | n/a | n/a | n/a | n/a | crossfades to the card, 140ms | as left | instant |
| **Preview card** | `bg-paper` card: kind chip, subject chip, module chip, title 16px, due line | n/a | n/a | n/a | n/a | n/a | n/a | `appear` 180ms on first parse. On later keystrokes the card does NOT re-animate: only changed chips crossfade (key chips by value, 120ms opacity) | 140ms fade + 4px drop | as left | opacity only |
| Preview **due line** | Sure: `Due Wed 16 Dec, 9:30 am` (date in ink, semibold). **Not sure: never print the guess as fact.** Show `When: not settled` in ink-3 until the student picks; the options live in the copper box. Fixes problem 3 | n/a | n/a | n/a | n/a | n/a | after a pick: date fades in, 120ms, then "You picked this date" in ink-3 | n/a | n/a | 120ms | instant |
| **Not-sure box** (copper, the only copper on the page) | `bg-copper-soft`, dot + "Not sure", doubts list, date option buttons, subject select | n/a | n/a | n/a | n/a | n/a | when every doubt is settled it collapses: height to 0 + fade, 200ms `--ease-out`, and a one-line "Settled" in ink-3 stays for 1.6s then fades | `appear` 180ms, 60ms after the card | see success | as left | instant collapse, "Settled" line still shows |
| Not-sure **date option** btn | `btn-secondary`, wraps text | bg `--rule` | scale .97 | outline | n/a | n/a | the picked one gets a check icon for the 200ms before the box collapses | n/a | n/a | press tokens | no scale |
| Not-sure **subject select** | `h-11` (44px; today it is h-9, under target), rounded-full | border `--ink-3` | n/a | outline | n/a | n/a | n/a | n/a | n/a | n/a | n/a |
| **Add to class** (primary, teal) | `btn-primary`. Label: `Add to class`, or `Add without a date` when no date | `--verdigris-ink` bg 120ms | scale .97 | outline | dashed border, transparent (exists). Helper text beside it: "Pick a date or subject above first" (name the actual missing thing, not "the question above") | n/a (local, instant) | **Success:** the preview card flies to the top of the stream: FLIP from the preview rect to the new first-row rect, 280ms `--ease-out`, then the row's background holds `--verdigris-soft` and fades to transparent over 1.2s. If the stream top is off-screen (phone), skip the flight: show the toast "Added to From your class · View" (existing toast system; View scrolls to the row) and the field collapses. The composer clears and collapses 200ms | n/a | card fades 140ms if FLIP is skipped | 280ms FLIP, 1.2s highlight fade | no flight: row appears with the soft highlight, still fades over 1.2s (a colour change, allowed) |
| **Clear** | `btn-tertiary` | ink | scale .97 | outline | hidden when the field is empty | n/a | Undo for 5s via toast "Cleared · Undo", because a long pasted circular is painful to lose | n/a | n/a | press tokens | no scale |
| **Import a chat export** (text button) | tertiary, `upload` icon 14px, below the field | ink | scale .97 | outline | n/a | n/a | n/a | n/a | n/a | press tokens | no scale |
| Section heading **From your class · 3 new** | h2 17px, "3 new" in ink-2 | n/a | n/a | n/a | n/a | n/a | the count ticks when a notice arrives, `--t-count` (see 1c) | n/a | n/a | 240ms | final number only |
| **New since divider** | 1px rule with centred label `New since you looked, 9:40 pm` (time in the student's locale and clock). Placed above the oldest unseen row. "Last seen" = stored when the stream section has been at least 50% visible for 2s (IntersectionObserver) | n/a | n/a | n/a | n/a | n/a | n/a | rendered static | fades 400ms after the student has scrolled past it once, next visit only | n/a | n/a |
| **Notice row** | `border-b`, source tag, sender, `ago`, subject link, body clamped to 4 lines. Unseen rows: 3px verdigris-soft left bar (not teal fill: teal is for actions) | bg `color-mix(in oklch, var(--ink) 3%, transparent)`, 120ms | n/a (row not clickable as a whole) | n/a | n/a | skeleton: 3 rows of `.skel` lines sized to the real row (12px meta, 2 x 14px body), never a spinner | n/a | first paint: rows `appear` staggered 30ms, max 5 rows staggered, the rest instant. New live row: height 0 to auto + `appear`, 200ms `--ease-out` | Remove: height to 0 + fade, 160ms `--ease-in`, toast "Removed · Undo" 5s | as left | opacity only |
| Row **body clamp** | `line-clamp-4` | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a |
| Row **Show more** (new, when clamped) | text button "More" in ink-2 after the clamp | ink | scale .97 | outline | n/a | n/a | expands in place, height 180ms `--ease-out` | n/a | n/a | 180ms | instant |
| Row **subject link** (`DAA`) | verdigris-ink text | underline | n/a | outline | n/a | n/a | n/a | n/a | n/a | n/a | n/a |
| Row **Looks right** | text button, verdigris-ink, `hit` | underline | scale .97 | outline | n/a | label "Saving" + opacity .6 while the request runs | Success: replaced by "You confirmed" + check, ink-3, crossfade 120ms; the "seen via N" count ticks up. Error: "Could not save · Try again" in ink (not copper), `role=alert` | n/a | n/a | 120ms | instant swap |
| Row **seen via N classmates** | dotted underline, ink-3 | ink | scale .97 | outline | hidden when N <= 1 (exists) | sheet shows 3 skeleton name rows (today it says "Loading.") | sheet error keeps its retry | sheet `anim-sheet` 220ms | sheet exit: translate 16px + fade, 140ms `--ease-in` (today there is no exit) | as left | opacity only |
| Row **Remove** (own cards) | text, ink-3, `hit` | ink | scale .97 | outline | n/a | n/a | row exit + Undo toast (above) | n/a | n/a | 160ms | opacity only |
| Row **Message** (brought in by) | existing MessageButton | existing | scale .97 | outline | n/a | n/a | n/a | n/a | n/a | press tokens | no scale |
| **Show all N / Show fewer** | full-width 44px (today `h-9` = 36px, too short), rounded-ctl | bg sunk | scale .99 | outline | n/a | n/a | on expand, the new rows `appear` staggered 20ms, max 10; on collapse, scroll so the button stays under the finger | n/a | n/a | 180ms | opacity only |
| **Stream empty state** | StateView compact: "Nothing from your class yet" / "When someone pastes a notice or imports the class chat, it lands here. You can be first." primary: none (the composer is right above it, so a button would duplicate it) | n/a | n/a | n/a | n/a | n/a | n/a | `appear` 180ms | n/a | 180ms | opacity |
| **Exam card** | slim: `Series 2` · big number `6` (44px) · `days left, from Sat 19 Dec` · `3/10 solid` · tick grid · button | n/a | n/a | n/a | n/a | n/a | n/a | the days number and `3` count up from 0 on the first visit of the day only (see 1c), 240ms | n/a | 240ms `--ease-out` | final numbers |
| Exam card **Practise DAA M3** | teal only when no preview card is live, else `btn-secondary` (swap colour over 120ms) | darker | scale .97 | outline | n/a | n/a | n/a | n/a | n/a | press tokens | no scale |
| **Subject row** (link) | `bg-paper` rounded-[18px]: `DAA · PCCST502` mono 12px, name clamp(1.1-1.25rem), `Dr. Joseph Thomas · Series 1 26/50 · 1 open doubt`; chevron | border `--ink-3`, name to verdigris-ink, chevron moves 2px right, 120ms | scale .99 | outline on the row link (offset 2) | n/a | skeleton: 5 rows of code + name + chip strip | n/a | rows `appear` staggered 30ms after the stream | n/a | as left | opacity only |
| Subject row **module chip** | `h-8` pill (44px hit via `.hit`), tick + `M3`. Hatched background when the module has no notes (merges the old Notes tile). Dashed + 75% opacity when outside the exam portion (exists) | border `--ink-3`, bg sheet | scale .97 | **outline, not ring; and the chip strip gets `padding: 4px; margin: -4px` so the outline is not clipped by `overflow-x-auto`** | n/a | n/a | n/a | none (parent row animates) | n/a | press tokens | no scale |
| **Also this semester** | `<details>` closed, summary "Also this semester · 3 more" 44px | ink | n/a | outline | n/a | n/a | n/a | content height 180ms `--ease-out` | 140ms | as left | instant |
| **Invite classmates** (REAL) | compact card in side column: heading, link in mono `bg-sunk`, Copy link (secondary here, the page already has its teal), Share (where `navigator.share` exists), WhatsApp | n/a | scale .97 on buttons | outline | n/a | `.skel` for the link line (today it renders nothing while loading, so the layout jumps) | Copy: icon morphs to check, label "Copied", 2.5s (exists), plus `aria-live` "Link copied". Error: "Could not load your class link · Try again", ink | `appear` 180ms | after the first successful copy, collapses next visit to one line "Invite link · Copy" | 180ms | opacity |
| **ImportChatSheet** | sheet (exists): right slide on lg, rise on phone | n/a | n/a | focus moves to the sheet title on open, returns to the trigger on close | n/a | while parsing a large .zip, determinate bar under the drop zone (bytes read / size); never a bare spinner | Done screen: big `3 notices added` counts up from 0, 240ms | `anim-sheet` 220ms, scrim fades 180ms | **add an exit**: translate 24px + fade 140ms `--ease-in`, scrim 140ms (today it unmounts instantly, `import-closed-1440.png`) | as left | opacity only |
| Sheet **drop zone** | dashed border. Phone copy: "Choose the exported .txt or .zip" (no "Drop") | n/a | n/a | outline on the choose button | busy: button disabled + "Reading" | see Loading | bad file: inline alert in **ink on `bg-sunk` with a rule border, not copper** (copper is reserved for "not sure") | n/a | n/a | n/a | n/a |
| Sheet **row checkbox** | 20px box inside a 44px label hit area | n/a | n/a | outline | n/a | n/a | the footer count "Add 3 to class stream" ticks, 240ms | n/a | n/a | 240ms | final number |
| Sheet **Add N to class stream** | teal (the sheet is modal: the one teal in view) | darker | scale .97 | outline | disabled at 0 ticked (exists) | n/a | moves to the Done screen, crossfade 180ms | n/a | n/a | 180ms | instant |

### 1c. Slice-of-life touches (ranked)

1. **"New since you looked, 9:40 pm" divider.** At 11 pm before an exam, the student opens the class to check one thing: did anything change? The divider answers that in one glance, without rereading ten notices. The clock and date format come from the device locale.
2. **The added notice flies into the stream.** The student sees where their notice went and believes it, without a "your notice was added" sentence they have to read.
3. **The Now strip: "Now · ML, until 10 am · Next DAA 10:00".** The thing a student checks most during the day, one line at the top, no tap needed. After the last class it says what tomorrow starts with, so the night-before student knows which notes to pack.
4. **Not-sure settles quietly.** When the last doubt is answered, the copper box folds away and a small "Settled" stays for 1.6s. That says "you are done here" without a modal.
5. **Undo on Clear and Remove (5s toast).** Pasting a long circular and losing it to a mis-tap at midnight is the kind of small cruelty that makes people stop using an app.
6. **Count-ups on the exam card, first visit of the day only.** `6 days` arriving from 0 over 240ms registers the number once. Later visits are static so it never becomes noise.
7. **Examples remember you.** The "Try one" chips show until the first real notice is added, then never again. A returning student gets a clean field.
8. **Exam-eve tone (24h before an exam in `nextExam()`).** The exam card heading becomes `Series 2 is tomorrow` and the subline `3 of 10 modules solid. One more round on DAA M3?`. Calm, factual, no exclamation marks, no streaks.
9. **Empty stream with a role.** "You can be first." turns an empty list into an invitation, not a failure.
10. **Copy link says "Copied" and the screen reader hears it.** Small, but invite links get copied in a hurry between classes.

### 1d. Responsive

- **Phone (<640):** single column in the priority order above. Composer starts collapsed at 48px. No preview placeholder until there is text, then the preview renders below the field. The header subline clamps to 2 lines with the student count dropped (it lives on the class sheet). Header action: Timetable only, so it fits on one row (today 3 controls wrap to 2 rows, `room-390.png`). Subject module chips scroll sideways with a 16px right fade mask so the overflow is visible. Sheets rise from the bottom (exists) and respect `env(safe-area-inset-bottom)`.
- **Laptop (1024-1439):** two columns, main 2fr / side 1fr. Composer field and preview side by side inside the main column only when main >= 720px, otherwise stacked. Side column is `position: sticky; top: 24px` when shorter than the viewport.
- **Big screen (>=1440):** keep `max-w-[1180px]` but anchor it left next to the class sidebar with a 48px gutter, not centred. Today at 1920 there is a 228px dead band between the sidebar and the content (`room-1920.png`). Stream body text max 68ch.

---

## 2. /classroom/timetable

### 2a. Structure

```
Crumbs (exists)                                   P3
Header: h1 Timetable · stamp "Last set by Rahul Menon on 4 Dec ..." · Segmented [Week | Edit my copy]   P1
Local-copy banner (exists, only when edited)      P2
Main (lg: 1fr / 340px)
|- Week grid tile                                 P1
|   |- Today column tint + "now" line             NEW
|   |- Cells (buttons)
|   |- Lunch row, legend "9 am to 4 pm. Hatched periods are free."
|- Side (lg) / below grid (phone)
|   |- Period detail                              MOVED: lg = top of side column; phone = bottom sheet
|   |- Your study blocks (+ Add a block form)
|   |- Same as another day (edit mode only)
```

Changes:
- Rename segment **"Change" to "Edit my copy"**. "Change" reads like it changes the class timetable; the banner later says it does not.
- **Clear the picked cell when switching to edit mode** (`setPicked(undefined)` on mode change). Today the inverted ML cell from view mode carries over and looks like a placed brush cell (`tt-edit-390.png`).
- **Period detail on phone becomes a bottom Sheet.** Today it renders under the grid, at the bottom of the screen, half under the tab bar (`tt-period-390.png`). On lg it moves into the side column, above study blocks, so it sits next to the cell instead of 300px below it.
- **Error banner uses ink, not copper-ink.** `TimetablePage.tsx:66` and the study-block error at `:485` use `text-copper-ink`; copper means "not sure" only.

### 2b. Per-element detail

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | Reduced motion |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **Segmented** Week / Edit my copy | existing pill segmented | inactive label to ink 120ms | scale .97 | outline | hidden when `editableBy === 'none'` (exists) | n/a | n/a | the thumb slides between options, 180ms `--ease-out` (`translate` on a single thumb element, not two backgrounds) | n/a | 180ms | thumb jumps |
| **Grid cell** (view) | `bg-paper` 44px+ tall, code in mono. Free = hatch | border `--ink-3`, 120ms | scale .97 | outline offset 1 (cells sit 3px apart, offset 2 would overlap the neighbour) | n/a | grid skeleton: same table with `.skel` cells | n/a | none on revisit; first visit: columns `appear` staggered 20ms left to right | n/a | press tokens | no stagger |
| Grid cell **selected** | inverted (`bg-ink text-paper`, exists) | n/a | n/a | outline | n/a | n/a | n/a | colour swap 120ms `--ease-std` | back 120ms | 120ms | colour only (allowed) |
| **Today column** | header in ink with dot (exists) + column tint `color-mix(in oklch, var(--ink) 4%, transparent)` behind its cells | n/a | n/a | n/a | n/a | n/a | n/a | static | n/a | n/a | n/a |
| **Now line** (new) | 2px `--ink` line across the today column at the current minute, with a 6px dot at its left end. Shown only during college hours on a class day. Times from the timetable, rendered in the student's clock format | n/a | n/a | n/a | n/a | n/a | n/a | fades in 180ms | n/a | position updates every 60s, `transition: top 600ms linear` | jumps, no transition |
| **Current period cell** | 1px `--ink` inset border on top of rest | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a |
| **Period detail** (lg) | card at the top of the side column: day · time mono, name, actions | n/a | n/a | focus moves to the card heading on open; Esc closes and returns focus to the cell | n/a | n/a | "Planned. It is in your study blocks." gets a check icon; the new block row in Your study blocks gets the 1.2s verdigris-soft highlight | `appear` 180ms; switching cells crossfades content 120ms without re-rising | fade + 4px drop, 140ms `--ease-in` | as left | opacity only |
| Period detail (phone) | `Sheet`, same content, title "Wed · 9 to 10 am" | n/a | n/a | sheet focus trap (exists in Sheet) | n/a | n/a | same | `anim-sheet` 220ms | 140ms `--ease-in` | as left | opacity |
| Detail **close** (lg) | 32px icon in a 44px hit area (exists) | ink | scale .97 | outline | n/a | n/a | n/a | n/a | n/a | press tokens | no scale |
| Detail **Plan 30 min here** (free / revisable period) | `btn-primary` (the only teal on the timetable) | darker | scale .97 | outline | n/a | label "Planning" + opacity .7 | error in ink with `role=alert` (today copper) | n/a | n/a | press tokens | no scale |
| **Edit brush chips** (radiogroup) | `hit` pills | border `--ink-3` | scale .97 | outline; arrow keys move selection (radiogroup semantics) | n/a | n/a | n/a | n/a | n/a | press tokens | no scale |
| Edit cell **placed** | cell takes the brush code; bg flashes `--sunk` to rest over 300ms so the student sees which cell changed | n/a | scale .97 | outline | n/a | n/a | n/a | n/a | n/a | 300ms `--ease-std` | colour only |
| **Local-copy banner** | exists (lock icon, "Your changes are only on your phone...", Reset) | n/a | n/a | outline on Reset | n/a | n/a | Reset: banner exits (height + fade 160ms), toast "Back to the class timetable" | `appear` (exists) | 160ms `--ease-in` | as left | opacity |
| **Same as another day** | edit mode only (exists); day toggles `h-8` + hit | ink | scale .97 | outline | Copy disabled until a target is picked | n/a | "Copied to Tue and Thu" status (exists), copied cells flash as above | `appear` 180ms | n/a | press tokens | colour only |
| **Study block row** | day/time mono, module, `30 min, until 9:30 pm` | bg 3% ink | n/a | n/a | n/a | 3 skeleton rows | Remove: row exits height + fade 160ms, toast "Removed · Undo" 5s | new row: height + `appear` 200ms + highlight 1.2s | 160ms `--ease-in` | as left | opacity |
| **+ Add a block** / form | secondary btn; form expands in place (exists `anim-appear`) | bg rule | scale .97 | focus moves to the Day select on open | Add disabled until module chosen | n/a | n/a | height 200ms `--ease-out` | collapse 140ms | as left | instant |

### 2c. Slice-of-life touches

1. **The now line.** The one thing a timetable cannot tell you on paper is where you are in the day. A thin line through today's column does it at a glance.
2. **Free period, one tap to plan.** Tapping a hatched cell offers "Plan 30 min of DAA M3 here" (the weakest exam-portion module), because a free period the night before an exam is revision time.
3. **Evening blocks default to the hour after the last one, or 9 pm.** Students revise at night. The form already defaults to 21:00; keep it, and remember the last used start time.
4. **"Tomorrow starts with DAA at 9:00"** when viewed after the last period. Pairs with the Now strip on /classroom.

### 2d. Responsive

- **Phone:** grid stays 5 columns (it fits at 390, `tt-390.png`). Period detail is a bottom sheet. Study blocks below the grid. Brush chips wrap (exists).
- **Laptop:** grid + 340px side column (exists). Detail at the top of the side column.
- **Big screen:** grid cells cap at 56px tall so the week does not stretch into towers; side column 380px.

---

## 3. /classroom/:subjectId

The subject page is in good shape (`subject-1440.png`): a "shaky module" call to action, resume card, readiness chart, margin. Keep its structure. Fix these:

| Element | Change | Motion |
|---|---|---|
| **Header pill "Series 2 in 6 days"** | not a control, so drop the pill shape: plain ink-2 text with the dot | n/a |
| **Shaky card + Practise 10 cards** (teal) | keep. It is the page's one teal; the margin's buttons stay secondary | press tokens |
| **Pick up where you left off** | add the time: "page 6 · last night" (relative, locale aware) | row hover: chevron 2px right, 120ms |
| **Readiness bars** (tap a module) | bars are buttons: focus outline, press .97. Bars grow from 0 on first visit of the day only, staggered 40ms, 240ms `--ease-out` | reduced: static |
| **Module sections** | when arriving with `#daa-m3`, the target section's heading gets the 1.2s verdigris-soft highlight so the student sees where they landed | colour only |
| **Margin (Dated/Kept/Doubts)** | switching modules: content crossfade 120ms keyed on module (exists `anim-appear` with `key`; shorten its rise to 4px so it does not jump each scroll-spy tick) | reduced: instant |
| **Ask the first question** | secondary (exists). On phone opens the ask sheet (exists) | press tokens |

---

## 4. Top 5 problems today (worst first)

1. **Notices, the job of this screen, come last.** On phone "From your class" starts 2978px down a 3674px scroll, after a marks chart, the notes tile, the exam card, the paste tile and all five subjects. The student checking "did anything change?" has to scroll four screens. Evidence: `room-390.png`, `phone-scroll-4.png`, `stream-1440.png` (it sits below the fold at 1440 too).
2. **A three-card dashboard row duplicates other screens and pushes everything down.** Series 1 marks, Notes coverage and Series 2 sit as three equal tiles: a banned pattern, and their data already lives on Today, Notes and each subject page. Evidence: `room-1440.png`, `room-1920.png`.
3. **A guessed date reads as a fact.** For "Lab record on 5/1" the preview prints **Due Tue 5 Jan 2027** in bold, while the copper box below asks whether it is 5 January or 1 May. The import sheet does the same. A student skimming at midnight sees the bold date and stops reading. Evidence: `paste-ambig-390.png`, `import-loaded-1440.png`.
4. **The header has a fake control and the result of adding is invisible.** "10 new notices" looks like a button, does nothing, and counts all notices, not new ones. After "Add to class" the card disappears into the empty placeholder, a small "Added:" line appears in the other column, and the stream where it went is off-screen. Evidence: `room-1440.png`, `room-390.png` (header wraps to 2 rows), `paste-added-1440.png`.
5. **Focus and selection state break in small places.** The keyboard focus ring on module chips is clipped by the chip strip's `overflow-x-auto` (`focus-1440.png`, M1). The timetable's selected cell from view mode carries into edit mode and looks like a placed cell (`tt-edit-390.png`). On phone the period detail opens below the grid, half hidden behind the tab bar (`tt-period-390.png`). Errors on the timetable and the import sheet are coloured copper, which the palette reserves for "not sure" (`TimetablePage.tsx:66, :485`, `ImportChat.tsx:184`). The sheet has no exit animation (`import-open-1440.png` then `import-closed-1440.png`: it vanishes in one frame).

## 5. Build order

1. Restructure /classroom (stream first, remove the 3-up row, merge marks and notes coverage into subject rows, remove the pill, move Import). Biggest win, mostly layout.
2. Not-sure due line fix in `PasteNotice.tsx` Preview and `ImportChat.tsx` CardLine.
3. Motion tokens + `.press` + focus outline utility; chip strip padding fix.
4. Add-to-class FLIP + highlight + toast fallback; Undo toasts.
5. Timetable: mode-switch reset, phone sheet, now line, copper-to-ink errors.
6. Slice-of-life: New-since divider (needs a `lastSeenStream` timestamp in the store), Now strip, exam-eve copy, count-ups.

Guardrails for every item: no country, timezone, date order or "semester" hard-coded outside curriculum data (the Now strip and divider use `Intl.DateTimeFormat` with the device locale; the term label comes from the curriculum); nothing scrapes a portal or asks for portal credentials (import stays a file the student exports and chooses).

# Home / Today: design spec

Route: `/today`. Source: `prototype/src/features/home/HomePage.tsx`, `ClassInviteCards.tsx`, `ShelfTile.tsx`,
`src/features/auth/FirstRunCard.tsx`, `src/features/reveal/Reveal.tsx` (DailyCard, NewNote, NewChip),
`src/shell/Shell.tsx` (`HomeSidebar`). Reviewed live on the demo build at 1440x810, 390x844 and 1920x1080,
in both the calm first week and "Show everything", 2026-12-13/14.

Evidence files (scratchpad, not in repo):
`C:\Users\rishi\AppData\Local\Temp\claude\s\255819453165\scratchpad\shots\home-*.png`

What Home is for: **one answer to "what do I do right now?", then how I stand, then what is coming.**
Today it answers that question four times, in four different tiles, about the same module.

---

## 0. Tokens this spec adds

Add to `:root` in `styles/index.css`, next to the existing `--ease-out`. Every number in this spec uses them.

```css
--dur-press: 90ms;    /* pointer down */
--dur-fast: 120ms;    /* hover, colour, small state flips */
--dur-base: 180ms;    /* appear, crossfade, reorder */
--dur-slow: 240ms;    /* bars growing, gauge filling, row settling */
--ease-out: cubic-bezier(0.22, 1, 0.36, 1);      /* exists: enters */
--ease-in: cubic-bezier(0.4, 0, 1, 1);           /* exits only */
--ease-settle: cubic-bezier(0.2, 0.8, 0.2, 1);   /* release after press; no overshoot */
--press-scale: 0.97;
```

One shared press rule, added to the `.btn` and `.press` component layer (apply `.press` to every tappable row/tile link):

```css
.btn, .press { transition: transform var(--dur-fast) var(--ease-settle), background-color var(--dur-fast) linear, color var(--dur-fast) linear; }
.btn:active:not(:disabled), .press:active { transform: scale(var(--press-scale)); transition-duration: var(--dur-press); transition-timing-function: ease-out; }
@media (prefers-reduced-motion: reduce) { .btn:active, .press:active { transform: none; } }
```

Rows that are wider than 480px use `scale(0.985)` instead (`.press-wide`), so a long row does not visibly shrink.

New keyframes (all on `translate`/`opacity`, never `transform`, per the comment already in index.css):

```css
@keyframes settle-down { from { opacity: 1; translate: 0 0; } 40% { opacity: 0; translate: 0 6px; } 41% { opacity: 0; translate: 0 -6px; } to { opacity: 1; translate: 0 0; } }
@keyframes crossfade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes bar-grow { from { scale: 1 0; } to { scale: 1 1; } }   /* transform-origin: bottom */
@keyframes halo { 0%,100% { box-shadow: 0 0 0 0 color-mix(in oklch, var(--ink) 35%, transparent); } 50% { box-shadow: 0 0 0 4px transparent; } }
```

Reduced motion: add `.anim-settle, .anim-xfade, .anim-bar` to the existing 1ms list. `.anim-halo` becomes
`animation: none` plus a static 2px ring (presence must still read as "live").

Colour rule this spec enforces (the screen breaks it today, see section 5):
- **teal (`--verdigris`) = the one primary action and keyboard focus. Nothing else.**
- **copper = "not sure" / shaky. Nothing else.**
- Everything that was teal for decoration (solid bars, Ready icon, Kept dot, live pill, "Try something new", Spark,
  goal arc, done tick) moves to the ink scale: fill `--ink-2` at 22% (`color-mix(in oklch, var(--ink-2) 22%, transparent)`),
  text `--ink`. Strong state = solid `--ink` with `--paper` text.

---

## 1. Structure

### 1.1 Target tree (priority in brackets: P1 must see without scrolling on a laptop, P2 first scroll, P3 lower)

```
HomeSidebar (lg+ only)                          [P3]
  header: "Your circle" + "who is around"        (replaces "Home / Your plan and your circle")
  Presence list, grouped: Your class / Beyond your college / Teachers
  (REAL, empty) one-line empty state + "Copy invite link" text button

Main column (max-w 1220, centred)
  A. Header                                      [P1]
     A1 Greeting (time-aware, first name)
     A2 Context line: weekday + date (locale) · class, college
     A3 Stat strip: exam countdown · due this week · studied this week   (inline, not floating cards)
     A4 Avatar link to Me (phone only, when Me tab is hidden)
  B. Interrupts (0..n, only when they apply, in this order)   [P1]
     B1 JoinRequestsCard
     B2 NewClassCard (invite)
     B3 FirstRunCard / NoSyllabusCard
  C. Next step (hero)                            [P1]  merges DailyCard + GuideTile + GoalTile
     C1 eyebrow: "For today" / "Exam tomorrow" / "Pick up where you left off"
     C2 title: one action ("Revise DAA Module 3")
     C3 reason, one sentence (the guide's line, serif italic)
     C4 primary button (the only teal fill on the page): "Start, 15 min"
     C5 secondary text buttons: "Something else" (was "Not today") · "Ask your class"
     C6 goal meter, inline at right: 15-minute ring, 40px, with "4 of 15 min"
  D. Main grid
     D1 Read next (ShelfTile)                    [P2] wide
     D2 Coming up                                [P2] narrow
     D3 How ready you are (readiness + selected-module footer absorbs Focus) [P2] wide
     D4 Today (classes)                          [P2] narrow
     D5 Asked you                                [P3] wide
     D6 Your subjects (calm week only, until first practice) [P2]
```

### 1.2 Remove, merge, move

| Today | Change | Why |
|---|---|---|
| `GuideTile` + `DailyCard` | **Merge into C (Next step).** DailyCard fills it in the calm week; the guide's pencil note fills it after. | Both answer "what now". Two teal buttons on one screen. |
| `GoalTile` (semicircle gauge, full tile) | **Merge into C6** as a 40px ring. Delete the tile. | A 330px-tall tile for one number that is 0% most of the day. The 0% state renders a teal blob (round cap on a zero dash). |
| `FocusTile` | **Delete.** Its Right / Tried / Kept trio moves into D3's selected-module footer. The 24-tick bar is dropped. | Same module as the guide, the selected bar, and the circle line. "Each fact appears once" (the file's own header comment) is broken. |
| Stat "Ready 53%" | **Move** into D3's header as `53% of Series 2 portion`. | It is the readiness chart's own summary. |
| Stat cards (4 boxed cards) | **Become an inline strip** (A3): three label/value pairs separated by hairlines, no boxes, no icons. | One card alone floats mid-header in calm mode (`grid-cols-4` with one child). Icons in tinted circles add colour noise. |
| `CircleTile` "Your circle" half | **Delete from main.** The sidebar already lists who is studying. On phone (no sidebar) a single line goes into the Next step: "Fathima and 2 others are on DAA M3 now · Join". | Shown twice on laptop. |
| `CircleTile` "Asked you" half | **Becomes D5 "Asked you"** on its own. | It is the only part of that tile that asks the student to act. |
| Sidebar header "Home / Your plan and your circle" and the lone "Home" row | **Delete both.** Header becomes "Your circle". | The rail already says Home, and a one-item nav list is not navigation. |
| Sidebar people rows (`div` with `hover:bg-paper`) | **Make them buttons** that open the person's profile sheet (or a message), or drop the hover fill. | Hover promises a click that does nothing (home-sidebar-hover.png). |
| ComingUp "done" rows | Done rows **sink to the bottom** of the list and collapse after the day ends. | Today a ticked item stays at the top with an empty ring and a strike-through (home-comingup-after.png). |

### 1.3 Grid

- `lg` (1024+): 2 columns `minmax(0,1.65fr) minmax(0,1fr)`. Rows: C spans 2. D1 | D2. D3 | D4. D5 spans 2.
- `min-[1366px]`: same 2 columns. **Do not go to 3**: 3 columns is what produced the orphan "Coming up" with empty space beside it at 1440 and 1920 (home-calm-lap.png, home-calm-big.png).
- When a narrow tile is missing (calm week), its wide neighbour spans 2. Rule: a row never has an empty cell. Implement as `col-span-2` when `!t.comingUp` etc. (the code already does this for Subjects; extend it to D1/D3/D5).
- Phone order: A, B, C, D2 Coming up, D4 Today, D1 Read next, D3 Readiness, D6 Subjects, D5 Asked you.

---

## 2. Per-element detail

Shorthand: **P** = `.btn`/`.press` press rule from section 0 (scale 0.97 on down, 90ms ease-out; release 120ms `--ease-settle`).
Focus everywhere = the global 2px teal outline, offset 2px (already in index.css); do not override it.
"RM" = reduced-motion fallback.

### A. Header

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | RM |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A1 Greeting `h1` | 36px/30px phone, `--ink`, tracking -0.025em | - | - | - | - | skeleton bar 60% width, 36px tall | - | `appear` (6px rise) | - | 180ms `--ease-out`, delay 0 | 1ms |
| A2 Context line | 14px `--ink-2`. Date from `Intl.DateTimeFormat(undefined,{weekday:'long',day:'numeric',month:'long'})` | - | - | - | - | skeleton bar 40% | - | `appear` with A1 | - | same as A1 | 1ms |
| A3 Stat strip item (exam / due / studied), each a `Link` (exam -> /classroom#exam, due -> /classroom, studied -> /me#activity) | label 13px `--ink-2`, value 22px semibold `--ink`, sub 12px `--ink-3`; hairline `--rule` between items | value colour unchanged; label `--ink`; 1px underline under the label | P (`.press`) | outline | - | value shows a 3-char skeleton chip, not "-" | Studied error: sub reads "could not load", value "-" | values **count up** from 0 on first view of the day (see 3.4) | - | count-up 400ms `--ease-out`, starts 120ms after A1 | final number shown at once |
| A3 exam item, exam is tomorrow | value "Tomorrow", sub "Series 2 starts" | as above | P | outline | - | - | - | - | - | - | - |
| A4 Avatar link (phone) | 34px avatar, top-right, 44px hit | ring `--rule` 2px | P | outline | - | grey circle | - | crossfade-in | - | 120ms | 1ms |

### B. Interrupt cards

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | RM |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B card container (all three) | `rounded-tile bg-sheet border-rule`, p-5/6 | - | - | - | - | not shown until data is ready (no layout jump: reserve nothing, they appear above C and push it, so they enter **before** C's first paint or not at all on this visit) | - | `appear` | **height collapse**: opacity 1->0 (120ms `--ease-in`), then height -> 0 and margin -> 0 (180ms `--ease-in`) so C slides up instead of jumping | 120ms + 180ms | instant remove |
| B2 "Copy link" (primary) | teal fill, "Copy link" | `bg-verdigris-ink` | P | outline | - | - | label crossfades to check + "Copied" for 2.5s, then back. `aria-live="polite"` announces "Link copied". Clipboard error falls back to `prompt` (exists) | - | - | 120ms crossfade | instant swap |
| B2 "Share on WhatsApp" | secondary | `bg-rule` | P | outline | - | - | - | - | - | - | - |
| B2 "Hide this" | tertiary text | `--ink` | P | outline | - | - | card exits (above); a toast "Hidden. The link is in Classroom any time." 4s with Undo | - | card exit | see container | instant |
| B1 "Let in" / "Not now" | primary / tertiary | as buttons | P | outline | both disabled while busy: "Let in" shows a 14px spinner-free **progress dot row** (3 dots, `cell-wait`) | `busy` | success: row exits with height collapse, then a one-line "Anu is in." for 3s in its place. Error: `role=alert` line under the row in `--bad-ink` | - | row collapse | 120 + 180ms | instant |
| B3 "Add a PDF" | primary teal | `bg-verdigris-ink` | P | outline | - | - | opens Share sheet (`anim-sheet`) | - | - | - | - |
| B3 "Or paste a notice" | text | `--ink` | P | outline | - | - | - | - | - | - | - |

Only one teal fill may be visible at once. If B2 or B3 is showing, C4 becomes `btn-secondary` until the card is gone.

### C. Next step (hero)

Layout: `rounded-tile bg-sheet border-rule p-6`, two columns on `lg` (`1fr auto`): text + actions left, goal ring right.
On phone the ring sits right of C1, 32px.

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | RM |
|---|---|---|---|---|---|---|---|---|---|---|---|
| C1 eyebrow | 13px semibold `--ink-2` | - | - | - | - | skeleton 80px | - | with card | - | - | - |
| C2 title | 22px semibold `--ink` (19px phone) | - | - | - | - | skeleton 70% | - | with card | crossfade on swap | 180ms | instant |
| C3 reason | `font-read` italic 16.5px `--ink`, max-w-read | - | - | - | - | skeleton two lines | - | with card | crossfade on swap | 180ms | instant |
| C4 "Start, 15 min" | the page's only `btn-primary`, min-w 180px, h-11 (44px) | `bg-verdigris-ink` | P | outline | - | after click, label "Opening..." for the route change; never disables if route is instant | - | with card | - | - | - |
| C5a "Something else" (was "Not today") | tertiary text | `--ink` | P | outline | after 2 presses today: hidden; C shows the rest note instead | - | **Every press swaps the suggestion visibly**: C2+C3 crossfade out 120ms `--ease-in`, in 180ms `--ease-out`; a 13px line under C5 reads "Here is something lighter." (1st) / "Rest counts too. Back tomorrow." (2nd, C4 becomes "Done for today", secondary). Fix: `pencilNote` must return a different module on `notToday === 1` (today it changes nothing until 2, store.ts:312) | - | - | 120 out + 180 in | instant swap |
| C5b "Ask your class" | tertiary | `--ink` | P | outline | - | - | opens Ask sheet (`anim-sheet`, slide from right on lg, rise on phone, 220ms) | - | sheet exit: reverse, 180ms `--ease-in` (add `.anim-sheet-out`) | 220 / 180 | 1ms |
| C6 goal ring | 40px ring, 4px stroke; track `--sunk`; arc `--ink`; centre "4" 13px mono; label under "of 15 min" 12px `--ink-3`. **At 0, draw no arc** (`strokeDasharray` with `L*pct` and `strokeLinecap` set to `butt` when pct === 0) | tooltip "Practice today" | - | - | - | ring track only, no number | goal met: arc completes, centre swaps to a check (`anim-stamp` 120ms), label "Done for today" | arc draws from 0 to value on first view (`stroke-dashoffset`) | - | 240ms `--ease-out` | static at value |
| C phone presence line | 13px `--ink-2`: "Fathima and 2 others are on DAA M3 now", avatars 20px stacked with 2px `--sheet` ring, "Join" text button | "Join" `--ink` | P | outline | - | hidden | - | `appear`, delay 60ms after card | - | 180ms | 1ms |
| C card | - | - | - | - | - | **skeleton matching this exact layout** (eyebrow, title, 2 lines, 44px pill, ring) | load error: card shows "Could not work out today's step." + "Try again" text button; the rest of Home still renders | `appear` first in the stagger (3.6) | - | 180ms | 1ms |

### D1. Read next (ShelfTile)

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | RM |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Row link (whole row) | number 13px mono `--ink-3`; module 15px semibold; pages mono 12.5px `--ink-2`; role chip outline `--rule`; title 13px `--ink-3` truncated; reason 13.5px `--ink-2` | row bg `color-mix(in oklch, var(--ink) 4%, transparent)`, radius 14px, title -> `--ink-2`, a chevron fades in at right (opacity 0->1, translate -4px->0) | `.press-wide` | outline on row, radius 14px | - | 3 skeleton rows: 12px number, 40% line, 70% line | - | rows `appear`, 30ms stagger, max 3 | - | 120ms hover; 180ms appear | no chevron slide, opacity only |
| "Try something new" chip | **neutral**: border `--rule`, text `--ink-2`, dotted underline. Not teal | - | - | - | - | - | - | - | - | - | - |
| "Use my practice too" | `btn-secondary` h-9 (44px hit via `::after`) | `bg-rule` | P | outline | while saving: label "Saving..." | - | success: footer collapses (height 180ms `--ease-in`), toast "Read next now uses your practice. Change it in Me." Error: inline `role=alert` "Could not save. Try again." and the switch rolls back | - | collapse | 180ms | instant |
| "All notes" | text 13px `--ink-2` | `--ink` | P | outline | - | - | - | - | - | - | - |

### D2. Coming up

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | RM |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Row | border `--rule`, radius 16px; DaysRing 40px; title 14px 2-line clamp; meta 12px `--ink-3` | border `--ink-3` | - (the row itself is not a link; add one to the source message if it exists, else no hover) | - | - | 3 skeleton rows with ring circle | - | `appear`, 30ms stagger | - | 120ms | 1ms |
| DaysRing | arc `--ink-2`, label mono 12px days left. Due today: label "today", arc full. Overdue (-1): arc `--bad`, label "late" | - | - | - | - | grey track | on done: arc animates to full in `--ink` and the number crossfades to a 14px check (no empty ring, no teal) | arc draws on first view | - | 240ms `--ease-out` | static |
| Done toggle (32px drawn, 44px hit) | outline `--rule`, check `--ink-3` | border `--ink-3`, check `--ink` | P, scale 0.92 (small control) | outline | - | - | **done**: fill `--ink`, check `--paper` (not teal), title to `--ink-3` with strike-through drawn left-to-right (`background-size` 0->100%, 180ms); after 600ms the row **settles to the bottom** (`settle-down` 240ms, FLIP the others up 180ms `--ease-out`); a toast "Marked done. Undo" 4s. **undo**: reverse, row returns to its date position | - | - | 180 + 600 hold + 240 | no strike animation, no reorder delay: row moves at once |
| "All" | text | `--ink` | P | outline | - | - | - | - | - | - | - |
| Empty | StateView compact: "Nothing due this week." body "When someone in your class pastes a deadline, it lands here." primary "Paste a notice" (secondary style, since C owns teal) | - | - | - | - | - | - | `appear` | - | 180ms | 1ms |

### D3. How ready you are

Header: title + `53% of Series 2 portion` (moved from A3) + Segmented.

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | RM |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Segmented ("Series 2 portion" / "All modules") | track `--paper` border `--rule`; active pill `--ink` on `--paper` text | inactive -> `--ink` | P on the pill | outline per segment | - | - | - | - | active pill **slides** between segments (one absolutely positioned thumb, `translate` + width, 180ms `--ease-out`), labels crossfade colour 120ms | 180ms | thumb jumps |
| Bar (button) | track hatch on `--sunk`, radius 14px. Fill: solid = ink 22% mix, text `--ink`; shaky = `--copper-soft`, text `--copper-ink`; due = dashed `--ink-3` border; untouched = no fill. **0% bars show no label inside the hatch**; label sits under as "0" mono `--ink-3` | fill +6% lightness (`color-mix` toward `--ink` 8%); cursor pointer; tooltip with module name after 400ms | `.press` scaleY 0.98 from bottom | outline | - | 10 skeleton bars at varied heights 30-70% | - | **bars grow** from the baseline on first view and on scope change: `bar-grow`, 240ms `--ease-out`, 15ms stagger left to right, capped at 300ms total | on scope change, old bars fade 90ms then new ones grow | 240ms + stagger | bars appear at final height |
| Selected bar | outline 2px `--ink` around the bar, fill unchanged, code label below bold `--ink`. **Not a solid white bar** (it was the loudest thing on the page, home-all-lap-full.png) | - | - | - | - | - | - | outline fades in | - | 120ms | instant |
| Double-click on bar | keep (navigates to module) and add the same action to Enter key when a bar is focused | - | - | - | - | - | - | - | - | - | - |
| Selected-module footer | left: `DAA M3` mono + name. middle: Right 43% · Tried 7 · Kept 3 (13px `--ink-2`, values 15px `--ink`). right: "Practise" (secondary) + "Open module" (text) | - | P | outline | - | - | - | content crossfades when selection changes | - | 120ms | instant |
| Legend line | "Right answers per module. 3 not sure yet. Tap a bar." "3 not sure yet" in `--copper-ink` (copper = not sure, so say it) | - | - | - | - | - | - | - | - | - | - |

### D4. Today (classes)

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | RM |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Summary line | "5 classes left." / "Classes are over for today." / "No classes today. Tomorrow starts with DAA at 9." | - | - | - | - | skeleton | - | - | - | - | - |
| Class row | time mono 12px `--ink-3` (times via `Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'})`, not hard-coded am/pm); code mono semibold; name `--ink-2` | - | - | - | - | 5 skeleton rows | - | - | - | - | - |
| Current row | bg `--ink`, text `--paper`, "now" tag; a 2px progress line along the bottom of the row showing how far through the period we are, updated every 60s | - | - | - | - | - | - | progress line width transitions 240ms linear | - | - | width jumps |
| Past row | `--ink-3` | - | - | - | - | - | - | when a period ends while the page is open, row fades to `--ink-3` over 240ms and "now" moves down with `appear` | - | 240ms | instant |
| Free period link "Free · revise DAA M3" | text `--ink`, underline on hover. **Not teal** | underline | P | outline | - | - | - | - | - | - | - |
| "Week" | text | `--ink` | P | outline | - | - | - | - | - | - | - |
| Empty (no timetable) | StateView compact, primary "Set the timetable" as secondary style | - | - | - | - | - | - | `appear` | - | - | - |
| Tile height | when there are no classes, the tile shrinks to content; it no longer stretches to match D3 (`self-start`). | | | | | | | | | | |

### D5. Asked you

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | RM |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Question card | border `--rule`, radius 16px; avatar 24px, name, module mono; question 14px | border `--ink-3` | - | - | - | 2 skeleton cards | - | `appear`, 30ms stagger | - | 120ms | 1ms |
| "Answer" | text button 13px `--ink-2`, 44px hit | `--ink` | P | outline | - | - | opens the composer: card height animates open (grid-rows 0fr->1fr, 180ms `--ease-out`), textarea focused | - | - | 180ms | instant |
| Textarea | `bg-paper border-rule` radius 10px, placeholder "Explain it the way you would to a friend" | - | - | border `--verdigris` + outline | - | - | under 4 chars: Send stays enabled; pressing it shows a 12px hint "A bit more, so it helps." (no silent no-op, which is what happens today) | - | - | - | - |
| "Send answer" | primary is reserved for C, so **secondary** (`btn-secondary`) here | `bg-rule` | P | outline | while sending: "Sending..." | - | success: composer collapses (180ms `--ease-in`), line "Sent to Arjun. If it helps, it is kept on DAA M2." with `anim-stamp` check; count in heading counts down 2 -> 1. Error: inline alert, text kept | - | collapse | 180ms | instant |
| "Cancel" | tertiary | `--ink` | P | outline | - | - | collapses, text discarded only if empty; if not empty, keep it as a draft in sessionStorage | - | - | 180ms | instant |
| Heading | "Asked you · 2" | - | - | - | - | - | at 0: "Nobody is waiting on you." and the tile collapses to one line | - | - | - | - |

### D6. Your subjects (calm week)

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | RM |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Subject link | border `--rule` radius 16px; code mono; name 14px; "4 modules" `--ink-3` | bg `color-mix(in oklch, var(--ink) 4%, transparent)`; chevron fades in | `.press` | outline | - | 5 skeleton rows | - | `appear`, 30ms stagger | when the student first practises, the tile leaves with height collapse on the **next** visit (never while they are looking at it) | 120ms / 180ms | instant |

### Sidebar (HomeSidebar)

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | RM |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Header | "Your circle" 17px, sub "Who is around now" 12px `--ink-3` | - | - | - | - | - | - | - | - | - | - |
| Group toggle (Your class / Beyond / Teachers) | 13px `--ink-2` with chevron | `--ink` | P | outline | - | - | - | - | content height animates (grid-rows), chevron rotates 90deg | 180ms `--ease-out` | instant |
| Person row (button) | avatar 32px + status dot; name 13.5px; line 12px | bg `--paper` | `.press` | outline | - | 4 skeleton rows | - | - | - | 120ms | - |
| Status dot | studying: `--ink` with `anim-halo` (2.4s, ease-in-out, infinite; the only looping animation on the page); online `--c-3`; away = `--ink-3` hollow ring (was `--copper`; copper is "not sure" only); offline = `--rule` | - | - | - | - | - | - | - | - | 2.4s loop | static 2px ring |
| Studying minutes ("DAA M3 · 40 min") | updates each minute | - | - | - | - | - | - | number crossfades 120ms | - | - | instant |
| REAL empty | "Classmates show up here once they join." + "Copy invite link" text button (same handler as B2) | `--ink` | P | outline | - | - | "Copied" for 2.5s | - | - | 120ms | instant |

---

## 3. Slice-of-life touches

Ranked by how much they help a student the night before an exam.

1. **Exam-eve mode.** When `daysUntil(exam) <= 1`, C1 reads "Exam tomorrow" (or "Exam today"), C picks the shakiest module *in the portion*, A3 exam value reads "Tomorrow", and D1 shows only portion pages. Why: the night before, nothing else on Home matters, and the student should not have to filter it themselves.
2. **Pick up where you left off.** If a file was opened in the last 24h and not finished, C1 becomes "Pick up where you left off" and C4 "Continue, page 7" (deep link `?page=`). Stored locally (`lastRead` in the store), never sent. Why: at 11pm the cost of finding your place again is what makes people quit.
3. **"Something else" always does something.** First press swaps to a lighter task with "Here is something lighter."; second shows "Rest counts too. Back tomorrow." Why: today the button silently does nothing on the first press, which reads as broken exactly when the student is tired.
4. **Late-night greeting that respects sleep.** 00:00-04:59: "Still up, Anjali?" with A2 adding "15 minutes, then sleep counts as revision." 05:00-11:59 morning, 12:00-16:59 afternoon, 17:00-23:59 evening. Uses the device clock only. Why: it notices them without nagging, and pushes a short session over an all-nighter.
5. **Done feels done.** Ticking a deadline fills the ring, draws the strike, then the row settles to the bottom with Undo. Meeting the 15-minute goal stamps a check into C6 and C1 reads "Done for today". Why: a visible "that's handled" lowers exam-week anxiety more than any chart.
6. **Numbers that count up, once a day.** A3 values count from 0 over 400ms on the first visit of the day only (`sessionStorage` key `home-counted-YYYY-MM-DD` built from the local date). Never on back-navigation. Why: it marks a new day; repeated every visit it would slow the scan.
7. **Monday is a fresh start, not a zero.** When studied this week is 0, value "-" and sub "New week" instead of "0h 0m" (home-focus-tab.png shows "0h 0m"). Why: a zero on Monday morning reads as failure.
8. **Skeletons that match the real layout.** Replace the shell's "Opening your class" StateView on `/today` with `HomeSkeleton`: A1/A2 bars, 3 stat chips, C card shape with ring, two tile shapes. Uses `.skel` (already static under reduced motion). Why: the page does not jump when it fills in, so the eye lands where the button will be.
9. **The current class shows its progress.** A thin line under the "now" row shows how far through the period we are. Why: a student in a free period can see whether there is time for one Read next item.
10. **Answer confirmations name the person.** "Sent to Arjun." instead of "Sent." Why: helping a classmate is the social reward; say who got it.
11. **Drafts survive.** An unsent answer in D5 is kept in sessionStorage if the student taps away. Why: half-written explanations are the most annoying thing to lose.

Nothing here adds a step, blocks input, or plays sound.

---

## 4. Responsive

| | Phone (< 640, e.g. 390x844) | Laptop (1024-1919, e.g. 1440x810) | Big screen (1920+, and the existing zoom at 2200/3000) |
|---|---|---|---|
| Sidebar | hidden; presence collapses to one line in C | 272px, "Your circle" | 272px |
| Header | greeting 30px; A3 becomes a horizontal 3-up strip, values 20px, no wrap; avatar top-right | greeting 36px left, A3 right-aligned on the same baseline (`xl:grid-cols-[1fr_auto]`, items `end`) | same as laptop, max-w 1220 |
| C | full width; ring 32px beside eyebrow; C4 full width h-12; C5 two text buttons on one row | two columns, ring 40px right | same; C width stays capped at 1220 so line length holds |
| Grid | single column, order in 1.3; each tile p-5 | 2 columns 1.65fr / 1fr | 2 columns; the extra width goes to margins, not a third column |
| D3 bars | horizontal scroll with snap on groups (`scroll-snap-type: x proximity`), fade masks at edges, module labels "3" not "M3" | full width | full width; bars max-w 56px each |
| Touch | every control's hit >= 44px (`.hit` / `.btn::after` exist; check DaysRing toggle, chips, Segmented, sidebar rows) | same | same |
| Hover-only affordances | none; chevrons hidden; tooltips replaced by `aria-label` | shown | shown |
| Fold target | C4 visible without scrolling at 390x844 | C, D1 top and D2 top visible at 1440x810 | everything to the end of D3/D4 visible at 1920x1080 |

---

## 5. Top 5 problems today (worst first)

1. **No single next step; the same module repeats five times.** DAA M3 is the selected readiness bar, the guide ("Revise DAA Module 3"), the Focus module tile, the circle line ("on DAA M3"), and Read next #3. Three tiles each offer their own "start" (Start 15 min, Practise, Join them). On phone the page is about 4.4 screens tall with ten tiles. Evidence: `home-all-lap-full.png`, `home-all-ph-full.png`.
2. **Colour discipline is broken.** Teal appears on solid readiness bars, the Ready stat icon, the "live" pill, the Kept dot, "Try something new", the Spark, the goal arc and the done tick, so the real primary button ("Start, 15 min") does not stand out. Copper appears on the exam stat icon and the "Right" dot, not just on "shaky". The selected bar is a solid white column, the loudest object on the screen. Evidence: `home-all-lap-full.png`, `home-focus-tab.png`.
3. **Actions that give no feedback or wrong feedback.** "Not today" changes nothing on the first press (`pencilNote` only reacts at `notToday >= 2`, `src/data/store.ts:312`): `home-guide-before.png` vs `home-guide-after-nottoday.png` are identical. Ticking a deadline jumps instantly to an empty teal ring with the row left at the top: `home-comingup-after.png`. The 0% goal gauge draws a teal blob from the round line cap: `home-all-lap-full.png`. "Send answer" with under 4 characters silently does nothing. Nothing on the page animates in on state change except the cards' 180ms appear.
4. **Calm-week layout leaves orphans and holes.** A single stat card floats in the middle of the header (`grid-cols-4` with one child): `home-calm-lap.png`. "Coming up" sits alone with two empty columns beside it at 1440 and 1920: `home-calm-lap-full.png`, `home-calm-big.png`. The Today tile stretches to its row and is mostly empty: `home-calm-big.png`.
5. **Sidebar duplication, false affordances, and hard-coded locale.** The sidebar header says "Home" and its only nav row is "Home", both already on the rail. Who is studying shows in the sidebar *and* in the Your circle tile. Person rows highlight on hover but are plain `div`s that do nothing: `home-sidebar-hover.png`. Dates use `format(..., 'EEEE d MMMM')` with English names in day-month order, and `fmtTime` hard-codes "am/pm", which breaks universal scope: `home-calm-lap.png` ("Sunday 13 December"), `home-focus-tab.png` ("11:15 am").

---

## 6. Build checklist (in order)

1. Tokens + `.press` + new keyframes + reduced-motion list (section 0).
2. Intl dates/times in A2, A3 and D4. Remove `'EEEE d MMMM'` and the am/pm in `fmtTime` for this screen.
3. Colour pass: swap every decorative teal/copper listed in 1.2 and section 2 to the ink scale.
4. Restructure: build C (merge DailyCard, GuideTile, GoalTile); delete FocusTile and the Circle half; move Ready into D3; turn A3 into an inline strip; set up the 2-column grid with the no-empty-cell rule.
5. Fix feedback: `pencilNote` swaps on first "Something else"; done-row settle + Undo; 0% ring draws nothing; short-answer hint.
6. Sidebar: new header, drop the Home row, rows become buttons, status-dot colours, halo.
7. HomeSkeleton on `/today`.
8. Slice-of-life items 1-11.
9. Verify: screenshot 390x844, 1440x810, 1920x1080 in calm and show-all; run with `reducedMotion: 'reduce'` and check that nothing moves except the static presence ring; tab through the page and confirm one teal fill per screen.

# Peerhall Apple-grade system: motion, components, conflicts, build plan

Lead-designer synthesis of the eight screen specs in this folder (`landing-signin`, `join-start-class`, `home-today`, `notes-library`, `reader`, `search-practice`, `classroom`, `me-settings`). Where this file and a screen spec disagree, **this file wins**. Specs stay the source for per-element detail (structure tree, element state tables, slice-of-life, responsive). Nothing here is committed or built yet.

Universal rules every batch inherits (all eight specs already agree):
- Teal (`--verdigris`) = the one primary action per view, plus keyboard focus. Nothing else.
- Copper = "not sure" / shaky. Nothing else. Errors use `--bad` / `--bad-ink` plus a glyph.
- Right/wrong/done are told by ink weight, glyph and label, never by hue alone.
- No overshoot, no bounce, no shake. Exits are faster than entries. Input is never blocked by motion.
- No hard-coded country, timezone, date order, 12/24h clock, "semester", "KTU" or `en-IN` outside curriculum data. Use `Intl` with the device locale.
- Targets >= 44px, text >= 4.5:1, nothing under 12px. No portal passwords, no scraping.

---

## 1. Motion system (one set of tokens)

Eight specs invented five overlapping token sets (`--dur-*`, `--t-*`, `--ease-soft`, `--ease-std`, `--ease-press`). Collapse to this one. Add to `:root` in `styles/index.css`. Old names are deleted, not aliased.

### Durations

| Token | Value | Used for |
|---|---|---|
| `--dur-press` | 90ms | pointer-down scale |
| `--dur-release` | 160ms | scale back on release, switch thumb, toast and tray exits that are not sheets |
| `--dur-fast` | 120ms | hover/colour/border/focus-halo, small state flips, step and element exits that sit inside a card |
| `--dur-base` | 180ms | appear (fade + 6px rise), crossfade, menus, toasts, segmented thumb, row insert, stagger item |
| `--dur-step` | 220ms | wizard step enter, sheet-up / slide-in, height reveal |
| `--dur-slow` | 240ms | bar/arc/progress fill, height morph, row collapse, check-draw, FLIP reflow |
| `--dur-count` | 400ms | number count-up (one value for every screen) |
| `--dur-stamp` | 120ms | existing `stamp-land`, no overshoot |

Exit rule: every exit is `--dur-fast` (120ms) for in-card things and `--dur-release` (160ms) for sheets, menus and cards leaving a grid. Never the entry duration.

Reserved long values (not tokens, each used once): 60s resend underline, 6s undo window, 900ms `cell-wait` pulse, 1.6s skeleton sweep, 2.4s presence halo, 700ms spinner, hero demo typing (50ms per char). These are real time or ambient life, not UI transitions.

### Easings

| Token | Value | Used for |
|---|---|---|
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` (exists) | every entry and settle |
| `--ease-settle` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | press release, height morph, sliding selection indicator, switch thumb |
| `--ease-in` | `cubic-bezier(0.4, 0, 1, 1)` | every exit |
| (literal) `ease-out` | | press-down only |

### Distances and scales

| Token | Value |
|---|---|
| `--rise` | 6px (appear), 4px (error/clear/small), 8px (list row-in, page change) |
| `--slide-x` | 12px (step enter, anim-card), 8px (step exit) |
| `--press-scale` | 0.97 default; 0.985 for any surface wider than 400px (rows, cards, tiles, drop zone, stage tiles) |
| `--stagger` | 30ms per item, at most 5 items (150ms total); reorders cap at 300ms |

### Mapping of every spec's ad-hoc value

| Spec value | Becomes |
|---|---|
| landing `--dur-step` 220, `--dur-height` 240, `--dur-exit` 140 | `--dur-step`, `--dur-slow`, `--dur-fast` (120) |
| join `--dur-ui` 180, `--dur-count` 600, 160ms row, 200ms height reveal, 240 progress | `--dur-base`, `--dur-count` (400), `--dur-base` (stagger row), `--dur-step`, `--dur-slow` |
| home `--dur-slow` 240, 600ms-hold-then-240 settle, 400 count-up | `--dur-slow`, hold 600 stays as a literal delay, `--dur-count` |
| notes `--dur-fast` 140, `--dur-exit` 160, `--dur-layout` 200, 6000 undo | `--dur-fast` (120), `--dur-release`, `--dur-step`, 6s undo |
| reader `--t-quick` 140, `--t-base` 200, `--t-sheet` 240, 8s undo | `--dur-fast`, `--dur-step`, `--dur-slow`, 6s undo |
| search `--t-*` 90/120/180/240, 200 anim-card, 320 count-up | `--dur-press/fast/base/slow`, `--dur-step`, `--dur-count` |
| classroom `--t-hover` 120, `--t-sheet` 220, `--t-exit` 140, `--t-count` 240, 280 FLIP, 600ms now line | `--dur-fast`, `--dur-step`, `--dur-fast`, `--dur-count`, `--dur-slow` (FLIP), now line is a 60s step update with a `--dur-slow` ease, not a 600ms ramp |
| me `--ease-soft`, `--dur-release` 160, sheet 220, 240 tick, 400 count-up | `--ease-settle`, same, same, `--dur-slow`, `--dur-count` |

### Shared rules

- **Press** (one utility, `.press`, applied inside `.btn`, `.hit`, rows, chips, tiles, switches, segmented options): `transition: transform var(--dur-release) var(--ease-settle), background-color var(--dur-fast) linear, color var(--dur-fast) linear, border-color var(--dur-fast) linear;` and `:active { transform: scale(var(--press-scale)); transition-duration: var(--dur-press); transition-timing-function: ease-out; }`. Today the stylesheet has zero `:active` rules.
- **Hover** only under `@media (hover: hover) and (pointer: fine)`. Use a single Tailwind variant `hoverable:`; a bare `hover:` is banned (it sticks on touch, join-start-class c-36/c-40/d-45).
- **Focus** is instant (no transition). Keyboard focus ring is the `:focus-visible` 2px verdigris outline, offset 2px, on everything except text fields. Text fields use border `--verdigris` plus a 3px `--verdigris-soft` halo and `outline: none`, so there is never a doubled ring. Never rely on `box-shadow` focus inside an `overflow` container (classroom chip strip clipped it); give the strip padding instead.
- **Reduced motion** (`prefers-reduced-motion: reduce`), one block, one rule: translate, scale, height and stagger collapse to a plain opacity change capped at `--dur-fast`; press scale off, replaced by a background step (`--sunk` to `--rule`, or `brightness(0.92)`); count-ups render the final value; view transitions off. **Real progress and waiting keep moving**: spinner becomes a 1.2s opacity pulse, `.anim-cell-wait`, upload/reading cells, the resend underline, the "Last checked" dot, the undo countdown (as text). The presence halo becomes a static 2px ring. Every new `.anim-*` class goes into the existing 1ms block on the day it is added; a test greps that every `@keyframes` name appears in the reduced-motion block or in an explicit keep-alive allowlist.
- **Count-up** (`--dur-count`, integer steps, rAF): only on the first visit of the day (device local date in `localStorage`), never on back-navigation, never above 999 (show directly). Exceptions: none. Live numbers that change because of a real action (pages placed, header counts after add/delete) tick on every change.
- **Never block input**: entries use opacity/translate only, never `pointer-events: none` during entry. The outgoing wizard step gets `inert` for its 120ms exit only. Nothing waits for `animationend`; the only deliberate waits are feedback holds listed in section 2 (success check 240ms, stage-tile 150ms).

---

## 2. Shared components (specified once)

Each is built once in `src/ui/` and the screens swap to it. States are the full set; a screen may not add its own variant.

### Button (`.btn`, `.btn-primary`, `.btn-secondary`, `.btn-tertiary`, `.btn-danger`)
- Height 44px everywhere (kill the 36px "Accept and continue", name/code primaries, practice summary pair). Equal heights when two sit side by side.
- Rest / hover (fine pointer only: primary `verdigris-ink`, secondary `rule`, tertiary underline fades in at 3px offset) / press (`--press-scale`) / focus-visible (outline) / disabled (primary: keep the dashed outline "not yet" look; secondary 50% opacity; both `aria-disabled` plus a visible reason in the helper line, not a tooltip).
- Loading: 14px ring spinner at the left (2px currentColor, 30% track, 700ms linear) and a verb label ("Joining", "Sending the code"); `min-width` locked at rest so the label swap never resizes it. Reduced motion: opacity pulse.
- Success: spinner swaps to a drawn check for 240ms, then the route changes (Join, Start, code verified, file placed). Error: no shake; the error line appears and the button returns to rest.
- One `.btn-primary` per view/state. A test counts `.btn-primary` per sheet result.
- `.btn-danger` (from me-settings): `bg-bad-soft text-bad-ink`, hover mixes `--bad` 28%; used for Delete account, Delete everything, Block, Sign out everywhere, permanent file delete. Never teal. Safe option ("Keep my account", "Cancel") gets initial focus.

### Text field
Rest `rule` border / hover `ink-3` / focus verdigris border + halo / error `--bad` border + `aria-invalid` + `aria-describedby` to the error line, cleared on next keystroke / disabled 50%. In-flight query shows a 14px spinner inside the right edge (replaces "Searching" paragraphs). Clear button (28px visual, 44px hit) when non-empty. Multi-line fields (search question paste) auto-grow to 4 lines, `--ease-settle`. No native Chrome validation bubble: `noValidate` plus our own error line.

### Error line and field helper
Error: `--bad-ink`, 13px/500, 14px "!" glyph, `role="alert"`, enters opacity + 4px drop `--dur-base`, exit `--dur-fast`. Helper (12.5px ink-3): height `0fr -> 1fr` plus opacity `--dur-step`, so buttons below slide instead of jumping. "Too short" style errors never show before first blur or submit.

### Sheet and modal (`<Sheet>`)
One component, three presentations: phone bottom sheet (safe-area padding, max 92dvh scroll, `sheet-up` `--dur-step`), laptop right pane (`slide-in` `--dur-step`), centred modal for consent only (scale .98 -> 1 + fade `--dur-step` in, `--dur-fast` out, top-anchored at `calc(15dvh / var(--zoom))` so it never re-centres). Every sheet has an exit (`--dur-release`, `--ease-in`, translate 24px or fade); the Import and Add-file sheets lack one today. Always: focus moves in on open (first field or safe action), Tab is trapped, Escape closes unless the sheet is a legal gate with no "Not now", focus returns to the trigger, background `inert`, scrim `--dur-base`. Destructive sheets use `.btn-danger` and put the safe action first in focus order.

### Menu / popover
Pointer fine: popover (opacity + scale .98 + 4px, `--dur-base` in, `--dur-fast` out). Pointer coarse: the same items as an action sheet via `<Sheet>`. Row min-height 44 on touch. Keyboard hints (`F`, `Ctrl+Z`) only on fine pointers. Items never wrap ("Present full screen" must fit).

### Toast and undo
Bottom-centre on every size (notes toast sat off-centre), above the phone tab bar and composer, `role="status"`, enters `--dur-base`, exits `--dur-fast`. Text names the object ("Hid CN Module 2 slides"). **One undo window for the whole app: `UNDO_MS = 6000`** (notes/classroom/reader disagreed on 5, 6, 8). 2px time bar, linear; pauses on hover or focus; `Ctrl/Cmd+Z` undoes the most recent; under reduced motion the bar becomes text "Undo, 6s". Copy never says "cannot be undone" while an undo exists. Success receipts (no undo): same toast, 3s, with a drawn tick ("Saved peerhall-my-data.json, 24 KB").

### Skeleton and loading
Skeletons are the real layout's boxes (same heights) with `.skel` bars; skeleton to content is an in-place crossfade (both stacked in one grid cell), so nothing jumps. Sweep 1.6s linear; static under reduced motion. Skeleton colours come from the file/surface colour so there is no white flash on dark decks (reader). Never a bare "Opening..." line. Zoom or page-count readouts say "Fit" until measured. Indeterminate waits use `.anim-cell-wait` and keep moving.

### Chip / segmented / tile
Chip: 44px hit (`.hit`), 12px+ text. Selected = `--sheet` bg, 1.5px `--ink` border and a 16px check glyph (never teal; fixes the "hovered looks more chosen" bug). Segmented control: a sliding thumb, `--dur-base` `--ease-settle`. Option rows (combobox, stage tiles): active-descendant = `--sunk` bg plus 2px ink-2 inset left bar. Confidence/status dots and bars use the ink scale (`--ink-2` at 22% fill, solid `--ink` for strong); teal only for the primary action.

### Row / card (tappable)
`.press` with 0.985 when wide. Hover bg `--sunk` under fine pointer only. New items "appear" with the stagger rule on first paint only (first 9 cards, 20ms each in the notes grid), never on every filter keystroke unless the result set changes identity. Leaving a card: opacity + scale .96 `--dur-release`, then grid reflow via View Transitions `--dur-step`; the empty state appears only after the exit finishes (160ms), not instantly.

### Empty state
Three lines: what this is, why it is empty, the one next step as a button or link. Hopeful wording ("yet", "You can be first."). Appears with `anim-appear`. Examples ship only until the user has done the thing once (classroom "Try one"). Offer a real route ("Ask your class", "Open Classroom"), never a dead end.

### Presence, status and "alive" indicators
Dot + word, never colour alone. "Studying" halo 2.4s (the one ambient loop), "Last checked N seconds ago" with a 6px pulse dot that keeps moving under reduced motion.

### Success beat
One shape for "it worked": a 14-16px check drawn over `--dur-slow`, held 240ms before the route changes (landing "You're in." holds 400ms because it replaces a whole step, and is the one allowed exception). Colour is `--ink` on `--paper`/`--sheet`; the `Live` stamp is the only verdigris-soft success surface, and it is a first-run milestone.

### Count-up, progress strip, ring
Progress strip: 4px segments, current fills with `scaleX` `--dur-slow`. Rings/arcs draw with `stroke-dashoffset`; a 0% ring draws nothing (no round-cap blob). Bars grow from the baseline, 15ms stagger, 300ms cap.

### Navigation shell
Phone tab bar always shows the Notebook tab as active on `/messages*`, `/help`, `/me*` and is hidden only inside a chat thread. Sidebar rows are buttons or are not hoverable. Rail owns "Home"; the sidebar does not repeat it.

---

## 3. Conflicts between specs and the call

| # | Conflict | Decision and why |
|---|---|---|
| 1 | **Duration token names and values** (140 vs 120 for fast; 200 vs 180/220 base/sheet; 140 vs 160 exit; 320/400/600/240 count-up). | Section 1 set. Fewer values means one rhythm; 120/180/220/240 are the values most specs already used. |
| 2 | **Undo window**: notes 6s, classroom 5s, reader 8s. | 6s everywhere. Long enough for a 1am thumb, short enough that "Undo" is not stale. Placement edits in the reader are cheap to redo, so 8s is not earned. |
| 3 | **Success colour**: join says progress segments and the slip border turn teal on success; landing/search/reader say teal is for the primary action only. | Ink for the check and progress; verdigris only on the single `Live` stamp. Keeps "teal = the next thing to press". |
| 4 | **Focus ring**: join removes the outline and uses border + halo; classroom keeps a global outline with offset. | Both, by element type (section 1 Focus rule): outline everywhere except text fields. |
| 5 | **Error colour**: classroom, me and join use copper in places; join/landing say `--bad`. | `--bad`/`--bad-ink` for errors; held/unsure items (held messages, guessed dates, low-confidence pages) are neutral ink with a label, copper only where the meaning is "not sure". Held messages therefore go neutral (me-settings), but the guessed-date "Due ?" stays copper (classroom). |
| 6 | **"Not today" vs "Something else"** (home) and **"All KTU"/"Series 2"** labels (notes, classroom). | "Something else" wins (Not today reads as a refusal). Labels come from the curriculum/term record; no literals. |
| 7 | **Where Practise lives**: search-practice puts the primary button in the shaky TopicCard; home-today has three tiles each with their own start button. | Home gets one hero action; the TopicCard Practise button is the same destination and the same copy ("Practise 3 cards"). One start button per view means the home hero and the search TopicCard are the only two entry points, and both pass `state.from` so Back returns. |
| 8 | **Pick up where you left off**: appears in landing (sign-in method), join (wizard draft), home (continue page 7), notes (file row), reader (page pill), search (2 cards left). | One store key `resume` (device-only `localStorage`, never tokens) read by Home first; Notes row and Reader pill read the same record. Home shows exactly one resume line, priority: unfinished practice, then last opened file, then wizard draft. |
| 9 | **Member/stat counts**: join 600ms count-up, others 240/400. | `--dur-count` 400, first-visit-of-day only (join runs once per class view). |
| 10 | **Hover cards on press scale**: 0.985 on rows over 480 (home), over 400 (classroom), over any big surface (notes, join). | `--press-scale` 0.985 for any surface wider than 400px. |
| 11 | **Greeting**: landing adds a time-based greeting; home adds a late-night line; me adds "Short session tonight?". | One helper `timeOfDay()` (device clock, hours only) with one late-night window 23:00 to 04:59; landing, home and me share the vocabulary, but only home and me show a name. Never stacked: if home shows its greeting, me shows only the exam context line. |
| 12 | **Date format**: landing/classroom/home/me each fix it differently. | `formatDate/formatTime(Intl, device locale)` helpers in one module, used by every screen. The 12-hour `h:mm a` and `EEEE d MMMM` literals are removed. |
| 13 | **Guessed vs confirmed dates**: classroom wants the due line to hide the guess; import sheet shows it. | Both: a guessed date prints as "Due 5 Jan or 1 May?" in copper until answered, then "Due Tue 5 Jan" in ink. |
| 14 | **Landing search**: landing removes it when signed out but keeps it in the demo build (`!auth`). | Same code path: shown only when it can actually search. Anything else is the decorative demo, `aria-hidden`. |
| 15 | **Tab bar hide**: me-settings hides it in chat; home/classroom keep it. | Hidden only in a chat thread (composer must own the bottom). Every other route keeps it. |

---

## 4. Build plan

Every proposed change across the eight specs, deduplicated and ranked by student value / effort, in five batches. Each batch is one feature-team run (plan, flow, debug, per the Peerhall rule) and ends with `npm run ready` plus screenshots at 390x844, 1440x810, 1920x1080 with and without `reducedMotion`. Effort: S under a day, M a day or two, L longer.

### Batch 1: First-run flow (landing, sign-in, join/start class, home) plus shared foundation. Effort L.
Why first: it is the only path every student walks once, and the foundation unlocks all other batches.
1. Foundation: section 1 tokens, `.press`, `hoverable:` variant, focus rule, reduced-motion block plus keyframe guard test, `.btn` 44px, `.btn-danger`, loading spinner, success check, error line, field helper, Sheet focus management, toast/undo shell, skeleton primitive. (S-M)
2. Shell bug: `tabOf()` maps `/messages*`, `/help`, `/me*` to Notebook; Notebook tab shown whenever reachable; tab bar hidden in a chat thread. (S, highest value per effort)
3. Landing: consent modal takes focus and traps it, Escape closes when "Not now" exists, top-anchored, scale in; card aligned start and sticky; one subtitle per step; trust line under every step; invite collapsed; remove dead search when signed out; native validation bubble replaced; hero demo filled frame first and paused when the card has focus; affiliation line from curriculum (S-M)
4. Sign-in feedback: pressed states, "You're in." beat, paste-anything code, tab title and refocus on return, welcome-back with last method, resend underline countdown, provider mail shortcut, domain did-you-mean, under-18 door, time-aware greeting. (M)
5. Join/start class: the Doorway shell anchored to top (no column jump), step transitions with `inert` exit, progress strip kept on detours, live class slip (laptop) and SlipLine (phone), hoverable-only hover, ink-selected stage tiles, errors with glyph and `aria-describedby`, 44px buttons, honest no-code copy, region note without IANA id, duplicate invite sign-in line removed, bad-link screen with inline code, skeleton ClassCard, success check then `Live` stamp, paste-WhatsApp code extraction, wizard draft in `sessionStorage`, night-aware Requested copy, "Last checked" line. (L)
6. Home: one hero (merge DailyCard, GuideTile, GoalTile; delete FocusTile and the circle half), 2-column grid with no empty cells, teal/copper to ink pass, `pencilNote` swaps on first "Something else", done-row settle with Undo, 0% ring fix, short-answer hint, sidebar header and rows fixed, `HomeSkeleton`, Intl dates/times, exam-eve mode, resume pill, late-night greeting, Monday "New week". (L)

### Batch 2: The daily loop (search, practice, classroom). Effort L.
1. Search to practice bridge: TopicCard "Practise N cards" primary, Pyq practise links, `state.from` return. (S, top value)
2. Practice result states by ink/glyph/label (copper only for guessing/skips), per-card summary with return days, equal buttons, top-anchored layout, placeholder tile removed, keyboard rhythm. (M)
3. Search quality: dedupe snippets, whole-word marks, suggestion threshold, typo honesty line, auto-grow field, real indexing progress, scope shown once (sidebar list, ScopeRow hidden at lg), recent searches with forget, empty state with next step. (M)
4. Classroom restructure: stream first, remove the three-up dashboard row, marks/notes coverage merged into subject rows, dead "10 new notices" pill removed, Import moved, guessed-date fix, error colour to `--bad`, chip strip padding fix, sheet exit, add-to-class FLIP plus highlight plus phone toast with View, Undo for Clear/Remove, "New since you looked" divider, Now strip, timetable now line and mode-switch reset, phone period sheet. (L)

### Batch 3: Notes and reader. Effort L.
1. Delete/hide honesty: copy, exit before empty, counts exclude pending, centred named toast, Ctrl/Cmd+Z, pause on hover. (S, high value)
2. Notes structure: All files above Just came in; Mine reordered with storage/cleanup as a disclosure; merge pills; phone subject strip, module sheet, one tag per card, menu as action sheet. (M)
3. Add a file sheet: drop zone and paste, name field from the file title, one primary after upload, subject sanity check ("looks like CN, not DAA"), who-can-see thank-you, sheet exit. (M)
4. Reader fixes: undo on every placement change, "Fixed by you" replaces the percentage, topic named in strip tooltip, "Wrong topic?" excludes current topic and shows module names, skeleton/Fit readout, teal-to-ink pass, Review row "Checked" collapse, "Mark all checked" demoted with undo, phone header two Ask buttons merged, Fix chips 44px, resume pill. (M)
5. Cards: Save icon + stamp, byline, new-since dots, skeletons, universal labels, 12px floor. (S-M)

### Batch 4: Me, messages, help. Effort M.
1. `/me` regrouping (Account list, Settings, Data, Sign out, jump list), Sign out everywhere as a Sheet, danger styling for Delete account, Block, Delete everything. (M)
2. Messages craft: thread anchored to composer, day separators, grouped runs, Intl clock, composer resets after send, send states, held messages neutral, Report on demand, per-chat drafts. (M)
3. Help: remove "[to be added]" placeholder and class sidebar, `?about=` preselect, reference number on send. (S)
4. Receipts: download names the file, switch "Not saved. Try again.", demo name uses what was typed, empty inbox points to Classroom, offline storage row. (S)

### Batch 5: Slice-of-life and polish sweep. Effort M.
Everything ranked lowest value/effort that no earlier batch absorbed: count-ups, last-view memory in notes, exam-gap nudge, shaky nudge with count, "Last time: 3 of 7 right", recent-search forget, exam-eve copy in classroom, presence halo and sidebar progress line, `Intl` audit across all screens, 12px floor audit, copy pass through the `human-voice` skill, a contrast audit including `--ph` (raise to `oklch(0.66 0.008 70)` in dark mode), and a repo-wide test that no `en-IN`, "KTU" or `h:mm a` literal exists outside curriculum data.

---

## 5. What the swarm missed

Screens with no spec: **404 / unknown route**, **invalid or expired session** (what a returning student sees mid-use), **Terms and Privacy pages** (linked from the card footer), **Present full screen mode** (reader mentions it, no structure), **`/classroom/:subjectId`** (a stub in classroom.md), **teacher / verified-teacher view** (moderation and ranked answers exist in product memory), **notifications** (what interrupts a student at 1am and what must not), **install / PWA**, **share target** (receiving a PDF from the OS share sheet is the best upload path on a phone).

States nobody specified: **offline** (global banner, which actions queue, which are read-only; notes work offline per me-settings but nothing else says so), **partial failure** (upload half done, sync conflict), **a very slow connection** (skeleton to timeout to retry), **first-run empty Today** the moment a class is joined (what the home looks like before any notes exist), **account deletion in-flight and recovery**, **session on a shared hostel laptop** (sign out clears recents and drafts), **text size and zoom 200%** beyond the existing `--zoom` token, **RTL and long-name locales**, **dark vs light** (specs assume dark), **keyboard-only walk of every flow** and **screen-reader announcements** for count-ups, toasts and the live slip (needs one `aria-live` policy: toasts polite, errors assertive, count-ups silent).

Elements missed: a global **loading bar for route changes**, a consistent **avatar/initials** component (appears on home, messages, classroom, join), **relative-time component** ("2 hours ago" must be locale-aware and ticking), **keyboard shortcut sheet** (`?`), and a single **"time until exam"** source used by home, classroom, me and the reader nudge so they cannot disagree.

Recommendation: spec the first-run empty Today, offline, and 404 inside Batch 1 (they are first-run adjacent); the rest go to a Batch 6 discovery pass after the alpha gates in `docs/READINESS.md` pass.

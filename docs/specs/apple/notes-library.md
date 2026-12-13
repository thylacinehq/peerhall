# Notes library + upload: Apple-craft spec

Screen: `/notes` (Class, Mine, Saved), the Notes sidebar, file cards and their menu, delete and hide with undo, and the "Add a file" sheet.
Source today: `src/features/notes/NotesPage.tsx` (Library, FileCard, ArrivalsTile, ThinTile, sidebar), `LibraryViews.tsx`, `FileActions.tsx`, `TagChips.tsx`, `src/features/legal/ShareFileSheet.tsx`, `src/ui/Sheet.tsx`, `src/styles/index.css`.
Evidence: screenshots taken 2026-12-13 on the demo build at 1440x810 (`nl-lap-*`), 390x844 (`nl-phone-*`) and 1920x1080 (`nl-big-*`).

Rules that still apply: dark palette as it is. Teal (`--verdigris`) is for the one primary action and nothing else, and copper only means "not sure". Fonts stay Manrope, Newsreader and JetBrains Mono. No bounce, no purple-blue gradients. Touch targets are at least 44px, text contrast at least 4.5:1, and no text under 12px. Nothing hard-codes a country, timezone, date order or the word "semester". Peerhall never scrapes portals and never asks for a portal password.

---

## 0. Motion tokens (add to `:root` in `styles/index.css`)

| Token | Value | Use |
|---|---|---|
| `--dur-press` | 90ms | scale down on press |
| `--dur-fast` | 140ms | hover colour, chevrons, small state flips |
| `--dur-base` | 180ms | appear, menus, toasts, segmented thumb |
| `--dur-sheet` | 220ms | sheets in |
| `--dur-exit` | 160ms | anything leaving (exits are quicker than entries) |
| `--dur-layout` | 200ms | grid reflow after a card leaves or comes back |
| `--ease-out` | cubic-bezier(0.22, 1, 0.36, 1) | already there; all entries |
| `--ease-in` | cubic-bezier(0.4, 0, 1, 1) | exits |
| `--ease-settle` | cubic-bezier(0.2, 0.8, 0.2, 1) | release after press; settles with no overshoot |

**Press, everywhere.** Every `.btn`, `.hit` chip, card link and tree row gets `transition: transform var(--dur-press) var(--ease-out)` and, on `:active`, `transform: scale(0.97)`. Big surfaces (file cards, drop zone) use `0.985`. On release it springs back over 160ms with `--ease-settle`. Put it in `.btn` and in a new `.press` utility.

**Reduced motion** (`prefers-reduced-motion: reduce`):
- Translations and scales are removed; any fade drops to 1ms.
- Press scale is off. The press shows as a background step instead (`--sunk` to `--rule`).
- Real progress keeps moving: upload cells, reading cells, the undo countdown (shown as text, see 2.16).
- View-transition reflow is off: `::view-transition-group(*) { animation: none }`.

Nothing here blocks input. No animation runs longer than 240ms except real progress and the 6-second undo window.

---

## 1. Structure

Priority: P1 is the reason the screen exists. P2 supports it. P3 is housekeeping.

```
Notes route
├─ Sidebar (lg and up only, 272px)                                    P1
│  ├─ Header: "Notes" + "Placed on the {syllabus.name}"               P3
│  ├─ Where to look: Your class / Your college / All {university.short}  P1 (radiogroup)
│  └─ Syllabus tree: All files, subject > module > topic, page counts P1
│       └─ NEW: exam-portion marker on modules in the portion,
│               hatched count for modules with no pages               (replaces the Series 2 tile)
├─ Main column (max 78rem)
│  ├─ Header row
│  │  ├─ Title "Notes" + one status line                               P2
│  │  │    "9 files · 190 pages · 14 forwarded copies merged"  (the pill is MERGED into this line)
│  │  └─ "Add a file" (btn-secondary, upload icon)                     P2
│  ├─ Search launcher (full width, 44px)                               P1
│  ├─ Controls row (one row)
│  │  ├─ View: Class | Mine | Saved (segmented, sliding thumb)         P1
│  │  └─ <lg only: "Where: Your class" menu button (replaces the 2nd segmented)  P1
│  ├─ <lg only: Subject chip strip (DAA CN ML AI MC), opens module sheet  P1 (NEW)
│  ├─ NEW: Pick up where you left off (one row, only if something was opened)  P1
│  ├─ CLASS view
│  │  ├─ Narrow chip "DAA M1 ×" when a node/topic is picked            P1
│  │  ├─ Past questions (only when a topic is picked)                   P2
│  │  ├─ All files grid (MOVED above Just came in)                      P1
│  │  ├─ Just came in (compact: 3 rows, "Show all n" expands)           P2
│  │  └─ <lg only: exam-gap banner, one line + Ask the class           P2 (replaces the tile)
│  ├─ MINE view
│  │  ├─ Files I added (FIRST)                                          P1
│  │  ├─ Hidden (only if any)                                           P3
│  │  └─ "Storage and tidying" disclosure, closed by default             P3
│  │       └─ Storage meters · Cleanup · Close the {period.name}
│  └─ SAVED view
│     └─ Saved grid (+ "n saved files are in a wider circle" line)      P1
├─ Undo toast (portal, one at a time)                                   P1
└─ Sheets (portal): Add a file · Delete confirm · Rename · Module picker (phone)
```

**What changes and why**
1. **Remove the "Series 2 portion" tile** (ThinTile). The tree already shows a page count per module, and "-" where there are none, so the tile repeats it in a second visual language. Put an `exam` marker (a 6px copper-free ink ring) on modules in `syl.examPortion`. Draw a hatched count chip where a portion module has 0 pages. On phone, where the tree is not shown, put one banner line under the grid: "DAA M4, CN M4 and 4 more have no notes in your class" with [Look wider] and [Ask the class]. Label it with `syl.examPortionLabel` and never the literal "Series 2".
2. **All files first, Just came in second.** The library is the job; the intake is news. Just came in shrinks to 3 rows with "Show all 4" (it expands in place over 200ms, a height and opacity reveal).
3. **Merge the "14 forwarded copies merged" pill into the status line.** Today it looks like a second button beside "Share a file" (nl-lap-01-class.png).
4. **Rename "Share a file" to "Add a file"** so it matches the sheet title. Today the button says one thing and the sheet another.
5. **Phone gets subject browsing.** Add a horizontal chip strip of subject codes. Tapping one opens a bottom sheet with its modules and topics, the same rows as the tree. Delete the copy "Pick a module or topic in the tree" on screens where there is no tree.
6. **On phone, one segmented control, not two stacked.** The circle choice becomes a menu button: "Where: Your class ▾" opens an action sheet with the three circles.
7. **Mine puts your files first.** Storage, Cleanup and Close the term go into a closed disclosure at the bottom (nl-lap-13-mine.png pushes the files below the fold).
8. **Universal labels.** Take "KTU", "KTU 2024 syllabus", "Series 2", "term" and `toLocaleDateString('en-IN')` from curriculum data and the browser locale: `syl.university.short`, `syl.name`, `syl.examPortionLabel`, `syl.periodName`, and `toLocaleDateString(undefined, …)`.
9. **No 11px text.** The "Only on this device" and "from {college}" pills, tree counts and topic times-asked go to 12px.

---

## 2. Per-element detail

Columns: **Rest · Hover · Press · Focus · Disabled · Loading · Success / Error · Enter · Exit · Timing · Reduced motion**. "Press std" means scale 0.97 over 90ms ease-out, released over 160ms with `--ease-settle`. "Focus std" means a 2px `--verdigris` ring with 2px offset, `:focus-visible` only.

### 2.1 Header and search

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / Error | Enter | Exit | Timing | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Status line | 13px ink-2. Numbers in mono. | - | - | - | - | Skeleton bar 14px x 22ch | When a file is added or deleted, the counts tick to the new value (see 3.6) | appear | - | 180ms | numbers swap at once |
| "Add a file" btn-secondary | sunk fill, upload icon 15px | fill to `--rule`, 140ms | Press std | Focus std | - | - | - | - | - | - | press = fill step |
| Search launcher (44px pill) | sheet fill, rule border, placeholder "Search every page, or paste a question", plus a `/` key hint on the right (lg only, 12px mono ink-3) | border to ink-3, 140ms | - | border to verdigris plus Focus std. The hint becomes "Enter to search" | - | - | - | - | - | - | same |

Search behaviour: typing still hands off to `/search?in=…&q=…`, but with the typed text kept and focus landing in the Search page's field (no lost keystroke). Paste hands off the same way. The `/` key from anywhere on `/notes` focuses the field.

### 2.2 Controls

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / Error | Enter | Exit | Timing | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| View segmented (Class/Mine/Saved) | paper track. The selected one has an ink thumb with paper text. Each tab 28px tall drawn, 44px hit area. | text ink-3 to ink | Press std on the label | Focus std on the tab | - | - | When Saved gains a file, a count badge "1" appears next to "Saved" | - | - | **Thumb slides** to the new tab, translateX plus width, 180ms ease-out. Content below cross-fades over 140ms. | thumb jumps, no fade |
| Circle radios (sidebar) | 32px rows, a 6px dot (ink when selected, rule when not), selected text semibold | bg paper, text ink | Press std | Focus std | - | - | Changing the circle cross-fades the grid (140ms) and keeps scroll position | - | - | dot colour 140ms | instant |
| "Where: Your class ▾" (<lg) | btn-secondary 36px drawn, 44px hit | fill step | Press std | Focus std | - | - | - | - | - | - | - |
| Circle action sheet (<lg) | Bottom sheet: 3 rows of 52px with a check on the current one, and Cancel | row bg paper | row bg sunk | Focus std | - | - | Picking one closes the sheet and the grid cross-fades | sheet-up 220ms | 160ms ease-in, translate 24px down | - | fade 1ms |
| Subject chip strip (<lg) | 36px chips with the mono code. Horizontal scroll, scroll-snap, 16px edge fade. | - | Press std | Focus std | - | Skeleton chips 5 x 56px | A picked subject chip gets an ink border and a check, and its label grows to "DAA M1" once a module is picked | - | - | - | - |
| Module sheet (<lg) | Tree rows reused (subject, module, topic), each 44px tall | bg paper | Press std | Focus std | - | - | Picking a row closes the sheet and the narrow chip appears | sheet-up | as above | - | - |
| Narrow chip "DAA M1 ×" | btn-secondary 32px drawn, 44px hit, × icon | fill step | Press std | Focus std | - | - | Clearing it fades the chip out and the grid widens | appear (scale 0.96 to 1 plus fade) | fade plus scale 0.96, 140ms ease-in | 180 / 140ms | fade 1ms |

### 2.3 Sidebar tree

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / Error | Enter | Exit | Timing | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Row (subject 32px, module 28px drawn / 36px hit, topic 28px) | ink-2 text, 12px mono count on the right | bg paper, text ink, 140ms | Press std (0.985) | Focus std, inset | - | Skeleton: 5 subject rows plus 4 module rows, sized like the real ones | Selected: `--fill` bg, semibold. **Counts exclude files waiting out their undo window** (today DAA still says 57p after the delete, nl-lap-27-delete-toast.png) | - | - | - | - |
| Expand chevron (24px drawn, 44px hit) | ink-3 | bg sheet, ink | Press std | Focus std | - | - | - | - | - | rotate 0 to -90deg, 140ms ease-out | instant |
| Module children | - | - | - | - | - | - | - | Height reveal (grid-template-rows 0fr to 1fr) plus fade, 180ms ease-out | Same in reverse, 140ms ease-in | - | instant |
| Exam marker (NEW) | 6px ring after the module code, ink-3. Hatched count chip when the module has 0p. Tooltip: "In the {examPortionLabel}, no pages yet". | - | - | - | - | - | - | - | - | - | - |
| Times-asked "2×" | 12px mono ink-2 (up from 11px) | Tooltip "Asked 2 times in past papers" | - | - | - | - | - | appear after the past-papers query returns | - | 180ms | instant |

### 2.4 File card (the core object)

Card anatomy, fixed so cards in a row line up without being stretched:
```
┌──────────────────────────────────────────────┐
│ [WA] 18p · notes        ● new   from {college}│  meta row, 20px
│ AI Module 3 notes: logic and the Wumpus      │  title: 2 lines ALWAYS reserved
│ world                                        │  (min-height: 2 x line-height)
│ Arjun · 3 days ago   ·   You read to p 6     │  NEW byline, 12.5px ink-3
│ [p 1-5 Wumpus world] [p 6-12 Propos…] +1     │  ONE line of tags, overflow to "+n"
├──────────────────────────────────────────────┤
│ [Check placements, 3 to go]   [🔖 Save]   [⋯] │  footer, 44px
└──────────────────────────────────────────────┘
```
- On phone, show one tag (not zero; today `max-sm:hidden` hides every tag, nl-phone-06-menu-open.png), so the card still says where it lands.
- The byline is new: uploader (first name, or full name when it starts with Prof or Dr), the relative age, and, if this student opened it, "You read to p N" from `markRead`.

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / Error | Enter | Exit | Timing | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Card link (top area) | paper bg, rule border, radius 18 | border to ink-3, and the title underline grows from the left (1px, scaleX 0 to 1). 140ms. | Scale 0.985 on the whole card, 90ms | Focus std on the card outline (the ring wraps the whole card, not just the link) | - | Skeleton card at the exact size: meta 20px, title 2 lines, byline, one 24px tag row, 44px footer | - | First paint: appear, staggered 20ms per card for the first 9, then none | See 2.6 | 180ms plus stagger | no rise, no stagger |
| "new" dot (NEW) | 6px ink dot plus "new" in 12px ink-2, for files that arrived after `lastVisit` | - | - | - | - | - | - | appear | Fades 400ms after the card has been on screen for 2s (IntersectionObserver), and is marked seen | 180 / 400ms | instant |
| Tag pill | 24px, mono page range plus topic, truncated at 10rem | - | - | - | - | - | - | - | - | - | - |
| "Check placements, n to go" | btn-secondary 32px | fill step | Press std | Focus std | - | - | n counts down when you come back from Review | - | - | - | - |
| **Save toggle** | btn-tertiary with a **bookmark outline** icon (16px) and "Save" | text ink | Press std | Focus std | - | - | **Saved**: the icon fills (ink), the label becomes "Saved" and `aria-pressed=true`. The icon does the stamp: scale 1.15 to 1, 120ms ease-out (`.anim-stamp` without rotation). The "Saved" tab badge ticks +1. Unsave: outline again, no stamp. Today only the word changes (nl-lap-09-hide-toast.png, first card). | - | - | 120ms | fill swaps, no scale |
| "⋯" menu button | 32px drawn, 44px hit, ink-2 | ink, bg sunk | Press std | Focus std | - | - | `aria-expanded` true: bg sunk stays while the menu is open | - | - | 140ms | - |

### 2.5 Menu (popover on pointer:fine, action sheet on pointer:coarse)

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / Error | Enter | Exit | Timing | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Popover (lg, mouse) | sheet bg, rule border, radius 14, shadow, min 13rem. Placed by its anchor as today. | - | - | First item focused, arrow keys, Esc returns focus | - | - | - | Fade plus scale 0.96 to 1 from the corner nearest the button (`transform-origin: top right`, or bottom right when flipped), 140ms ease-out | Fade plus scale 0.98, 100ms ease-in | 140 / 100ms | fade 1ms |
| Action sheet (phone, touch) | Bottom sheet titled with the file's name (1 line, truncated), 52px rows, a separate **Cancel** row | row bg paper | row bg sunk | Focus std | - | - | - | sheet-up 220ms | 160ms ease-in | - | fade 1ms |
| Item | 44px on touch, 36px on mouse, 13.5px. Destructive items in `--bad-ink`. | bg paper | bg sunk | bg paper plus ring | - | - | - | - | - | - | - |

Order stays as `fileActions()` returns it, with destructive items last and a 1px rule above them.

### 2.6 Hide and delete, card exit and reflow

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / Error | Enter | Exit | Timing | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Delete confirm sheet | Title "Delete '{title}' from this device?" Body, **fixed copy** (today it says "This cannot be undone" and then offers Undo, nl-lap-25-delete-sheet.png against nl-lap-27-delete-toast.png): local files get "It is only on this device. You get a few seconds to undo, then it is gone for good." Shared files keep `deleteCopy()` with the same undo sentence. Buttons: Cancel (secondary), Delete (bad fill, paper text). | Delete: opacity 0.9 | Press std | Focus lands on **Cancel** | - | - | - | **lg: a small centred dialog** (max 400px) instead of a right-hand panel, because a 2-line confirm does not need a full sheet. Scrim at 0.6 black with **no blur**. Phone: bottom sheet. Scale 0.98 to 1 plus fade, 180ms. | 140ms ease-in | - | fade 1ms |
| Card leaving (hide or delete) | - | - | - | Focus moves to the next card's link, or to the grid heading if none is left | - | - | - | - | Opacity to 0, scale 0.96, 160ms ease-in. **Then** the other cards slide into the gap with View Transitions: wrap the state change in `document.startViewTransition()`, give each card `view-transition-name: card-{id}`, and set `::view-transition-group(*)` to 200ms `--ease-out`. Where unsupported, the cards jump (as today). | 160 + 200ms | no transitions, instant |
| Last card leaving | - | - | - | - | - | - | - | - | **Keep the grid mounted until the exit finishes**, then show the empty state with appear. Today the empty state replaces the card at once and the exit never plays (nl-lap-26-delete-exit.png). Implementation: switch on `useExit(count === 0, 160)` rather than `count === 0`. | 160ms | instant |
| Card returning (Undo) | - | - | - | Focus returns to the card's link | - | - | - | appear plus a view transition back to its old slot, and a 1s ink-3 border highlight that fades | - | 180ms, highlight 1000ms | highlight only, no move |

### 2.7 Undo toast

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / Error | Enter | Exit | Timing | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Toast | sheet bg, rule border, radius 14, max 28rem. **Centred on the main column** on lg (today it is centred on the viewport and sits half over the sidebar edge, nl-lap-09-hide-toast.png). Text: "**Hidden** · {title}" / "**Deleted** · {title}" (hide currently leaves the title out). | **The timer pauses while the pointer is over the toast or focus is inside it** | - | Gets no focus on its own (role=status). Ctrl/Cmd+Z triggers Undo while it is up. | - | - | After Undo: a 600ms "Restored" state with a check icon, then exit | Rise 8px plus fade, 180ms ease-out | Fade plus 8px down, 140ms ease-in | - | fade only |
| Time bar (2px) | verdigris scaleX 1 to 0, linear over 6s (UNDO_MS) | paused on hover | - | - | - | - | - | - | - | 6000ms linear | **The bar is replaced by "Undo · 5s" text counting down each second** (time is information, so it does not just vanish) |
| Undo button | btn-secondary 36px drawn, 44px hit | fill step | Press std | Focus std | - | - | - | - | - | - | - |

### 2.8 Just came in (compact)

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / Error | Enter | Exit | Timing | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Row | source tag, title link (44px hit), byline with merged copies | title to verdigris-ink | Press std on the title | Focus std | - | - | - | appear | - | 180ms | - |
| Reading cells | one cell per page, verdigris fills as pages are read, the next cell runs `anim-cell-wait`, mono "% · page n of N" | - | - | - | - | **This is real progress** | When done: the cells collapse (height 8 to 0, 180ms) and "4 topics on CN M3" appears in their place | - | - | 300ms per cell colour | keeps moving (stated rule) |
| "Check p 11-12" | btn-secondary 32px with a **copper dashed left dot** (a not-sure signal) | fill step | Press std | Focus std | - | - | - | appear when reading finishes | - | - | - |
| "Placed" | check plus "Placed", 12px **ink-2** (not verdigris, since teal is for the primary action) | - | - | - | - | - | The check draws once over 240ms (`stroke-dashoffset`) when a row flips from reading to placed | - | - | 240ms | static |
| "Show all n" | btn-tertiary | ink | Press std | Focus std | - | - | - | - | - | Rows reveal 200ms (grid-rows 0fr to 1fr) | instant |

### 2.9 Past questions tile (topic picked)

The rows stay as they are. Each row link: hover bg paper over 140ms, Press std at 0.985, Focus std. The tile enters with appear, 180ms. While loading: 3 skeleton rows of 2 lines each. The empty state copy stays ("No paper we hold has asked about {topic} yet.").

### 2.10 Empty, loading, error

| State | Spec |
|---|---|
| **Loading (first open)** | Replace the bare "Opening..." on a blank page (nl-lap-00-loading.png) with **a skeleton of the real layout**: title bar, a 22ch status line, the 44px search pill, the segmented control, then 6 card skeletons at the exact card size (2.4), plus sidebar row skeletons. Use `.skel` (the sweep goes static under reduced motion). The skeleton cross-fades to content over 140ms. If loading takes over 4s, show one line under the search pill: "Still opening your class's files…" |
| Error | Keep `ErrorBox` (what + retry). The retry button: Press std, and a spinner-free "Trying again…" label while the request is out. On success, content appears. |
| Class, nothing in this circle | Title: "No notes for this yet". Body names the circle. Buttons: [Look in your college] (primary teal, because it is the one thing to do) and [Add a file] (secondary). |
| Mine empty | Title "Nothing added yet". Body: "Add a PDF and every page lands on the syllabus, so your class finds it by topic." Button **[Add a file]** (primary). Today there is no button (nl-lap-27-delete-toast.png). |
| Saved empty | "Nothing saved yet. Tap Save on a file you will want again before the exam." No button. |
| Narrowed to a node that is not in the syllabus (bad link) | "That module is not in this syllabus" with [Show all files]. Today it shows "All files 0" (nl-lap-28-empty-bogus.png). |

### 2.11 Mine: Storage and tidying disclosure

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / Error | Enter | Exit | Timing | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Disclosure header | "Storage and tidying" plus the summary "92 KB on this device · nothing to tidy", with a chevron | bg paper | Press std | Focus std | - | - | When something can be cleaned the summary reads "3 to tidy, 4 MB" | - | - | Content reveal 200ms grid-rows, chevron 140ms | instant |
| Meter bars | 8px, verdigris fill. Copper only when `meter.warn` (nearly full is a caution, which is the closest thing to "not sure"; keep it). | - | - | - | - | width grows from 0 on first reveal, 300ms ease-out | - | - | - | 300ms | static at value |
| Cleanup row "Remove from my view" | btn-secondary 32px | fill step | Press std | Focus std | - | - | The row leaves like a card (2.6) and a toast offers Undo (today there is no undo here) | - | 160ms | - | - |
| "Close this {period}" | btn-secondary | fill step | Press std | Focus std | - | - | Confirm sheet first ("Archive n files added before {date}?"), then a toast with Undo. The date comes from `toLocaleDateString(undefined, {day:'numeric', month:'short'})`. | - | - | - | - |
| Include archived checkbox | 16px box plus a label inside a 44px tall hit row | - | - | Focus std | - | - | The grid cross-fades over 140ms | - | - | - | - |

### 2.12 Add a file sheet

Layout, top to bottom:
1. **Drop zone** (replaces the native "Choose File", nl-lap-16-sheet.png). It is a 120px tall dashed rule box: an upload icon, "Drop a PDF here, or **choose one**", and "Up to {MAX_BYTES} MB" underneath. The whole box is one button that opens the picker, and it also takes drop and paste.
2. **File row** once picked: file icon, a **Name field** prefilled with a cleaned title (strip `.pdf`, turn `-` and `_` into spaces, sentence case: "r-cn-m2-notes" becomes "R cn m2 notes", with the field selected so it is easy to overwrite), size in mono, and a "Change" link.
3. Subject chips.
4. "I made this, or I have permission to share it." (required).
5. CC BY 4.0 box (optional).
6. The "Only share what you may share" warning, **moved under the checkboxes as 12.5px ink-2 text** rather than a bordered box at the very top. It is still visible before submit, but it no longer pushes the drop zone down.
7. Footer: one primary.

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / Error | Enter | Exit | Timing | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Scrim | 0.6 black, **2px blur** (from 4px; cheaper on phones) | - | Clicking closes it | - | - | - | - | fade 180ms | fade 140ms ease-in | - | 1ms |
| Sheet panel | lg: a right-hand panel 460px. Phone: a bottom sheet with a grabber. | - | Phone: dragging the grabber down more than 80px closes it | Focus goes to the drop zone, not the panel | - | - | - | sheet-up / slide-in 220ms ease-out | **NEW exit**: translate 24px (down on phone, right on lg) plus fade, 160ms ease-in. Today it simply unmounts. | 220 / 160ms | fade 1ms |
| Close × | 36px drawn, 44px hit | bg sunk | Press std | Focus std | - | - | - | - | - | - | - |
| Drop zone | dashed rule border, sunk/40 bg | border ink-3 | scale 0.985 | Focus std | While working: opacity 0.5, not clickable | - | **Drag over the zone (or anywhere on /notes, see 3.4)**: the border turns solid ink-2 and the bg becomes sunk. The label reads "Drop to add". | appear | - | 140ms | colour only |
| File row | appears in place of the zone label | - | - | - | - | - | **Bad file** (wrong type, empty, too big): no shake. The row border goes dashed copper and an inline message sits under it with role=alert, e.g. "Only PDFs for now. This one is a .docx." The submit button stays disabled. | appear 180ms | fade 140ms | - | instant |
| Name field | 44px input, rule border | border ink-3 | - | border verdigris plus Focus std | - | - | Empty name: falls back to the cleaned filename, never blocks | - | - | - | - |
| Subject chip | 36px drawn / 44px hit, rule border, mono code plus the name (code only below sm) | border ink-3 | Press std | Focus std | under `fieldset disabled`: opacity 0.5 | - | **Selected: ink border, sunk bg, 14px check icon before the code**. *Not* a verdigris border: teal is kept for the primary. | - | - | check icon scale 0.8 to 1 plus fade, 120ms | instant |
| Permission checkbox | 18px box in a 44px tall label row | - | - | Focus std | - | - | - | - | - | - | - |
| Submit "Add and place pages" | **disabled**: dashed ink-3 border, ink-2 text (as today). Under the button, a 12.5px hint names the missing piece: "Pick a PDF", "Pick a subject" or "Tick the permission box". | verdigris-ink | Press std | Focus std | as stated | Label "Placing your pages…" with the cells above it | - | - | - | - | - |
| Progress cells (24) | rule cells | - | - | - | - | **Real progress**: verdigris fill, the next cell `anim-cell-wait`, the label under them reads "Reading the text on page 4 of 12". A live page counter in mono "4 / 12" on the right. | Error: the cells turn rule, a copper dashed message appears with [Try another file] | appear | collapse 180ms when the result shows | 200ms per cell | keeps moving |
| Result card | Name (16px semibold), then "**Placed 12 pages.** 9 look sure, 3 are not sure.", then **a page strip** (reuse the reader's strip: one block per page, ink-2 for sure, copper for not sure), then TagChips, the duplicate notice, and the timing line | - | - | Gets focus (role=status, tabIndex -1) so screen readers hear the result | - | - | **Subject sanity check (NEW)**: if most pages place better under another subject than the one picked (the placement pipeline already scores this), show a copper dashed note: "Most pages look like CN, not DAA. Move it to CN?" with [Move to CN] and [Keep DAA]. Today CN notes uploaded as DAA land on "0/1 knapsack" (nl-lap-23-mine-filled.png). | Cross-fade from the form: the form fades out over 120ms, the result rises 6px and fades in over 180ms. The "Placed 12 pages" number counts up from 0 over 400ms (see 3.6). | - | 120 + 180ms | no count-up, no rise |
| TagChips "Looks like: Typed notes, Module 3 – right?" | inside the result card | - | - | - | - | - | **"Right" and "Right as shown" become btn-secondary** with a check icon, so there is one teal button on screen (today there are two, nl-lap-19-sheet-work-1.png). After confirming: "Saved as: Typed notes, Module 3." The row flips with a 120ms fade and the choices collapse over 180ms. The copper "not sure, please pick" stays. | - | - | 120 / 180ms | instant |
| Form / What-it-is chips | as subject chips, same selected style (ink border plus check) | border ink-3 | Press std | Focus std | - | - | - | - | - | 120ms | instant |
| Footer after the result | **[Review placements]** primary (teal), flex-1, only when there are not-sure pages. When everything is sure the primary becomes **[Open the file]** and Review drops to tertiary. | - | Press std | Focus std | - | - | - | appear | - | - | - |
| Storage-full state | keep the StateView as it is | - | - | - | - | - | - | appear | - | - | - |

---

## 3. Slice-of-life touches (ranked)

1. **"Pick up where you left off"**: one row above the grid: "CN Module 2 slides · you were on p 14 · 2 hours ago [Continue]". The data already exists (`markRead`, `useLibrary.opened`). The night before an exam, the first tap gets them back to the exact page, with no hunting. It is hidden once they open it, or if nothing was opened in the last 7 days. Enter: appear, 180ms.
2. **The files you need first, the furniture last**: All files above the intake, your own files above the storage meters. Not a delight feature, but a tired student scrolling past storage meters to find their own notes is the opposite of cared for.
3. **"New since you last looked" dots** on cards that arrived after the last visit to `/notes`. They fade once each card has been on screen for 2s. "Did anyone post M4 yet?" is answered at a glance.
4. **Drop a PDF anywhere on Notes**: dragging a file over the page shows a full-column overlay, "Drop to add to your notes" (dashed ink-2 border, sunk/60 bg, fade 140ms). Dropping opens the sheet with the file already picked. Pasting a PDF does the same. It turns "I have the file right here" into one gesture.
5. **Real numbers that move**: "Placed 12 pages" counts up as the pages are placed (driven by real progress, not a fake timer). The header's file and page counts tick when a file is added or removed (requestAnimationFrame over 400ms, ease-out, tabular-nums). They see their contribution land.
6. **An exam-gap nudge that does something**: "DAA M4 has no notes in your class yet, and it is in the {examPortionLabel}." The button [Ask the class] opens the ask sheet already drafted. It turns a scary gap into a 2-tap request.
7. **Wrong-subject catch**: "Most pages look like CN, not DAA. Move it?" This saves a classmate from finding knapsack under Computer Networks at 1 AM.
8. **A gentle thank-you after an upload** (real build, shared): "Your class can find this by topic now. 3 pages need a look." On the demo build: "Saved on this device. Only you can see it." It is honest about who can see it, which matters for trust.
9. **Remember the view**: Class/Mine/Saved, circle, picked module and scroll position come back on return to `/notes` with no params (sessionStorage, per tab). Coming back from a file lands where they left, not at the top.
10. **The undo toast waits for you**: it pauses on hover or focus, and Ctrl/Cmd+Z undoes. Nobody loses a file to a 6-second timer while reading the toast.
11. **Late-night status line** (local clock only, no timezone assumptions): after 22:00 the status line ends with "· quiet hours, files still arriving" only when an arrival is in the last hour. Otherwise nothing changes. It is lowest priority; skip it if it reads as cute.

Rejected: confetti on upload (a gimmick), greeting banners (they push the files down), sounds.

---

## 4. Responsive

| | Phone (< 640) | Tablet (640 to 1023) | Laptop (1024 to 1535) | Big (≥ 1536; zoom 1.4 at ≥ 2200 already) |
|---|---|---|---|---|
| Sidebar | none | none | 272px tree | 272px tree |
| Circle choice | "Where ▾" button plus action sheet | same | sidebar radios | sidebar radios |
| Subject browse | chip strip plus module bottom sheet | chip strip plus module bottom sheet | tree | tree |
| Header | title, status line wraps to 2 lines, "Add a file" goes **icon-only 44px** at the top right of the title row (with an aria-label) | full button | full button | full button |
| Grid | 1 column. Cards show 1 tag. | 2 columns | 2 columns (3 at ≥ 1280) | 3 columns. The main column stays at 78rem **and is centred in the space beside the sidebar** (as today). Add a 4th column only at ≥ 1800 when the main width is ≥ 72rem. |
| Just came in | 2 rows plus "Show all" | 3 rows | 3 rows beside nothing (full width, under the grid) | the same |
| Exam gaps | one banner line under the grid | same | markers in the tree | markers in the tree |
| Menu | action sheet | action sheet on touch, popover on mouse | popover | popover |
| Delete confirm | bottom sheet | bottom sheet | centred dialog, 400px | centred dialog |
| Add a file | bottom sheet, 88dvh max, drop zone 96px | bottom sheet | right panel 460px | right panel 460px |
| Toast | above the bottom tab bar (as today) | same | bottom 24px, centred on the main column | same |

---

## 5. Top 5 problems today (worst first)

1. **Phone has no way to browse by subject or module.** The tree only exists at lg and up, yet the phone still says "Pick a module or topic in the tree to narrow this". Phone cards also hide every tag, so nothing says where a file lands. Evidence: `nl-phone-06-menu-open.png`, `nl-phone-01-class.png`.
2. **The files are buried under news and housekeeping.** In Class view, All files sits below Just came in and the Series 2 tile, and is below the fold even at 1920x1080. In Mine, Storage, Cleanup and Close the term all sit above "Files I added". The Series 2 tile repeats the tree's page counts. Evidence: `nl-lap-01-class.png`, `nl-big-01-class.png`, `nl-phone-01-class.png`, `nl-lap-13-mine.png`, `nl-lap-23-mine-filled.png`.
3. **Delete contradicts itself and stutters.** The confirm says "This cannot be undone", then a toast offers Undo. The last card's exit never plays because the empty state replaces it at once. The sidebar still counts the deleted file's pages (DAA 57p). Evidence: `nl-lap-25-delete-sheet.png`, `nl-lap-26-delete-exit.png`, `nl-lap-27-delete-toast.png`.
4. **Add a file is raw and leaks teal.** It uses the native "Choose File" control with no drop or paste. After upload there are two teal buttons (Right as shown, Review placements), and selected chips use teal borders. The raw filename becomes the title ("r-cn-m2-notes"). A wrong subject is not caught: CN notes picked as DAA land on "0/1 knapsack". Evidence: `nl-lap-16-sheet.png`, `nl-lap-17-sheet-badfile.png`, `nl-lap-19-sheet-work-1.png`, `nl-lap-23-mine-filled.png`, `nl-phone-16-sheet.png`.
5. **Dead moments and silent state.** First load is a bare "Opening..." on an empty page. Hiding a card makes the grid jump with no reflow. Save flips one word with no icon. The hide toast leaves out the file name and sits off-centre over the sidebar edge. The labels "All KTU", "KTU 2024 syllabus", "Series 2" and `en-IN` dates are hard-coded, against universal scope. Pills and counts use 11px text. Evidence: `nl-lap-00-loading.png`, `nl-lap-07-saved.png`, `nl-lap-08-hide-toast-mid.png`, `nl-lap-09-hide-toast.png`.

---

## 6. Build order (for the developer)

1. Motion tokens, press utility, reduced-motion block (section 0).
2. Delete/hide fixes: copy, exit before empty, counts excluding pending, toast centring, pause and title (2.6, 2.7).
3. Structure: All files first, remove ThinTile and add tree markers, Mine reorder and disclosure, merge the pill, rename the button (section 1).
4. Phone: subject strip, module sheet, Where action sheet, menu as action sheet, one tag per card.
5. File card anatomy, byline, Save icon and stamp, skeletons.
6. Add a file sheet: drop zone, name field, chip selection style, one primary, page strip, sheet exit, subject sanity check.
7. Slice-of-life items 1, 3, 4, 5, 9, 10.
8. Universal labels and the 12px floor.

Tests to pin: one teal button per screen state (query `.btn-primary` count of 1 in the sheet result); no `en-IN` or "KTU" literals in `features/notes`; the sidebar count drops after `pendingDeletes.schedule`; the empty state appears only after 160ms; delete copy never contains "cannot be undone" when UNDO_MS > 0.

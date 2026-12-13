# Reader + review placements: Apple-grade spec

Screen: `/notes/:fileId` (PDF reader, folded Notes strip, layout E) and `/notes/:fileId/review` (check placements, local files only).
Source: `src/features/notes/{NotesPage.tsx (Viewer, ViewerBody), PdfReader.tsx, PageViewport.tsx, ReaderToolbar.tsx, ThumbRail.tsx, PdfPage.tsx (LoadProgress, ErrorState), ReviewPage.tsx}`.
Looked at live on 2026-12-13: demo build at 1440x810, 390x844 and 1920x1080. Screenshots are named `r-*` (reader) and `rv-*` (review) and cited as evidence below. They live in the session scratchpad and are not committed.

The one job: **a student opens a file the night before an exam, reads the pages that matter, and trusts where they were placed.** Anything that does not help with reading, finding the right pages, or fixing a wrong placement goes lower down or goes away.

---

## 0. Motion and colour tokens this spec uses

Add these to `styles/index.css` next to `--ease-out` (reuse what exists, add only these):

| Token | Value | Use |
|---|---|---|
| `--ease-out` (exists) | `cubic-bezier(0.22, 1, 0.36, 1)` | enters, page changes |
| `--ease-settle` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | press release, the selection pill moving |
| `--ease-in` | `cubic-bezier(0.4, 0, 1, 1)` | exits |
| `--t-press` | `90ms` | press-down |
| `--t-quick` | `140ms` | hover, colour, small fades |
| `--t-base` | `200ms` | menus, rows, the selection indicator |
| `--t-sheet` | `240ms` | sheets, row collapse |

Press, for every button on this screen: `scale(0.97)` over `--t-press` ease-out; release back to 1 over 160ms `--ease-settle`. Implement it once as `.press:active { transform: scale(.97) }` with `transition: transform 160ms var(--ease-settle)`, plus `transition-duration: var(--t-press)` while `:active`. Never on the page canvas.

Reduced motion (`prefers-reduced-motion: reduce`): every translate or scale becomes a 1ms change; opacity fades stay but are capped at 120ms. Progress indicators keep moving (house rule: waiting must look alive). Smooth scrolling becomes instant.

Colour roles on this screen (fixes today's misuse, see section 5):
- **Teal (`--verdigris`) = the one primary action per region only**: "Ask about this page" and "Download labels". It is also the focus ring, which is the app-wide rule. Nothing else on this screen is teal: not progress cells, not "High" chips, not "Checked" text, not "Moved" text.
- **Copper = "not sure" only**: low-confidence pages in the strip, the `check` badge, Low and No text counts, the "shaky" word.
- Everything else uses ink, ink-2, ink-3, rule and paper. "Checked" or done uses `--ink` with a check glyph. The progress bar fill is `--ink-2`.

---

## 1a. Structure (as it should be)

### Reader, `/notes/:fileId`

```
Shell (global rail + folded Notes strip, layout E)            keep
Header row                                                     P1
  Back "Notes"                                                 P1
  SourceTag + title (h1)                                       P1
  Byline: "Shared by X - source" / "Only on this device"       P3
  [local] "Check placements" (secondary)                       P2
  [shared] "Ask about this" (MessageButton)                    MOVE -> file ... menu as "Message Arjun about this file"
  File ... menu                                                P2
Main grid (xl: 1fr | 20rem)
  Reader card
    Toolbar (role=toolbar)                                     P1
      Prev | PageBox "n / N" | Next
      Placement chip (tick + "DAA M3 - topic")                 REMOVE: it repeats the selected row of "Where these pages go" and pushes the toolbar to 2 rows on phones
      Zoom - | Zoom % menu | Zoom +
      wide: View toggle | Rotate | Thumbnails | Present
      narrow: More menu
    Page strip (one segment per page, tinted by range)         P1, gains a hover/press tooltip
    Stage: [ThumbRail] + PageViewport (continuous pages)       P0
      Loading pill / LoadProgress / ErrorState overlay
    "Looks scanned" note                                       P3
  Aside (sticky on xl)
    "This page" card                                           MOVE above "Where these pages go" (it is about what you are looking at right now)
      Topic line: "DAA M3 - 0/1 knapsack" (title weight)       P1
      Shaky line (copper word) when state = shaky              P2
      Confidence: "86% sure" (ink-3) or "Fixed by you"         P3
      Primary "Ask about this page"                            P1
      Tertiary "Wrong topic?" -> inline Fix panel              P2
    "Where these pages go" (ordered list of ranges)            P2
      Row: tick, topic, "p 1-4 - DAA M3", [check] badge
Present overlay (portal, z 200)                                P1 when open
```

Regroupings:
1. **Delete the toolbar chip.** The selected row in "Where these pages go" (laptop) and the "This page" card already say it. On phones the chip wraps the toolbar onto two rows (`r-filled-390.png`) and costs 52px of reading height.
2. **"This page" goes first in the aside**, so the primary action sits at the same height as the toolbar. "Where these pages go" goes under it.
3. **One "Ask" in the header, not two.** Today "Ask about this" (message the uploader) sits next to "Ask about this page" (ask the class AI) and they read as the same thing (`r-filled-1440.png`). Move messaging into the file ... menu as "Message {first name} about this file".
4. **The Fix panel becomes a real panel**, not a loose cloud of chips (`r-wrongtopic-1440.png`). Section 1b has the details.
5. **Phone order**: header, reader, "This page" card, "Where these pages go" chip strip. Today the chip strip comes first, and the primary action sits below the fold under it.

### Review, `/notes/:fileId/review`

```
Back "Notes"                                                    P2
Header: "Check placements" + "<file title> - DAA - 14 pages"   P1
  Secondary "Open the file"                                     P2
Status card ("Where it stands")
  Count chips: High / Medium / Low / No text                    P2 (High + Medium neutral; Low + No text copper)
  One-line summary: "3 of 14 checked. Only checked pages become labels."   P1 (cut the 3-sentence paragraph; move the rest behind an "i" disclosure "What are labels?")
  Per-page progress cells (ink-2 fill, not teal)                P2
  Primary "Download labels (CSV)"                               P1
  "Mark every page as checked"                                  MOVE into a ... menu on the card + confirm with undo toast (see 5.3)
Pages card
  Segmented: "To check n" | "All pages N"                       P1
  Page list (2 cols md, 3 cols xl; list, not a card grid feel: rows with a thumb on the left)
    Row: thumb (opens reader at page), "p 12", confidence badge, placement line, [Looks right] [Fix]
  Empty: "Every page is checked." + Download                    P1
FixSheet (Sheet)                                                P1 when open
```

The sidebar on review is fully expanded today (`rv-filled-1440.png`) while the reader uses the folded strip (layout E). **Review uses the same folded strip**, so going from reader to review and back does not shift the layout by 224px.

---

## 1b. Per-element detail

Columns: Rest | Hover (pointer:fine only) | Press | Focus-visible | Disabled | Loading | Success / Error | Enter | Exit | Duration + easing | Reduced motion.
"Press std" = scale 0.97 at 90ms ease-out, release 160ms `--ease-settle`. "Ring" = 2px `--verdigris` outline, 2px offset, `border-radius` inherited, shown at once (no animation).

### Reader header

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success/Error | Enter | Exit | Dur + ease | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Back "Notes" | tertiary, ink-2 chevron | text ink, chevron nudges -2px x | press std | ring | n/a | n/a | n/a | none | none | 140ms ease-out | no nudge |
| Title h1 | 20px/600, 1 line truncate (2 on phone) | `title` attr shows full name | n/a | n/a | n/a | skeleton bar 60% width, 20px tall | n/a | fade 0 -> 1 | none | 180ms ease-out | 1ms |
| Check placements (local) | secondary h-9 (h-11 coarse) with a copper dot + count when unchecked low pages > 0: "Check placements - 3" | border ink-3 | press std | ring | n/a | n/a | n/a | none | none | 140ms | same |
| File ... menu button | 44x44 hit, 18px glyph | bg paper | press std | ring | n/a | n/a | n/a | n/a | n/a | 140ms | same |
| File menu popover | sheet bg, 14px radius, items h-11 | item bg paper | item press std | arrow-key roving, ring on item | n/a | n/a | "Hidden from your Notes" toast with Undo (5s) | `appear` from origin top-right: opacity 0 -> 1, scale .98 -> 1, translate 0 -4px -> 0 | opacity -> 0, scale .98 | enter 160ms ease-out, exit 120ms ease-in | opacity only, 100ms |

### Toolbar

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success/Error | Enter | Exit | Dur + ease | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Prev / Next | 36px circle (44px coarse), border rule | border ink-3 | press std | ring | opacity .4, no hover | disabled until doc ready | at the first or last page: 2px nudge in the direction pressed (no movement) | none | none | 140ms; nudge 120ms ease-out and back | no nudge |
| PageBox | mono 13px, 2-4ch input, paper bg | border ink-3 | n/a | border ink-2 + ring, content selected | n/a | shows "-" until total known | bad entry: border copper for 600ms, then the real page number comes back with a 120ms crossfade; `aria-live` "Page 40 does not exist. This file has 9 pages." | none | none | 140ms | crossfade 1ms |
| "/ N" | ink-2 | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a |
| Zoom - / + | as Prev | as Prev | press std | ring | at 25% / 400% | disabled | n/a | none | none | 140ms | same |
| Zoom % button | mono 12.5px, min 4.25rem | border ink-3 | press std | ring | n/a | **shows "Fit" (not a number) until the first page is drawn** (today it jumps 103% -> 92%, `r-loading-1440.png` vs `r-filled-1440.png`) | n/a | number change: no animation; digits are tabular so the width stays put | n/a | n/a | n/a |
| Zoom menu | current checked, items h-9 (h-11 coarse) | item bg paper | item press std | roving focus starts on the checked item | n/a | n/a | picking an item closes the menu, and the zoom glides to the new scale | as file menu, origin top-centre | as file menu | 160 / 120ms | opacity only |
| View toggle | icon stack/single, aria-pressed | border ink-3 | press std | ring | n/a | n/a | glyph crossfade | n/a | n/a | glyph 140ms | 1ms |
| Rotate | icon | border ink-3 | press std, icon turns 90deg | ring | n/a | n/a | page turns 90deg | n/a | n/a | page rotate 200ms `--ease-out` | snaps |
| Thumbnails | icon, aria-pressed | border ink-3 | press std | ring | n/a | n/a | n/a | rail slides in from x -16px + fade; stage width animates | rail fades, x -8px | enter 200ms ease-out, exit 140ms ease-in | opacity, 100ms |
| Present | icon | border ink-3 | press std | ring | n/a | n/a | fullscreen refused -> covering layer (works today) | overlay fade from black | fade out | 180ms ease-out / 140ms ease-in | 1ms |
| More (narrow) | 44x44 | bg paper | press std | ring | n/a | n/a | n/a | menu as zoom menu, align right | | 160 / 120ms | opacity |
| More menu items | h-11, **no "F" key hint on coarse pointers** (`r-moremenu-390.png` shows "F" on a phone); "Present" not "Present full screen" so it stays on one line | | | | | | | | | | |

### Page strip

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success/Error | Enter | Exit | Dur + ease | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Segment (44px hit, 12px bar) | alternating neutral per range; low-confidence range copper/70; current = ink | bar grows to 16px tall (scaleY from centre) + tooltip "p 6 - Matrix chain multiplication" above it | bar scaleY .85 | ring around the 44px hit | n/a | segments come in from left with no stagger; whole strip fades 0 -> 1 | n/a | strip fade 180ms | n/a | 140ms ease-out | no scale; tooltip still shows |
| Current marker | a 2px ink cap **slides** between segments (one absolutely positioned element, `translateX`) instead of colour swapping | | | | | | | | | 200ms `--ease-settle` | jumps |
| Tooltip | sheet bg, 12px, mono page + topic, 8px above | appears after 300ms hover; moving across segments updates it at once with no delay | on touch: press-and-hold 350ms shows it, release jumps | shown while the segment is focused | | | | opacity + translateY 2px | opacity | 120ms | opacity 1ms |

Keyboard: the strip is one tab stop (`role=slider`, `aria-valuenow=page`, `aria-valuetext="Page 6 of 9, Matrix chain multiplication"`). Left and Right move one page, Home and End jump. Today it is N tab stops; on a 124-page deck that is a focus trap.

### Stage (PageViewport, ThumbRail, overlays)

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success/Error | Enter | Exit | Dur + ease | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Stage frame | rounded 18px, paper | n/a | n/a | viewport focusable: ring inset 2px | n/a | see "Page placeholder" | ErrorState inside | n/a | n/a | n/a | n/a |
| Page placeholder (undrawn page) | **takes the file's colour, not white**: fill with the average colour of page 1's preview (sampled once from the drawn canvas; fallback `--sheet`), plus a `.skel` sweep at 6% ink. Today an undrawn page is a white slab with a grey number inside a dark slide deck (`r-loading-390.png`): it flashes white at midnight | n/a | n/a | n/a | n/a | sweep 1.6s linear | n/a | canvas fades over placeholder | n/a | 160ms ease-out | no sweep; flat fill |
| Low-res preview -> sharp | preview stretched, sharp canvas crossfades in | | | | | | | crossfade | | 160ms ease-out | 1ms |
| Page change by button/key (single view) | new page fades in with 8px x shift in the direction of travel | | | | | | | opacity 0 -> 1, x +-8px -> 0 | old page opacity -> 0 | 180ms `--ease-out` / 120ms `--ease-in` | opacity only 100ms |
| Page change (continuous view) | `scrollTo` smooth | | | | | | | | | browser smooth, capped: if the jump is more than 3 pages, jump instantly to 1 page away and then glide the last page | instant |
| Zoom step (+/-, menu) | CSS scale tween on the content box, then redraw (existing 140ms settle) | | | | | | | | | 160ms `--ease-out` | instant |
| Pinch/wheel | follows finger, no easing | | | | | | | | | 0 | same |
| Loading pill (compact LoadProgress) | rounded-full, sheet bg, cells **ink-2 not teal**, label "Sharpening page 1" | | | | | | | `appear` | fade out after the page is drawn: opacity -> 0, y +4px | enter 180ms; exit 160ms `--ease-in`, 150ms after drawn so it does not flicker | cells keep pulsing (house rule) |
| Full LoadProgress (cover) | 24 cells + "Fetching the file - 320 of 840 KB" | | | | | | cells count up | fade | fade to page | 200ms | same |
| ErrorState | StateView compact, copy from `PDF_COPY` | Retry: secondary button press std | | ring | | Retry -> button label "Trying again" + cells | | `appear` | fade | 180ms | 1ms |
| ThumbRail thumb | 1px rule border | border ink-3 | press std (on the thumb only) | ring | | `.skel` until rendered | | | | 140ms | |
| ThumbRail current | 2px ink border + label ink | | | | | | | border colour 140ms; rail auto-scroll smooth | | 200ms ease-out | instant scroll |
| Phone ThumbRail | today it overlays the page as an absolute strip; give it a 12% black scrim behind (tap to close) and a 2px shadow edge | | | | | | | from x -100% | to x -100% | 220ms `--ease-out` / 160ms `--ease-in` | opacity |

### Present overlay

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success/Error | Enter | Exit | Dur + ease | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Overlay | black, slide fit-page | | | focus moves to the overlay; Tab cycles to Leave | | | | fade from 0 | fade | 180ms / 140ms | 1ms |
| Leave button | 44px circle, white/25 border | bg white/15 | press std | ring (white) | | | | | | HUD fade 300ms | 1ms |
| Page counter | mono "2 / 9" | | | | | | at the last slide it reads "9 / 9 - end" for 1.2s on Next | | | | |
| HUD | hides after 2.5s idle, reappears on move | | | | | | | | | 300ms ease-out | 1ms |
| Tap zones | left 30% / right 70% | cursor w/e-resize | **no visual**; the slide does the single-view page change animation | | | | | | | | |

### Aside: "This page" card (moved first)

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success/Error | Enter | Exit | Dur + ease | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Card | label "This page", topic line 15px/600 "DAA M3 - 0/1 knapsack", then "86% sure" ink-3 12.5px | | | | | skeleton: 2 lines + 1 pill, same heights as the real thing | | on page change crossing into a new range: topic text crossfades with a 4px y shift | | 160ms `--ease-out` | 1ms crossfade |
| Shaky line | "You marked DAA M3 as shaky. These pages are the ones to read." copper word only | | | | | | | | | | |
| Ask about this page (primary, teal) | btn-primary, h-11 | lighten 4% L | press std | ring | n/a | after click: sheet opens (existing) | n/a | | | 140ms | |
| Wrong topic? (tertiary) | ink-2 | ink | press std | ring | n/a | | while the panel is open the label is "Cancel" | | | 140ms | |
| Fix panel (inline) | inset paper box, 14px radius. Heading "Move pages 1-4 to:". Group 1 "Topics in DAA M3": chips h-9 (h-11 coarse). **The current topic is shown checked and disabled.** Group 2 "Another module": module chips labelled "M1 Analysis..." (code + truncated name), not bare "M1" | chip border ink-3 | press std | roving arrow keys, ring | current topic | | picking a chip: chip fills ink for 120ms, panel collapses, and the success row below appears | height 0 -> auto via `grid-template-rows: 0fr -> 1fr` + fade | reverse | 220ms `--ease-out` / 160ms `--ease-in` | opacity only, 100ms |
| Success row | "Moved pages 1-4 to Dijkstra." + **Undo** (text button) for 8s; then it settles to "Fixed by you" in the confidence slot. Text ink, check glyph ink, **not teal** | | | | | | Undo puts the old topic back and announces "Put back" | `appear` | fade after 8s | 180ms / 160ms | 1ms |
| Confidence after a fix | "Fixed by you" replaces "81% sure". Today the card says "Placed on Dijkstra, 81% sure" right after you fixed it by hand (`r-moved-1440.png`). That reads as the app ignoring you | | | | | | | | | | |

### Aside: "Where these pages go"

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success/Error | Enter | Exit | Dur + ease | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Row button (min-h 56) | border rule | **bg `color-mix(ink 4%)` + border ink-3** (today the hover border is nearly invisible, `r-hover-1440.png`) | press std | ring | n/a | 3 skeleton rows of the same height | n/a | first paint: rows fade in with a 30ms stagger, capped at 6 rows (180ms total) | n/a | 140ms | no stagger |
| Selected row | one **sliding indicator** element (paper bg + ink-2 border) moves behind the active row instead of each row swapping classes | | | | | | | | | 200ms `--ease-settle` | jumps |
| `check` badge | dashed copper, 11px | tooltip "The reader is not sure about these pages" | | | | | after a fix: badge fades out | | fade + scale .9 | 140ms ease-in | opacity |
| Row title after fix | crossfade to the new topic | | | | | | | | | 160ms | 1ms |
| Phone chip strip | snap-x, 15rem chips; the active chip auto-scrolls into view (`scrollIntoView({inline:'nearest'})`, in a block-bodied effect, see the memory note on its Promise). A right-edge fade mask (24px) shows there is more | | | | | | | | | smooth | instant |
| Empty | "This file covers the whole class, not one module." ink-2 | | | | | | | | | | |

### Review page

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success/Error | Enter | Exit | Dur + ease | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Count chips | High, Medium = rule border, ink; Low, No text = dashed copper. **High is not teal** | n/a (not interactive). Better: make them filters, tapping one filters the list (radio behaviour, ring on focus) | press std | ring | count 0 -> opacity .5, not focusable | skeleton pills | | numbers count up from 0 on first load | | 400ms ease-out, ints only | show final |
| Summary line | "**3** of **14** checked. Only checked pages become labels." + "What are labels?" disclosure | | | ring on disclosure | | | | disclosure body height `0fr -> 1fr` | | 200ms | opacity |
| Progress cells | ink-2 fill for checked, rule for not | cell hover: tooltip "p 7" | click scrolls to that page row | | | | a cell fills when its page is checked | | | 200ms `--ease-out` colour | instant |
| Download labels (primary, teal) | btn-primary | | press std | ring | 0 checked: disabled, label "Download labels (check a page first)", solid disabled style, not the dashed teal outline used today | while building the CSV: "Preparing" for at least 300ms | success: label becomes "Downloaded" with a check for 1.6s | | | 140ms | |
| Mark every page as checked | in the card's ... menu | | | | **disabled must look disabled** (today it looks the same at 14/14, `rv-allchecked-1440.png`) | | after confirm: toast "Marked 11 pages as checked" + Undo 8s | | | | |
| Segmented "To check / All" | existing Segmented; the thumb slides | | press std | ring | | | | | | 200ms `--ease-settle` | jumps |
| Page row | thumb 64px wide, "p 12", badge, placement, actions h-9 (h-11 coarse) | border ink-3 | | ring on actions | | skeleton row: thumb box + 2 lines + 2 pills | | | | | |
| Looks right | secondary | border ink-3 | press std | ring | | | **row confirms then leaves**: button label goes to a check glyph "Checked" (ink) for 260ms, then the row collapses (opacity 1 -> 0, `grid-template-rows 1fr -> 0fr`), and the rows below slide up with FLIP. Today the row vanishes at once and everything jumps (`rv-filled-1440.png` -> `rv-looksright-1440.png`). Focus moves to the next row's "Looks right" | | row exit 240ms `--ease-in`, siblings 240ms `--ease-out` | opacity only 120ms; focus still moves |
| Fix | secondary | | press std | ring | | | opens FixSheet | | | | |
| Save error | `role=alert` copper text (exists) | | | | | | + "Try again" text button | `appear` | | 180ms | |
| Empty "every page checked" | "All 14 pages checked. Your labels are ready." + primary Download inside the empty state | | | | | | | `appear` | | 180ms | |
| Thumb link | opens the reader at that page | thumb border ink-3 | press std | ring | | `.skel` | | | | | |

### FixSheet

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success/Error | Enter | Exit | Dur + ease | Reduced |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Sheet | right panel (lg), bottom sheet (phone), existing `anim-sheet` | | | focus goes to the From input; focus is trapped; Esc closes | | | | `sheet-up` / `slide-in` | reverse (add exit: today it unmounts at once) | 240ms `--ease-out` / 180ms `--ease-in` | opacity 100ms |
| From / To inputs | h-11, mono, sunk bg | | | border **ink-2** + ring (today the focus border is teal, keep teal for the ring only) | | | from > to: they swap silently (exists), and the title updates "Fix pages 4 to 9" | | | | |
| Steppers | add 44px - / + buttons around each input on coarse pointers | | press std | ring | at the bounds | | | | | | |
| Module radio chips | h-11 coarse, selected = ink-2 border + paper (not teal) | border ink-3 | press std | ring | | | | | | 140ms | |
| Topic chips (apply) | h-11 coarse | border ink-3 | press std | ring | | | tap: chip fills ink for 120ms, sheet closes, toast "Moved pages 13-14 to BFS and DFS" + Undo | | | | |
| Not on the syllabus | secondary | | press std | ring | | | same toast pattern | | | | |

---

## 1c. Slice-of-life touches (ranked)

1. **Pick up where you left off.** Opening a file without `?page=` that you read before shows a quiet pill at the bottom of the stage: "You were on page 7 - Matrix chain multiplication. Jump back" (button) for 6s or until you scroll. `markRead` already stores the page. Why: the night before an exam you reopen the same deck five times, and finding your place again is pure waste.
2. **Undo on every placement change** ("Moved pages 1-4 to Dijkstra. Undo"). Why: a tired thumb taps the wrong chip; fixing should never need a second fix.
3. **"Fixed by you" replaces the percentage** once a human has decided. Why: the student's judgment is final, and the screen should say so.
4. **The strip tooltip names the topic** ("p 6 - Matrix chain multiplication"). Why: the strip turns from abstract bars into a table of contents you can scrub. Finding "the Floyd-Warshall pages" takes one hover.
5. **Skeletons and placeholders take the file's colour**: a dark slide deck loads dark and a white handout loads white. Why: no white flash at 1 a.m., and the layout never jumps.
6. **"Fit" until measured**, then the real percentage. Why: a number that jumps 103 -> 92 looks broken; "Fit" is true from the first frame.
7. **Shaky nudge with a count**: when the topic is shaky, the "This page" card says "4 pages here on 0/1 knapsack, the topic you marked shaky." Why: it turns a feeling into a reading list the length of a coffee.
8. **Last-page acknowledgement**: pressing Next on the last page shows "End of file - 9 pages" in the counter for 1.2s (and in present mode). Why: it confirms you have finished instead of the button silently doing nothing.
9. **Review counts that count up once** and a row that says "Checked" before it leaves. Why: each tap feels received. A batch of 14 small confirmations feels like progress, not chores.
10. **Download success state** "Downloaded - r-daa-greedy-labels.csv" with the file name. Why: on Windows downloads are silent, and the student wonders whether anything happened.

Not doing: greetings or streaks on the reader (it is a reading surface, and anything that talks interrupts), confetti, sounds.

---

## 1d. Responsive

**Phone (< 640px, coarse pointer)**
- Header: back + title on row 1 (2-line clamp), byline row 2, ... menu stays top-right. "Ask about this" leaves the header (now in the menu), so row 1 holds back, title and menu only.
- Toolbar: **one row**: Prev, PageBox, Next | Zoom % (no -/+ on phones; pinch and double-tap do it) | More. With the placement chip gone this fits in 358px. More holds view, rotate, thumbnails, present, and zoom -/+.
- All controls 44px. The strip stays at 44px hit height.
- Stage height: shrink to the pages (exists). **The stage must not trap scroll**: when the viewport reaches the end of the document, further scroll goes to the page (CSS `overscroll-behavior-y: auto` on the viewport; today the reader swallows the gesture and the aside is hard to reach, `r-full-390.png`).
- Order under the reader: "This page" card, then the "Where these pages go" chip strip.
- ThumbRail: overlay drawer with a scrim (above).
- Present: tap zones as today; HUD counter at bottom with `env(safe-area-inset-bottom)`.
- Review: count chips scroll on one line (no wrap to 2 rows, `rv-filled-390.png`); the page list is 1 column with a 56px thumb; the Fix sheet is a bottom sheet with a sticky title.

**Laptop (1024-1535px)**
- 2-column grid from `xl` (1280). Between 1024 and 1279 the aside goes under the reader as today, but "This page" and "Where these pages go" sit side by side in 2 columns, so the primary action is visible without scrolling far.
- Full toolbar row (no More), tooltips with key hints (`Ctrl` or `Cmd` detected).

**Big screen (>= 1536px, incl. 1920x1080 at root zoom)**
- Aside widens to 22rem; the reader centres the page with the stage at full height (exists).
- ThumbRail **on by default** at >= 1536px wide (remembered per device once toggled). There is room, and thumbnails are the fastest way through a 100-page deck.
- Cap the page width at 1100 CSS px in fit-width so lines stay readable on 4K (`r-filled-1920.png` shows 137% fit-page, which is fine for slides; documents in fit-width get the cap).

---

## 1e. Top 5 problems today (worst first)

1. **A hand fix is half-honoured and cannot be undone.** After "Wrong topic? -> Dijkstra" the card still says "81% sure" next to the topic you just chose. The success line is easy to miss, there is no undo, and on a shared file the fix lives only in component state, so it is lost on refresh. Evidence: `r-moved-1440.png`, `r-wrongtopic-1440.png` (the current topic is offered as a choice, module chips read "M1 M2 M4" with no names, and there is no cancel). Fix: Fix panel spec and touches 2 and 3. Persist shared-file fixes through the same `placement` path as local files, or say "Saved on this device" when it cannot.
2. **Loading lies and flashes.** Undrawn pages are white slabs with grey numbers inside dark decks. The zoom readout jumps (103% -> 92% on laptop, 39% -> 35% on phone). The bottom loading pill showed as an empty black capsule in the 300ms shot. Evidence: `r-loading-390.png`, `r-loading-1440.png` vs `r-filled-1440.png`. Fix: colour-matched placeholders, "Fit" until measured, pill content mounted with the pill.
3. **Review removes rows with no transition and hides a dangerous bulk action in plain sight.** "Looks right" makes the card vanish and the grid jumps. "Mark every page as checked" sits next to Download with equal weight, turns every guess into a label in one tap, has no undo, and looks the same when disabled. Evidence: `rv-filled-1440.png` -> `rv-looksright-1440.png`, `rv-allchecked-1440.png`.
4. **Teal is spent on things that are not actions**, so the real primary action loses its pull. Teal shows on the High chip, "Checked", the progress cells, "Moved. Thanks", the load cells, and the "known" tick. Evidence: `rv-filled-1440.png`, `rv-allchecked-1440.png`, `r-moved-1440.png`. Fix: colour roles in section 0. The shared `Tick` colour is app-wide, so raise it with the design system owner rather than forking it here.
5. **Phone layout spends the first screen on chrome, and the reader traps scroll.** There are two "Ask" buttons in the header, the placement chip wraps the toolbar to two rows, the More menu shows an "F" key hint and wraps "Present full screen", and the "This page" primary action sits below a chip strip you only reach by scrolling past the reader. Evidence: `r-filled-390.png`, `r-moremenu-390.png`, `r-full-390.png`, `r-wrongtopic-390.png` (Fix chips are h-8 = 32px, under 44px).

Also seen, smaller: the hover on placement rows is nearly invisible (`r-hover-1440.png`); the page strip is N tab stops; review uses the expanded sidebar while the reader uses the folded strip, so the layout shifts 224px between them (`rv-filled-1440.png` vs `r-local-1440.png`); the raw file name "r-daa-greedy" is shown as the title for local files (strip `.pdf` and replace `-`/`_` with spaces for display only).

---

## Constraints check

- Palette unchanged (dark; teal only for primary action and focus ring; copper only for "not sure"). Fonts are Manrope, Newsreader and JetBrains Mono. No gradients, no bounce (every curve above is non-overshooting), no three-card grids added.
- Motion: 90-240ms for all UI; nothing blocks input (animations run on `transform`, `opacity` and `grid-template-rows`, and clicks are never disabled during a transition); reduced motion handled per row.
- Touch targets 44px on coarse pointers throughout (fixes the h-8 chips). Text contrast: ink-3 on sheet is about 7:1 and copper-ink on sheet is about 6:1 (measure with `scripts/a11y.mjs` after the change; do not trust a screenshot).
- Universal: no country, timezone or date order hard-coded. "Module" and "topic" come from the curriculum data. Nothing here reads a portal or asks for a portal password.

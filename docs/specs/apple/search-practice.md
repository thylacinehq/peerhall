---
screen: Search + practice
routes: /search, /practice/:nodeId
source: prototype/src/features/search/{SearchPage,SearchSidebar,state}.tsx, prototype/src/features/practice/PracticePage.tsx, prototype/src/styles/index.css
evidence: C:\Users\rishi\AppData\Local\Temp\claude\s\255819453165\scratchpad\shots\ (lap = 1440x810, ph = 390x844, big = 1920x1080)
date: 2026-12-14
---

# Search + practice: Apple-grade spec

One idea runs through both screens: **search finds the gap, practice closes it.** Today they don't connect. Search tells a student "you are shaky on this module" and then gives them no way to practise it. Fix that bridge first. Polish comes after.

Hard rules (apply to every row below):
- Dark palette stays. **Teal (`--verdigris`) = primary action only**: one filled button per view, plus the focus ring. It is NOT used for "correct", progress fill, or status chips.
- **Copper = "not sure" only**: the Guessing confidence, "I don't know" skips, and the "Not in your sources" stamp. It is NOT used for wrong answers or for "you were sure".
- "Right" and "wrong" are told by **ink weight, glyph and label**, never by hue alone.
- Motion tokens (add to `:root` in `styles/index.css`):
  - `--ease-out: cubic-bezier(0.22,1,0.36,1)` (exists)
  - `--ease-settle: cubic-bezier(0.2,0.8,0.2,1)` (release / settle, no overshoot)
  - `--t-press: 90ms`, `--t-fast: 120ms`, `--t-base: 180ms`, `--t-slow: 240ms`
- Every new `.anim-*` class gets added to the existing `@media (prefers-reduced-motion: reduce)` block (duration 1ms). The `.press` scale is removed under reduced motion. Indeterminate progress (`.anim-cell-wait`) keeps moving on purpose.
- No animation delays input. Every state change applies right away, and animation only decorates the new state. Nothing waits for an `animationend`.
- Touch targets >= 44px (use `.hit` / `.btn`). Text contrast >= 4.5:1. The placeholder `--ph` is at about 3.7:1 on `--sheet` today, so in dark mode raise it to `oklch(0.66 0.008 70)`.
- Universal scope: format dates with the user's locale (`toLocaleDateString(undefined, …)`, not `'en'`), never assume a week order or timezone, and never write "semester". Peerhall never asks for portal passwords and never scrapes.

New shared utilities (CSS, `@layer components`):
```css
.press { transition: scale var(--t-press) ease-out; }
.press:active { scale: .97; }
.press:not(:active) { transition: scale 160ms var(--ease-settle); }
@media (prefers-reduced-motion: reduce) { .press:active { scale: 1; } }

@keyframes appear-x { from { opacity:0; translate:12px 0 } to { opacity:1; translate:0 0 } }
.anim-card { animation: appear-x 200ms var(--ease-out) both; }

@keyframes strike { from { scale: 0 1 } to { scale: 1 1 } }        /* wrong-pick strike line */
@keyframes draw   { to { stroke-dashoffset: 0 } }                  /* check glyph */
.anim-stagger > * { animation: appear 180ms var(--ease-out) both; animation-delay: calc(min(var(--i,0), 5) * 30ms); }
```

---

## a. Structure

### /search: laptop (>= 1024px)

```
AppRail (existing)
SearchSidebar 272px                       [CHANGE: becomes the scope control + recents; no more static explainer tiles]
  header: "Search" / "Every page, past question and answer"
  ScopeList  role=radiogroup "Where to look"     P1  (replaces the in-content ScopeRow at lg+)
    ScopeOption x3 (Your class / Your college / All KTU)
      label, one-line description, count (mono, tabular), selected state
  RecentList "Recent"                            P2  (moved here from Start at lg+)
    RecentItem x<=8 (tap = run, x = forget one)
    "Forget all" tertiary
  Footnote: private groups never searched; "/" shortcut   P3
Main column (max 56rem, centred)
  SearchField (sticky top-0)                      P1
  IndexingLine (only while local files index)     P2  NEW
  [query empty]  Start
    TryList (demo only)                           P3
    AskedMost "Asked most in past papers"         P2
  [query present]
    ScopeRow (phone/tablet only, < lg)            P1
    WidenLine                                     P2  [CHANGE: inline text line, not a bordered tile, unless current circle = 0]
    CorrectionLine "Showing Dijkstra · search djikstra instead"   P2  NEW
    KindChips role=group "Show"                   P2
    TopicCard (pasted question)                   P1  [CHANGE: adds Practise]
    Results <ol>                                  P1
      PageResult | PyqResult | KeptResult | MessageResult
    Nothing (empty state)                         P1
```

### /search: phone (< 768px)
Same main column without the sidebar. The ScopeRow stays in-content (horizontal scroll), and Recent stays inside Start. The SearchField is sticky at the top. A hairline appears under it once the page scrolls (see per-element table).

### /practice/:nodeId

```
FocusShell (bg paper, no app rail)        [CHANGE: anchored to top at md+ (padding-top clamp(24px,8vh,96px)), not vertically centred]
  PracticeTile (main)
    Header
      Crumb "DAA · Module 3 · 1 of 3"     P2
      CloseButton                         P1
    SessionStrip role=progressbar         P1  [CHANGE: ink fill, per-card result glyph]
    CardStage (keyed per card)            P1
      Prompt h1
      OptionList role=radiogroup
        Option x n
      ConfidenceSegment "How sure?"       P2
      ActionBar  [I don't know] [Check]   P1  (sticky bottom on phone)
      FeedbackPanel (after check)         P1
        Stamp (Kept / Not in your sources)
        Fix text + source tags
        CalibrationLine ("You were sure…") 
        ComesBackLine ("Back on Tuesday…")
        NextBar [Next] (sticky bottom on phone)   [CHANGE: sticky like ActionBar]
    SummaryStage (finished)               P1  [CHANGE: per-card breakdown]
  SideTile (lg+ only)
    ModuleCard: tick, code, name, "Last time: 3 of 7 right, 2 days ago"   [CHANGE: history replaces the empty placeholder tile]
    SessionList: per card result
    KeptCard (appears only after first check)  [CHANGE: placeholder tile removed]
  NoDeck state                            [CHANGE: offers pages + ask, not only Back]
```

**Remove / merge / move**
1. **Remove** the three static circle tiles in `SearchSidebar`. They look like buttons (border, selected outline) but do nothing (lap-01-start.png). Replace them with the real `ScopeList` radio control, and hide `ScopeRow` at lg+ so scope is never shown twice.
2. **Merge** `Widen` into one quiet line under the scope. It becomes a full bordered tile only when the current circle has 0 results (that is the one case where it is the main message).
3. **Move** Recent into the sidebar at lg+. The empty-query main column then holds only "Asked most" (plus Try in demo), so it stops being two equal cards side by side.
4. **Remove** the "A kept answer on this module opens here once you answer" placeholder tile (lap-20-practice.png). It is a large empty box that makes a promise. Show the kept card only once it exists.
5. **Add** the search to practice bridge: `TopicCard` and `PyqResult` link to `/practice/<nodeId>` when `practiceCards` has cards for that node.
6. **Fix** where practice exits go. Close and "Back home" return to where the student came from (`location.state.from`, else `/classroom/<subject>#node`). Today Close goes to classroom and "Back home" goes to /today, even when the student came from search.

---

## b. Per-element detail

Legend: dur/ease = the motion that element owns. RM = reduced-motion fallback. "n/a" = state does not exist.

### Search

| element | rest | hover | press | focus | disabled | loading | success / error | enter | exit | dur + easing | RM |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **SearchField** (label wrapper, input becomes `<textarea rows=1>` auto-grow to 4 lines) | 52px pill, `border-rule bg-sheet`, icon ink-2, placeholder "Search, or paste an exam question" | border `ink-3` | n/a | border `verdigris` + 3px ring `verdigris/25`; caret at end | n/a | n/a | n/a | none (it is the page) | n/a | border/ring 120ms ease-out | colour change only |
| SearchField multi-line | when text wraps (pasted question), radius goes 26px -> 18px and height grows by line | same | n/a | same | n/a | n/a | n/a | height animates | shrinks back on clear | height 160ms `--ease-settle` | instant height |
| SearchField keys | Enter = remember query (no newline); Shift+Enter = newline; Esc = clear, second Esc = blur; ArrowDown with caret at end = focus first result | | | | | | | | | | |
| SearchField sticky (phone + laptop) | `sticky top-0 z-10 bg-paper pt-3` | n/a | n/a | n/a | n/a | n/a | n/a | 1px `border-rule` hairline under it fades in once `scrollY > 4` | fades out at top | opacity 120ms | instant |
| ClearButton (x) | 32px circle drawn, 44px hit, ink-2 | `bg-paper text-ink` | `.press` | ring | n/a | n/a | after clear, focus returns to field | fades + scale .9 -> 1 when text appears | reverse | 120ms ease-out | opacity only |
| IndexingLine (NEW) | one line under field: "Reading 2 of 5 files from this device" + 3-cell strip, ink-2 13px | n/a | n/a | n/a | n/a | the current cell uses `.anim-cell-wait`; done cells ink | when done, it reads "5 files ready" for 1.2s, then collapses | `anim-appear` | height to 0 + fade, 180ms | 180ms ease-out | collapse instant; the cell-wait still pulses (intentional) |
| **ScopeOption** (sidebar, lg+) role=radio | row 56px min, `rounded-[14px]`, label 13px semibold, description 12.5px ink-2, count right in mono tabular | `bg-[var(--fill)]` | `.press` (0.985 here, the row is wide) | 2px ring verdigris | n/a | count shows `–` until the first search | selected: `bg-paper border-ink-2`, 3px ink bar on left edge | none | none | bg 120ms; left bar `scale-y 0 -> 1` 180ms `--ease-out` from the centre | bar appears instantly |
| ScopeOption count change | mono `tabular-nums` | | | | | | number crossfades when it changes | old fades up -4px, new fades in from +4px | | 120ms ease-out | instant swap |
| ScopeOption keys | Arrow Up/Down move + select (roving tabindex); Home/End | | | | | | | | | | |
| **ScopeRow** (< lg) chips + chevrons | 32px drawn / 44 hit, ink-2 13px + mono count | `bg-[var(--fill)] text-ink` | `.press` | ring | n/a | n/a | selected `bg-[var(--fill)] font-semibold text-ink` | none | none | bg 120ms | instant |
| **WidenLine** (default) | text line 13.5px: "4 more in other KTU colleges · **Look there**" (link part `text-verdigris-ink underline-offset-4`) | link underlines | `.press` on link | ring on link | n/a | n/a | n/a | `anim-appear` when it first appears for a query | fade 120ms | 180ms ease-out | instant |
| WidenLine (current circle = 0) | bordered tile `border-verdigris/50 bg-verdigris-soft/40` (existing look): "Nothing in your class yet. 4 in other KTU colleges." + "Look there" | border verdigris | `.press` 0.985 | ring | n/a | n/a | n/a | `anim-appear` | fade | 180ms | instant |
| **CorrectionLine** (NEW) | "Showing results for **Dijkstra**. Search *djikstra* instead" 13px ink-2; second part is a link | link underline | `.press` | ring | n/a | n/a | n/a | `anim-appear` | fade 120ms | 180ms | instant |
| **KindChip** (aria-pressed) | 32px drawn / 44 hit, `border-rule text-ink-2` + mono count | `border-ink-3 text-ink` | `.press` | ring | a chip whose count is 0 is hidden, never disabled | n/a | selected `bg-ink text-paper`, count `text-paper/70` | none | none | bg + colour 120ms | instant |
| KindChip row overflow (phone) | horizontal scroll with a 24px right fade mask (`mask-image: linear-gradient(to left, transparent, black 24px)`) so "Messag…" never looks cut by accident (ph-03-results.png) | | | | | | | | | | |
| **TopicCard** (pasted question) | tile; "This looks like a question on" / code + topic h2 / "Came 3 times in past papers. You are **shaky** on this module." | n/a | n/a | n/a | n/a | n/a | n/a | `anim-appear` | n/a | 180ms ease-out | instant |
| TopicCard actions (CHANGE) | If the node has practice cards **and** the state is shaky or due: primary **"Practise 3 cards"** -> `/practice/<id>` (state.from = current URL), secondary "Open the pages on it", tertiary "Ask your class". Otherwise primary = "Open the pages on it", secondary "Ask your class", and tertiary "Practise" only if a deck exists. **Exactly one teal button.** | btn hover existing | `.press` | ring | n/a | n/a | n/a | in with card | | | |
| "shaky" word in TopicCard | `font-semibold text-copper-ink` stays: shaky is the "not sure" state | | | | | | | | | | |
| **Result card** (all kinds, outer) | `rounded-tile border-rule bg-sheet p-4 sm:p-5` | `border-ink-3` | `.press` at 0.99 only on whole-card links (Pyq, Kept, Message) | ring on the card | n/a | n/a | n/a | list uses `.anim-stagger` with `--i` = index; only items that newly mount animate (keys stay stable, so an item already visible never re-animates on a keystroke) | removed items vanish without animation | 180ms ease-out, 30ms stagger, max 150ms total | no stagger, instant |
| PageResult title link | 15px semibold, 2-line clamp | underline | n/a | ring | n/a | n/a | n/a | | | | |
| PageResult page row (button) | `p 6` mono label (w-10 on phone, w-12 laptop), topic 13px medium, snippet 2 lines ink-2 | `bg-paper` | `.press` 0.99 | ring inset | n/a | n/a | n/a | | | bg 120ms | instant |
| PageResult snippets (CHANGE) | dedupe **near**-duplicates: drop a snippet whose token set overlaps an already-shown one by > 60% (today p 6 and p 4 show the same sentence, lap-03-results.png). Highlight whole words: extend `<mark>` to `\w` boundaries ("edge **weights**", not "**edge weight**s", lap-09-question.png) | | | | | | | | | | |
| "and 11 more pages in this file" | becomes a tertiary link "11 more pages" -> `/notes/<id>?q=<query>` (opens with in-file search) | underline | `.press` | ring | | | | | | | |
| PyqResult | existing layout; footer adds tertiary "Practise" link when a deck exists for `pq.nodeId` | as card | as card | ring | | | | | | | |
| KeptResult chip "Kept answer" | CHANGE: `bg-sunk text-ink border-rule` + the existing Stamp style, **not** verdigris-soft (teal is for actions) | | | | | | | | | | |
| **Nothing** (empty) | tile with StateView. CHANGE: no cube icon. Use the search glyph with a 1px diagonal slash, ink-3 | n/a | n/a | n/a | n/a | n/a | n/a | `anim-appear` | n/a | 180ms | instant |
| Nothing: suggestion rule (CHANGE) | offer "Search 'X'" only when every query token is within edit distance <= 2 of the suggestion's tokens. "zzqxv blorf" -> "block" must NOT happen (lap-10-nothing.png); gibberish gets the no-suggestion copy | | | | | | | | | | |
| Nothing: buttons | primary "Ask your class instead" (or "Search 'X'" when a valid suggestion exists, with Ask as secondary). The ask sheet gets `nodeId` from the topic match, else **no node** (remove the hard-coded `'s5'` fallback) | btn | `.press` | ring | | | | | | | |
| **AskedMost** row | 44px min, code mono w-14, topic, `3×` mono right | `bg-paper` | `.press` 0.99 | ring | n/a | first visit before data: 4 skeleton rows `.skel` with the same widths as real rows (code 48px, topic 60%, count 20px) | | `.anim-stagger` once on first paint | | 180ms / 30ms | instant |
| TryItem (demo only) | existing bordered pill | `border-ink-3` | `.press` | ring | | | | | | | |
| **RecentItem** | icon + text truncate, 40px row + x button (44 hit) revealed on hover (always visible on touch) | `bg-paper`, x fades in | `.press` 0.99 | ring; x reachable by Tab | n/a | n/a | forgetting one: row collapses | none | height 0 + fade | 180ms ease-out | instant remove |
| "Forget all" | tertiary, ink-2 12.5px | ink | `.press` | ring | hidden when empty | | then reads "Forgotten" for 1.5s | | | 120ms | instant |
| `/` shortcut (global) | focuses SearchField from anywhere, selects existing text | | | | | | field ring appears (existing focus style) | | | | |

### Practice

| element | rest | hover | press | focus | disabled | loading | success / error | enter | exit | dur + easing | RM |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **FocusShell** | `items-start`, `padding-top: clamp(24px, 8vh, 96px)` at md+. **Never vertically centred**: centring makes the whole bento jump 60px between states (lap-20 y=100, lap-23 y=40, lap-27 y=98) | | | | | | | page `anim-appear` once | n/a | 180ms | instant |
| Crumb | `label-caps ink-2`: "DAA · Module 3 · 1 of 3"; done -> "· done" | | | | | | | | | | |
| **CloseButton** | 40px drawn / 44 hit, ink-2 | `bg-sunk` | `.press` | ring | n/a | | Esc also closes. Answers are already saved per check, so no confirm. On leave, show toast "Saved. 1 of 3 done." (see slice of life) | | | 120ms | instant |
| **SessionStrip** segment | `h-2 rounded-full`; future = `hatch bg-sunk`; current = `bg-sunk ring-1 ring-ink-2` | n/a | n/a | n/a | n/a | n/a | **right** = solid `bg-ink`; **missed** = `bg-ink-3` with a 2px paper notch in the middle; **skipped** = `bg-copper/70` (not sure) | fill grows `scaleX 0 -> 1` from the left | n/a | 240ms `--ease-out` | instant colour |
| SessionStrip a11y | `aria-valuetext="2 of 3 answered, 1 right"` | | | | | | | | | | |
| **CardStage** | keyed by card id | | | | | | | `.anim-card` (fade + 12px from the right) | none (instant; the new card covers it) | 200ms `--ease-out` | instant |
| Prompt h1 | `clamp(1.25rem,1.1rem+0.7vw,1.6rem)` semibold | | | | | | | in with stage | | | |
| **Option** (role=radio) | min-h 52px, `rounded-[16px] border-rule bg-sunk`, number badge 24px mono ring | `border-ink-3` | `.press` 0.985 | 2px ring verdigris offset 2 | after check: `disabled`, cursor default, no hover | n/a | see the 3 rows below | stagger 30ms in with stage | | border 120ms | instant |
| Option picked (pre-check) | CHANGE: `border-ink bg-[var(--fill)]`, badge `bg-ink text-paper`. Not teal: picking is a choice, not the commit action | | | | | | | badge fills | | 120ms | instant |
| Option = right answer (post-check) | `border-ink border-2 bg-[var(--fill)]`, check glyph ink, SVG stroke draws in, plus a visible label "Right answer" 12px ink-2 at the end | | | | | | | stroke-dashoffset 1 -> 0 | | 200ms ease-out, 60ms after check | glyph shows instantly |
| Option = your wrong pick | text `ink-2` with a 1.5px ink-2 strike line drawn L to R (pseudo-element, `strike` keyframe, origin left), label "Your pick" 12px. **No copper** (today it is copper, lap-23-checked.png) | | | | | | | strike draws | | 160ms ease-out | line shows instantly |
| Option keys | 1..n pick; Enter = Check / Next; Arrow Up/Down move within radiogroup | | | | | | | | | | |
| **ConfidenceSegment** "How sure?" | pill group 36px drawn / 44 hit: Guessing / Fairly / Sure; unselected ink-2 | `bg-sunk text-ink` | `.press` | ring | hidden after check | | selected: **Guessing = `bg-copper-soft text-copper-ink`** (not sure); Fairly / Sure = `bg-ink text-paper` | thumb slides between options (absolutely positioned pill, `translate-x`) | | 180ms `--ease-out` | thumb jumps |
| ConfidenceSegment keys | G / F / S when focus is not in a text field; laptop shows small kbd hints | | | | | | | | | | |
| **"I don't know"** | `btn-tertiary h-11`, ink-2 | ink | `.press` | ring | n/a | | marks the card skipped (copper in strip and session list) | | | 120ms | instant |
| **Check** | `btn-primary h-11 px-7`. Disabled state reads "Pick an answer" with a dashed ink-3 border (existing) | verdigris-ink | `.press` | ring | until something is picked | n/a | on click the label swaps to "Next" in the NextBar (same position, so the thumb doesn't travel) | label crossfade | | 120ms | instant |
| ActionBar / NextBar (phone) | **both** `sticky bottom-0` with a `border-t` and `bg-sheet` plus safe-area padding. Today only the pre-check bar is sticky; after check, Next scrolls away with long fixes (ph-23-checked.png) | | | | | | | | | | |
| **FeedbackPanel** | below the options | | | | | | | `anim-appear` | n/a | 180ms ease-out | instant |
| Stamp (Kept) | existing `anim-stamp` | | | | | | | 120ms land | | | 1ms |
| Stamp (Not in your sources) | copper dashed stays (it is the "not sure" family) | | | | | | | | | | |
| Fix text `.kept` | serif body, source tags under it; each source tag links to `/notes/<id>` | tag underline | `.press` | ring | | | | | | | |
| CalibrationLine | "You were sure about this one, so it comes back first." CHANGE: `text-ink font-medium` with a 2px ink left rule, **not copper** | | | | | | | in with panel | | | |
| ComesBackLine | "Back on Tuesday to check it stuck." Weekday from `toLocaleDateString(undefined,{weekday:'long'})`; if more than 6 days away, use `{month:'short', day:'numeric'}` instead | | | | | | | | | | |
| "Ask a human" | `btn-secondary`; opens the ask sheet **over** practice (SheetHost already mounts here) instead of navigating away and losing the session | `bg-rule` | `.press` | ring | | | sheet uses `anim-sheet` | | | | |
| **Next / Finish** | `btn-primary h-11`, autoFocus (existing) | | `.press` | ring | | | | | | | |
| **SummaryStage** | headline mono: "3 done · 1 right · 1 missed · 1 skipped" (numbers count up from 0) | | | | | | | `anim-appear`; numbers count up | | 320ms `--ease-out` (rAF) | final numbers instantly |
| Summary per-card list (NEW) | 3 rows: result glyph (ink check / ink-3 dot / copper dash), first 60 chars of the prompt, "back Tuesday" right in mono | `bg-paper` | `.press` | ring | | | tap opens that card's fix in a sheet | `.anim-stagger` | | 180 / 30ms | instant |
| Summary note | serif italic, existing copy, but generated: "Module 3 stays shaky until these come back right on a later day." | | | | | | | | | | |
| Summary actions | "Three more" primary + "Done" secondary, **both `h-11`** (today 36px vs 44px side by side, lap-27-summary.png). "Done" returns to `state.from` | | `.press` | ring | "Three more" hidden when `remaining = 0` | | | | | | |
| **SideTile ModuleCard** (lg+) | tick + code + name; NEW line "Last time: 3 of 7 right, 2 days ago" from `progress[nodeId]` | | | | | | | | | | |
| SessionList row | 36px pill; future `hatch`; current `border-ink-2` + "now"; answered shows result word **right / missed / skipped** (today all say "answered" in teal, whatever the outcome, lap-25-idk.png) with the matching glyph. Right = ink, missed = ink-3, skipped = copper | | | | | | | | result word crossfades | | 120ms | instant |
| "N right so far" | mono count, crossfade on change | | | | | | | | | 120ms | instant |
| KeptCard | appears only after the first check (no placeholder before it) | | | | | | | `anim-appear` | | 180ms | instant |
| "Read the whole answer" | tertiary; opens kept sheet | ink | `.press` | ring | | | | | | | |
| **NoDeck** state | "No practice cards for Module 3 yet." + primary "Open the pages on it" + secondary "Ask your class for questions" + tertiary "Back" | btn | `.press` | ring | | | | `anim-appear` | | 180ms | instant |

---

## c. Slice-of-life touches

Ranked by value to a student revising the night before an exam.

1. **"Practise 3 cards" right where search says you're shaky.** The student just pasted the exact question they fear. The next tap should test them, not hand them a reading list. This is the single biggest win on the screen.
2. **Honest per-card summary with the return day.** "1 right · 1 missed · 1 skipped. Two come back Tuesday, one Friday." At 1 a.m., knowing what is already scheduled lets them stop worrying and sleep. "3 done · 0 right" alone reads like a grade.
3. **"Saved. 1 of 3 done." toast when closing mid-session**, and on /today the card reads "Pick up Module 3: 2 cards left". Phones die and roommates interrupt, so the student should never wonder whether they lost progress.
4. **Copper only means "I wasn't sure".** Guessing and skips glow copper in the strip. A student can see at a glance which answers were luck, and those are the ones to revisit.
5. **Typo honesty line.** "Showing results for Dijkstra · search djikstra instead." Nobody knows how a name is spelt at midnight. Saying so out loud builds trust, and silent correction erodes it.
6. **Pasted question stays readable.** The field grows to show the whole question (up to 4 lines) instead of cutting it off at "negativ…" (ph-09-question.png), so they can check it pasted right.
7. **"Reading 2 of 5 files from this device"** while local PDFs index. Real numbers, not a spinner: they can see their own notes going in.
8. **Recent searches you can forget**, one at a time or all at once. Shared laptops in hostels are common, and private worries ("arrears rules") shouldn't sit on screen.
9. **Keyboard rhythm in practice:** 1-3 to pick, G/F/S for confidence, Enter to check and Enter again for next, shown once as faint kbd hints on laptop. A whole card takes three keystrokes, so momentum survives.
10. **"Last time: 3 of 7 right, 2 days ago"** in the module card. Seeing yourself improve against your own past, not against classmates, is the healthy kind of motivation.
11. **Empty state with a way forward, not a shrug.** "Nothing matches 'zzqxv' yet. Ask your class, someone may have it on paper." The word "yet" stays: the corpus grows as classmates share.

Rejected on purpose: confetti or celebration on a right answer (it gamifies spaced repetition and slows the next card), streak counters, and time-of-day greetings on this screen (search is a tool; the greeting belongs on Today).

---

## d. Responsive

| | Phone < 768 | Laptop 1024-1599 | Big screen >= 1600 (incl. 1920x1080) |
|---|---|---|---|
| Search layout | single column, sticky field, ScopeRow chips scroll, Recent inside Start, KindChips scroll with fade mask | sidebar = ScopeList + Recent; main 56rem; ScopeRow hidden | sidebar 300px; main column grows to `min(64rem, 100%)`. Results stay one column (no grid): snippets read better long |
| Search field | autofocus only when empty (existing rule kept); `enterkeyhint=search` | autofocus | same |
| Result page-row label | `p 6` column w-10 | w-12 | w-12 |
| TopicCard buttons | full-width stack, primary first | inline row | inline row |
| Practice layout | full-bleed tile, no border; sticky Action/Next bars with `env(safe-area-inset-bottom)`; no SideTile, so a one-line "Module 3 · 1 right so far" appears under the strip | tile + SideTile 19rem from lg; top-anchored | max-w 72rem; SideTile 21rem; prompt clamp tops out at 1.75rem |
| Practice options | 52px min (thumb) | 52px | 56px |
| Kbd hints | hidden (`pointer: coarse`) | shown | shown |

---

## e. Top 5 problems today (worst first)

Screenshots are in `C:\Users\rishi\AppData\Local\Temp\claude\s\255819453165\scratchpad\shots\`.

1. **Search and practice are not connected.** The TopicCard says "You are shaky on this module" but offers only "Open the pages" and "Ask your class". There are 0 `/practice/` links anywhere on the search page at all three sizes, though a `daa-m3` deck exists. Evidence: `lap-09-question.png`, `ph-09-question.png`.
2. **Practice feedback breaks the palette and hides the outcome.** The wrong pick is copper with a strikethrough, "You were sure" is copper, and every finished card shows a teal "answered" whether it was right, wrong or skipped. The summary says only "3 done · 0 right". Evidence: `lap-23-checked.png`, `lap-25-idk.png`, `lap-27-summary.png`.
3. **The practice layout jumps and wastes space.** The centred bento moves vertically between states (tile top at about y 100, then 40, then 98). A large placeholder tile promises a kept answer "once you answer". The summary pairs a 36px "Three more" with a 44px "Back home". Evidence: `lap-20-practice.png`, `lap-23-checked.png`, `lap-27-summary.png`.
4. **Scope is shown three times, and one of them is fake.** The sidebar tiles look selectable but aren't interactive. The ScopeRow repeats them, and the Widen tile adds a third bordered row. On phone, the first result starts about 250px down an 844px screen. Evidence: `lap-03-results.png`, `lap-01-start.png`, `ph-03-results.png`.
5. **Search result quality looks careless.** Near-identical snippets sit stacked (p 6 / p 4). Highlights split words ("edge weight|s"). Gibberish gets a confident "Search 'block'" suggestion. Typos are corrected without saying so. A pasted question is cut off in the one-line field on phone. Evidence: `lap-03-results.png`, `lap-09-question.png`, `lap-10-nothing.png`, `lap-11-typo.png`, `ph-09-question.png`.

Also noted (smaller): the placeholder `--ph` is about 3.7:1 in dark mode; `weekdayIn` hard-codes the `'en'` locale; `Nothing` falls back to the hard-coded node `'s5'`; "Ask a human" navigates away and drops the session; the empty-state cube icon is generic.

## Build order
1. TopicCard + Pyq practise links, plus `state.from` return (problem 1).
2. Practice result states: ink/glyph/label, copper limited to not-sure, per-card summary, equal buttons, top anchoring, placeholder removed (problems 2-3).
3. Sidebar ScopeList, ScopeRow hidden at lg, WidenLine (problem 4).
4. Snippet dedupe, whole-word marks, suggestion threshold, CorrectionLine, auto-grow field (problem 5).
5. Motion utilities + reduced-motion list, then slice-of-life items 3, 7, 8, 9, 10.

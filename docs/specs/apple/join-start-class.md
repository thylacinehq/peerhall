---
screen: Invite preview + start a class
routes: /j/:code (signed out), JoinFlow (name, code, confirm, no code), StartClass wizard (college, programme, stage, division, duplicate, review, requested), NoSyllabus step + NoSyllabusCard
source: prototype/src/features/auth/{InvitePreview,JoinFlow,StartClass,CollegeStep,ClassCard,Centered,NoSyllabusCard}.tsx, src/styles/index.css
date: 2026-12-14
evidence: C:\Users\rishi\AppData\Local\Temp\claude\s\255819453165\scratchpad\shots\ (a-* = 1440 first pass, b-* = 1440 with email guess, c-* = 390x844 touch, d-* = 1920x1080)
---

# Invite preview + start a class

This is the doorway. A student opens a link someone pasted into the class WhatsApp group, often late, often on a phone, sometimes the night before an exam because "the notes are on Peerhall". The screens have one job: get them into the right class in under 30 seconds, and never leave them wondering whether it worked.

What's right today and stays: one column, one question per screen, the class shown before the join, the "no portal password" promise, the combobox's ARIA, and the wording that never shows the details of a duplicate class.

What's wrong: the column jumps on every step, hover states stick on touch, the student loses track of what they've already answered, errors look like body text, and a few lines of copy contradict the buttons under them. Section e lists them.

---

## a. Structure

### Shared shell: the Doorway (replaces `Centered` for these screens)

```
Doorway  <main>  (min-h: 100dvh / var(--zoom), bg paper)
  TopBar            row, h-11, max-w column
    Wordmark        PEERHALL, mono 13px, ink-2                       P3, identity
    AccountChip     right-aligned, signed-in only: "student@... . Sign out"   P3   (MOVED up from the footer)
  Stage             grid; laptop+ = [Question column | Slip column], phone = single column
    Question column max-w 26rem (phone/laptop), 28rem (>= 1600)
      Progress      5-segment strip + "Step 2 of 5" (wizard only)     P2
      StepBody      keyed by step; the only part that animates        P1
      BackLink      wizard only, under StepBody                       P2
    Slip column     laptop+ only, 20rem, sticky top 96px              P2   (NEW: the live class slip)
```

- **Anchor to the top, don't centre.** The column starts at `padding-top: clamp(40px, 12vh, 140px)`. Today `place-items-center` re-centres the column every time the content height changes, so everything jumps between steps (problem 1). Only StepBody changes from step to step. Wordmark, progress and Back stay where they are.
- **Move "Signed in as … Sign out" up into the TopBar** as a small right-aligned chip. At the bottom it moves with every step, and on long lists it ends up below the fold on a phone (c-40).
- **Live class slip (NEW, laptop and up).** A card in the right column that fills in as the student answers: College, then Programme, then the stage label (from `info.label`, never the word "Semester") and number, then Division. Each answered row can be clicked to jump back to that step. On a phone it shrinks to a one-line **SlipLine** under Progress, for example `Periyar College . B.Tech CSE . Semester 5`, truncated with an ellipsis, with the full text in `title`. Because of the slip, the Review step only has to confirm, not show the answers for the first time.

### Screen-by-screen tree (StepBody contents, in priority order)

**S2 Invite preview `/j/:code` (signed out)**
1. Eyebrow: "Invite to a class" (label-caps). Headline: "Is this your class?" Use the same headline as S9 so the two moments feel like one. Replaces "You are invited to join a class".
2. ClassCard, the "admission slip": institution (20px semibold), then the dl rows Programme / Term / Group, then a divider, then the member count. The code goes in the card footer, right-aligned, mono, ink-3, e.g. `DEMO 1234`, so the student can see which link they opened.
3. Primary "Join this class" (teal, h-11, full width).
4. Tertiary "Not my class".
5. When joining: the sign-in panel *replaces* rows 3-4 in the same spot (crossfade, below). The panel's own "We never ask for your college portal password." line is **removed**, because SignInPanel already says it (b-16 shows it twice). Keep "Your invite is saved." as the panel's subtitle.
- Loading: a **skeleton ClassCard** (same box, three `.skel` bars at the heights of the real rows). Replaces the text "Looking up the class".
- Bad or unknown code: headline "This link doesn't open a class". Body copy as today. **Add an inline code field and a "Check this code" button right here** (the same component as S8), so a student with a mangled link can paste a fresh one without leaving the page. Secondary: "Ask my class for the link" (share sheet / WhatsApp, the same handler as S9b).
- Network error: headline, then message, then "Try again" (secondary). The retry button shows its loading state in place.

**S7 Name** ("What should your class call you?")
1. Headline, then subtitle "This is the name your classmates see."
2. Field "Name" (prefilled from Google when it gave one).
3. **NameChip preview (NEW)**: a 28px chip under the field with an initial avatar and the typed name, labelled "Your class sees:". Shown once the field has 1 or more characters.
4. Primary "Continue", **h-11** (today h-9, problem 4).
- **Remove** the "At least 2 letters." helper that shows before the student has typed anything (a-01). Show it only after blur, or after a submit attempt with fewer than 2 letters, as a field error.

**S8 Join your class** (code)
1. Headline "Join your class". Subtitle as today.
2. Field "Class code or link", mono. On paste, extract the code from a `/j/` link and **check it straight away** (no Enter needed).
3. Primary "Check this class", **h-11**.
4. Tertiary "I don't have a code".

**S9 Confirm**: the same body as S2 rows 1-4, with "Yes, this is my class" / "Not mine". Loading uses the skeleton card. Join in flight: the primary button shows the spinner state and the card dims to 0.6 opacity.

**S9b No code yet**
1. Headline "No code yet". Subtitle rewritten to match the button order: "Someone in your class may already have started it. Ask them, or start it yourself. We'll check first." (Today the copy says "ask the group" but the primary button is "Start your class", b-26.)
2. Primary "Start your class".
3. Secondary "Ask my classmates on WhatsApp".
4. Tertiary "I have a code".
- **Remove** the helper line wedged between the buttons ("If your class is already here…"). Its meaning is now in the subtitle.

**Wizard (StartClass)**: one Progress strip over all of it.
- Steps on the strip: College, Programme, {info.label or "Year/Term" until known}, Division, Review.
- Detours (University, Add college, Propose university, programme Not listed / Sent) **stay on segment 1 or 2** and show a sub-label next to the counter ("Adding your college"). Today the counter disappears on detours (c-36, c-38) and on Duplicate/Requested (b-52). Duplicate and Requested show segment 5 with the sub-label "Your class may exist".

1. **College** (CollegeStep)
   - Headline "Which college are you in?" Subtitle as today.
   - EmailGuess card (when it exists): "You're at {name}?", the sub line, then a new reason line in ink-3: "Your email ends in {domain}". Primary "Yes, that's my college".
   - Search label and combobox field.
   - Listbox of college option rows, 56px minimum. "Not confirmed yet" tag. The last row is "My college isn't listed" (dashed).
   - Empty hint, Searching status (skeleton rows, see b), no-match status, error with Try again.
2. **University** (detour): the same Pick component. **Move the "Not listed" row out of the results list** into a tertiary link under it. A dashed row at the same size as real options competes with them (c-36).
3. **Add college / Propose**: form, primary h-11.
4. **Programme**: Pick, local filter. Same "Not listed" treatment as University.
5. **Stage**: headline "Where are you now?". Subtitle is the programme name. A 2-column grid of stage tiles (3 columns at >= 1024 when there are 6 or more stages). "My {label} is not here" goes below as a tertiary link.
6. **NoSyllabus** (in-wizard): headline "{Label} {n} has no syllabus on Peerhall yet". Body as today. **Swap the button priority**: primary "Continue with {Label} {n}" (it is the task), secondary "Tell Peerhall I need it". The secondary turns into an inline confirmation (see b), not a disabled button.
7. **Division**: field, live "Saved as B", primary "Continue" (shows "Checking" while busy).
8. **Duplicate**: headline, body, primary "Ask to join", plus **secondary "Paste an invite link"** that goes to S8. Today the only way out is Back (b-52).
9. **Review**: headline "Start this class?", then the slip (on a phone it is a full card here; on laptop the right-hand slip gets a teal outline and the left column shows only the headline, note and button). Region note rewritten (problem 5). Primary "Start my class".
10. **Requested**: headline, body, a "Last checked {relative}" line (new), secondary "Check now", tertiary "Start over".

**NoSyllabusCard (Today, first run)**: section card. Headline, body, secondary "Tell Peerhall I need this syllabus". The InviteClassmates card comes after. Keep it as is apart from the button states in b and the copy tightening in c.

---

## b. Per-element detail

### Motion tokens (add to `:root` in index.css, next to `--ease-out`)

```css
--ease-out: cubic-bezier(0.22, 1, 0.36, 1);   /* exists: entries */
--ease-press: cubic-bezier(0.2, 0.8, 0.2, 1);  /* release, settle */
--ease-in: cubic-bezier(0.4, 0, 1, 1);         /* exits */
--dur-press: 90ms;  --dur-fast: 120ms;  --dur-ui: 180ms;  --dur-step: 220ms;  --dur-count: 600ms;
```

Global rules for every row below:
- **Hover only under `@media (hover: hover) and (pointer: fine)`.** Wrap `.btn-*:hover`, `row`/`optionRow` `hover:bg-sunk`, and link hovers. This fixes the sticky hover on touch (c-36, c-40, d-45). In Tailwind, use a `hoverable:` custom variant, never a bare `hover:`.
- **Press:** `transform: scale(0.97)` on `:active`, `var(--dur-press) ease-out`. Release is `160ms var(--ease-press)`. Large rows and tiles use scale(0.985), because 0.97 on a 416px-wide row reads as a lurch.
- **Focus:** the existing `:focus-visible` 2px verdigris outline, offset 2px. Inputs: **remove the doubled ring** (border and outline both teal, a-01). `field` becomes `focus:border-verdigris focus-visible:outline-none focus:shadow-[0_0_0_3px_var(--verdigris-soft)]`.
- **Reduced motion:** every translate or scale becomes a plain opacity change at the same duration, capped at 120ms. Press scale is off. Count-ups jump to the final value. Indeterminate waits (`.anim-cell-wait`) **keep moving** (house rule: waiting must look alive).
- **Never block input:** step transitions don't disable the new step while it animates. The outgoing step gets `pointer-events: none` and `inert` for its 120ms exit.

| Element | Rest | Hover (fine pointer) | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | Reduced motion |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **StepBody** (keyed by step) | - | - | - | On enter, focus moves to the step's h1 (`tabIndex=-1`), or to its first field where autofocus applies (fine pointer only, as CollegeStep already does) | - | - | - | Forward: opacity 0 to 1, translate-x 12px to 0. Back: translate-x -12px to 0 | Forward: opacity 1 to 0, translate-x 0 to -8px. Back: +8px. Exit is absolutely positioned so the layout doesn't double up | Enter 220ms `--ease-out`, starting 40ms into the exit. Exit 120ms `--ease-in` | Opacity only, 120ms, no translate |
| **Progress strip** (5 segments, 4px tall, 4px gaps, `rounded-full`) | Done: ink-2. Current: ink. Upcoming: rule | - | - | Not focusable (decorative). The text "Step 2 of 5" stays for screen readers (`aria-live="polite"` on change) | - | - | Review success: all segments turn teal for the 240ms before navigating | The current segment fills left to right (`scaleX` 0 to 1, origin left) | - | 240ms `--ease-out` | Instant colour swap |
| **Live slip** (laptop+) | sheet bg, rule border, rows empty with an ink-3 dash "-" | Answered row: bg sunk, cursor pointer, "Change" link fades in on the right (ink-2, 12px) | Row scale 0.985 | Row focus-visible ring (rows are buttons) | Rows for later steps: not interactive | - | On Review the card border turns teal-outline (1.5px verdigris) | Card fades in when the wizard mounts. A new answer: the value types in as an opacity plus 4px rise on that row only | - | Card 180ms. Row 180ms `--ease-out` | Opacity only |
| **SlipLine** (phone) | 12.5px ink-2 single line, ellipsis | - | Tap opens a bottom sheet with the full slip and Change links | ring | - | - | - | Fades in on the step after the first answer | - | 180ms | Opacity |
| **Primary button** `.btn-primary` (h-11 everywhere on these screens) | verdigris fill, paper text | bg verdigris-ink | scale 0.97 | ring | **Keep** today's dashed outline (it reads as "not yet" without looking broken). Add `aria-disabled` copy via the helper line, not a tooltip | Label swaps to a verb ("Joining", "Starting", "Checking") **and** a 14px ring spinner at the left (border 2px currentColor, 30% track, rotating 700ms linear). Width is locked (`min-width` measured at rest) so the label swap doesn't resize it | Success: a check glyph replaces the spinner for 240ms before the route change (Join, Start). Error: no shake. The error line appears below (see Error line) and the button returns to rest | - | - | Colour 120ms ease-out. Press 90ms in, 160ms `--ease-press` out | Spinner keeps rotating. Press scale is off |
| **Secondary** `.btn-secondary` | sunk fill, ink | bg rule | scale 0.97 | ring | 50% opacity, `cursor:not-allowed` | Same spinner pattern | "Tell Peerhall…": on success, crossfades into an inline non-button line "Thanks, we have your request" with a 12px check (ink-2). It stops being a button, so it doesn't sit there disabled | - | Crossfade 180ms | 120ms colour | Opacity |
| **Tertiary** `.btn-tertiary`, BackLink, "I don't have a code" | ink-2 text, 13-14px semibold | ink, underline offset 3px fades in | opacity 0.7 | ring | ink-3 | - | - | - | - | 120ms | Same |
| **Text field** (`#nm`, `#jc-code`, `#sc-div`, `#sc-name`, search) | rule border, paper bg, `--ph` placeholder | border ink-3 | - | verdigris border plus a 3px verdigris-soft halo (no outline) | 50% opacity | Search: a 14px spinner inside the right edge while a query is in flight (replaces the "Searching" paragraph) | Error: border `--bad`, `aria-invalid="true"`, `aria-describedby` pointing at the error line. Clears on the next keystroke | - | - | Border and halo 120ms ease-out | Same, no transition |
| **Clear button in search** (NEW, shows when the query isn't empty) | 28px circle, ink-3 "x" glyph inside the field's right padding, 44px hit via `.hit` | ink | scale 0.9 | ring | - | Hidden while the spinner shows | - | opacity 0 to 1, scale 0.8 to 1 | Reverse | 120ms `--ease-out` | Opacity |
| **Error line** (all `role="alert"` paragraphs) | **`--bad-ink` text, 13px, 500 weight, a 14px "!" circle glyph before it**. Today it is bold ink, indistinguishable from body (b-24) | - | - | - | - | - | - | opacity plus 4px drop from above (`translate-y -4px` to 0) | opacity out | 160ms `--ease-out` / 120ms `--ease-in` | Opacity |
| **Field helper** ("Saved as B", "At least 2 letters" after blur) | 12.5px ink-3 | - | - | - | - | - | - | Height 0 to auto (use `grid-template-rows: 0fr` to `1fr`) plus opacity, so the button below slides rather than jumps | Reverse | 160ms `--ease-out` | Instant |
| **ClassCard** (S2/S9) | sheet bg, rule border, 20px padding. The code goes in the footer in mono | - | - | - | While joining: opacity 0.6 | Skeleton card: the same box. `.skel` bars 20px (title, 70% width), 3 rows of 14px (40%/55%/30%), footer 13px (35%) | - | Opacity plus 6px rise (`anim-appear`). Skeleton to real is a **crossfade in place** (both absolutely stacked in a grid cell), so there's no height jump | - | 180ms `--ease-out` | Opacity |
| **Member count** | mono ink, "{n} people in this class" | - | - | - | - | - | - | Counts up 0 to n over 600ms `--ease-out` (`requestAnimationFrame`, integer steps). Only on first show, only if n <= 999, otherwise shown directly | - | 600ms | Final value at once |
| **Sign-in panel swap** (S2) | - | - | - | Focus moves to "Continue with Google" | - | - | - | The panel crossfades into the slot the Join/Not-mine buttons held. The container height animates from button-stack height to panel height | Buttons fade out | Height 220ms `--ease-out`. Fade 120ms out, 180ms in | Opacity only, height snaps |
| **EmailGuess card** | sheet card. "You're at X?" 16px semibold, then the sub line, then a new reason line | Card has no hover. Only its button does | (button) | (button) | - | (button spinner while the programme list loads) | - | Fades in **after** the guess resolves, but reserves no space before that. To avoid pushing the search field down, it animates height (0fr to 1fr) plus opacity | Hides when the student types: height to 0 plus fade (today it vanishes in one frame) | 200ms `--ease-out` in, 140ms `--ease-in` out | Opacity, height snaps |
| **Combobox option row** (college / university / programme) | paper bg, rule border, 16px radius, min-h 56 | bg sunk | scale 0.985 | `aria-activedescendant` row: bg sunk **plus a 2px ink-2 inset left bar** (`box-shadow: inset 2px 0 0 var(--ink-2)`). Today it reuses the teal border, and teal is for primary action only (b-33) | - | Skeleton rows while the first query resolves: 3 rows of the same 56px height, with `.skel` bars at 60% and 30% width | - | Results arrive with a **stagger**: each row opacity plus 4px rise, 30ms apart, maximum 5 staggered (later rows appear together with the 5th). Only when the result set *changes identity*, not on every keystroke that returns the same ids | Removed rows: opacity out, 100ms | 160ms `--ease-out` per row | No stagger, opacity 120ms |
| **"Not listed" option** | College step: stays the last listbox row (it is a real choice in the combobox), dashed rule border, ink-2. University/Programme: a tertiary link under the list | bg sunk | scale 0.985 | same left-bar treatment | - | - | - | Comes in with the list | - | as above | as above |
| **"Not confirmed yet" tag** | 11px semibold ink-2 on sunk, rounded-full | - | - | - | - | - | - | - | - | - | - |
| **Stage tile** (`aria-pressed`) | paper, rule border, min-h 48, centred semibold label | bg sunk | scale 0.97 | ring | Stages with no syllabus (when `more` is open): ink-2 label plus a small ink-3 "no syllabus yet" second line | - | **Selected: bg sheet, 1.5px ink border, a 16px check glyph to the left of the label.** Today a thin teal border loses to a stuck hover on a neighbour (d-45: Semester 7 hovered looks chosen, 8 is the real pick) | Tiles fade in as a group (no per-tile stagger, they are one decision) | - | Selection: border and check 120ms `--ease-out`. Advancing to the next step waits **150ms after the tap**, so the check is seen before the step changes | Check appears instantly. The 150ms wait is kept (it's feedback, not decoration) |
| **"My {label} is not here"** | tertiary link | underline | opacity 0.7 | ring | - | - | - | The extra tiles below expand with height 0fr to 1fr plus fade | - | 200ms `--ease-out` | Instant |
| **Review slip** (phone) / slip outline (laptop) | dl rows, k in ink-3 (w-24), v in ink | Rows are buttons: bg sunk plus "Change" | scale 0.985 | ring | - | While "Starting": slip at 0.6 opacity | Success: an `anim-stamp` "Live" stamp (existing 120ms stamp-land, rotate -2deg) lands top-right in verdigris-ink on verdigris-soft; navigate 240ms later | - | - | Stamp 120ms `--ease-out` | Stamp appears with no scale |
| **Region note** | 13px ink-3: "Times in {tz short name, via Intl}, dates written like {sample}." Example: "Times in India Standard Time, dates written like 14/12/2026." Built with `Intl.DateTimeFormat(undefined, {timeZone, timeZoneName:'long'})` and the college's `dateOrder`. Never print the raw IANA id (b-53) | - | - | - | - | - | - | - | - | - | - |
| **WhatsApp / share button** | secondary | as secondary | scale 0.97 | ring | - | - | After the share sheet closes successfully: the label becomes "Sent? Paste the code when it arrives" for 4s, then reverts. Cancelled: nothing | - | - | 180ms crossfade | Opacity |
| **Requested: Check now** | secondary | | 0.97 | ring | - | Spinner plus "Checking" while the request runs | "Last checked just now" updates. Approved: the step changes with the success check on the button, 240ms | - | - | as primary | spinner keeps moving |
| **"Last checked" line** (NEW) | 12.5px ink-3, `aria-live="off"` (visual only) | - | - | - | - | A 6px `.anim-cell-wait` dot before it while the 10s poll is in flight | - | - | - | 900ms (existing) | **Keeps pulsing** (waiting must look alive) |
| **AccountChip** "Sign out" | 12px ink-3 email, then the link in ink-2 | ink, underline | opacity 0.7 | ring | - | "Signing out" | - | - | - | 120ms | Same |

---

## c. Slice-of-life touches (ranked)

1. **The code finds itself on paste.** Paste a whole WhatsApp message ("join our class on peerhall https://…/j/a1b2c3d4 pls") into S8 or the bad-link field: pull out the code, show "Found the code: A1B2 C3D4" (mono, grouped in 4s) and check it at once. *Why: at midnight you copy the whole message, not just the code. Saves a retype and a "this link is not valid" moment.*
2. **The slip builds as you answer.** Each answer drops into the class slip (laptop) or SlipLine (phone). Any row can be clicked to change it. *Why: five questions feel like two once you can see your class taking shape, and a wrong programme gets caught before Review.*
3. **"Your email ends in mgits.ac.in"** under the guess. *Why: a guess with no reason feels like surveillance. A guess with a reason feels like help. One line, and trust goes up.*
4. **"Your class sees: (A) Asha"** chip on the name step. *Why: students worry how they'll look in a class list. Seeing it removes the hesitation over a nickname versus a full name.*
5. **The member count counts up** (0 to 58 over 600ms, first show only). *Why: "58 people are already here" is the reason to join. Letting it land for half a second makes it register, and it costs no time because the button is live straight away.*
6. **Pick up where you left off.** Wizard answers persist in `sessionStorage` (`ph-start-draft`, cleared on create or Start over). On return: a one-line banner over Progress, "Picking up where you left off: Periyar College, B.Tech CSE", with a "Start over" tertiary link. *Why: the WhatsApp detour (ask for the code, come back) kills half-finished forms today.*
7. **Night-aware waiting copy.** On Requested, if the student's local hour is 23:00-05:59: "Most classmates answer in the morning. This page keeps checking, and you can close it." Use the device's local time, never a hard-coded zone. *Why: sets an honest expectation, so nobody refreshes a "pending" screen at 1 am before an exam.*
8. **"Last checked 8 seconds ago"** with the alive dot. *Why: a pending screen that never changes looks broken. Visible polling proves something is happening.*
9. **The "Live" stamp** on Start my class (120ms, then navigate). *Why: starting a class is a small act of leadership. One quiet beat of recognition, using the stamp the app already has, and it doesn't slow the route.*
10. **Bad link, kind exit.** "This link doesn't open a class" with the code field on the same screen, plus "Ask my class for the link" that opens the share sheet with a pre-written message. *Why: a mangled link is the classmate's copy mistake, so don't make the student start over.*
11. **The NoSyllabus confirmation becomes a sentence, not a dead button.** "Thanks, we have your request. We'll load {Label} {n} as soon as we can." *Why: a greyed-out "Thanks" button reads as an error. A sentence reads as being heard.*
12. **The success check holds for 240ms** on Join and Start before the route changes. *Why: the student sees that it worked before the screen changes under their thumb.*

No confetti, no greetings on the form screens, nothing that delays a tap.

---

## d. Responsive

| | Phone (< 640, test 390x844) | Laptop (1024-1599, test 1440x810) | Big screen (>= 1600, test 1920x1080) |
|---|---|---|---|
| Layout | Single column, `px-4`. The slip is the SlipLine under Progress, tap for a sheet (`anim-sheet`) | Two columns: Question 26rem, plus a 20rem sticky Slip with a 48px gap. The pair is centred horizontally and top-anchored. Invite/confirm (no wizard) stay single column, with the ClassCard as the hero | As laptop with the Question column at 28rem and a 22rem slip. Type scales with `clamp()`: h1 `clamp(24px, 1.2vw + 12px, 30px)`, body `clamp(14px, 0.3vw + 10px, 16px)`. Today the 416px island sits in a 1920 void (d-30) |
| Top offset | `clamp(24px, 6vh, 48px)` | `clamp(40px, 12vh, 120px)` | `clamp(80px, 14vh, 160px)` |
| Primary buttons | Full width, h-12 (48px), so they are thumb-sized. Wizard primaries are **sticky to the bottom** with a paper gradient fade behind (`padding-bottom: env(safe-area-inset-bottom)`) on steps whose content is taller than the viewport (Programme list, c-40) | Full width of the column, h-11 | h-11 |
| Autofocus | Off (keeps the keyboard closed so the email guess stays visible, as today) | On for the first field | On |
| Hover | None (gated by media query) | Yes | Yes |
| Stage grid | 2 columns | 2 columns (3 when 6 or more stages) | 3 columns |
| Combobox list | Can scroll the page. The input scrolls to the top of the visual viewport on focus (`scrollIntoView({block:'start'})` inside a block-bodied effect) so results aren't hidden under the keyboard | Inline | Inline |
| Keyboard | `enterKeyHint`: "next" on Name/Division, "go" on Code, "search" on search | - | - |

---

## e. Top 5 problems today (worst first)

1. **The whole column jumps on every step.** `Centered` uses `place-items-center`, so each step re-centres on its own height. The wordmark sits at y=164 (b-30), y=188 (b-33), y=182 (b-42), y=275 (b-52). At 1920 it moves from 370 (d-30) to 317 (d-45). Every "Continue" makes the headline, buttons and Back link jump 20-110px, and the student has to find their place again on each of the 5 steps. Fix: the top-anchored Doorway (section a).
2. **Hover sticks on touch, and selection is weaker than hover.** Bare `hover:bg-sunk` on rows and tiles paints whichever row lands under the previous tap: "Northern Colleges Board" lit up in c-36, "B.Tech Electrical…" in c-40. On the stage grid the hovered "Semester 7" (filled) looks more chosen than the real pick "Semester 8" (thin teal border) in d-45. A student can easily believe they tapped the wrong thing. Fix: gate hover by media query, and give selected tiles a fill, an ink border and a check.
3. **The student loses track of their answers and their place.** The step counter disappears on every detour and on Duplicate/Requested (c-36, c-38, b-52). Answers aren't visible again until Review (b-53). Duplicate's only exit is "Back" (b-52). On big screens the 26rem column floats in empty space (d-30). Fix: Progress that persists through detours, the live slip / SlipLine, and a "Paste an invite link" exit on Duplicate.
4. **Errors and validation look like body copy, and buttons change size from screen to screen.** Errors are bold `text-ink`, with no colour, glyph or `aria-describedby` (b-24). "At least 2 letters." scolds before anything has been typed (a-01). Inputs show a doubled teal ring, border plus outline (a-01, b-30). "Continue" (name) and "Check this class" are 36px tall while every other primary is 44px (a-01 and b-24 vs b-21). Fix: the `--bad-ink` error line, field invalid state, a single-halo focus, h-11 everywhere.
5. **Copy contradicts the buttons, and some of it is jargon.** No-code says "Ask in the class group and paste what they send", but the primary button is "Start your class", and there's an explanatory line stuck between two buttons (b-26). Review prints "times in Asia/Kolkata and dates day first" (b-53). The invite sign-in panel says "We never ask for your college portal password." twice (b-16). The bad-link screen's only action, "Enter a different code", sends the student away from the page instead of giving them a box (b-10). The loading state is a bare line of text, "Looking up the class", where the card will appear. Fix: the rewrites in section a, a skeleton ClassCard, and the inline code field.

### Not reachable in the demo (spec'd from source)
- The NoSyllabus step and the `available`-filtered stage list: demo `stageInfo` returns no `available`, so every stage shows as loaded. A developer should test with a stubbed `available: [1,2]`.
- Network error and timeout (20s) states: spec'd from `usePeek`.

### Constraints checked
Palette unchanged. Teal is only on primary buttons, the focus ring and the Review outline, and **no longer** on active combobox rows or selected tiles. Copper is not used on this screen. Fonts unchanged (Manrope / mono). No gradients except the paper fade behind sticky buttons. No bounce or overshoot: all easings are `--ease-out` / `--ease-press` / `--ease-in` with no overshoot. All motion is 90-240ms apart from the 600ms count-up, which doesn't block input. Reduced motion is covered per row. Targets are at least 44px (h-11/h-12 buttons, `.hit` on links, 48-56px rows). Stage words come from `info.label`, and the timezone and date order come from the college plus `Intl`. Nothing asks for a portal password or reads a portal.

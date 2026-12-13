# Landing + sign-in: Apple-grade spec

Screen: `/` signed out. Files: `src/features/auth/Landing.tsx`, `SignInPanel.tsx`, `EmailCode.tsx`, `HeroDemo.tsx`, `Centered.tsx`, `src/features/legal/ConsentGate.tsx`, motion in `src/styles/index.css`.
Evidence: screenshots in the reviewer's scratchpad `shots/` (names cited below; prefixes `lap` = 1440x810, `ph` = 390x844, `big` = 1920x1080). Reviewed 2026-12-13 against the demo build.

The one job of this screen: get a tired student from "what is this" to "I'm in my class" in under 30 seconds, without a moment where they wonder whether it worked.

---

## 0. Motion tokens (add to `:root` in `styles/index.css`, use everywhere below)

| Token | Value | Use |
|---|---|---|
| `--dur-press` | 90ms | press down |
| `--dur-release` | 160ms | press release, hover |
| `--dur-fast` | 120ms | colour, border, focus ring |
| `--dur-base` | 180ms | appear (already `anim-appear`) |
| `--dur-step` | 220ms | step change inside the card, sheet in |
| `--dur-exit` | 140ms | anything leaving (exits are faster than entries) |
| `--dur-height` | 240ms | card height morph |
| `--ease-out` | cubic-bezier(0.22, 1, 0.36, 1) | entries (exists) |
| `--ease-release` | cubic-bezier(0.2, 0.8, 0.2, 1) | release, height morph |
| `--ease-in` | cubic-bezier(0.4, 0, 1, 1) | exits |

No overshoot anywhere (no bounce). Every animation is `pointer-events`-neutral: input is never blocked during motion. Under `prefers-reduced-motion: reduce`, transforms and translates are dropped, opacity cross-fades are kept at 1ms (the existing rule) except where a row below says otherwise.

New shared utility (one rule, used by every `.btn` and `.hit`):

```css
.btn, .hit { transition: background-color var(--dur-fast), color var(--dur-fast), border-color var(--dur-fast), scale var(--dur-release) var(--ease-release); }
.btn:active:not(:disabled), .hit:active { scale: 0.97; transition-duration: var(--dur-press); transition-timing-function: ease-out; }
@media (prefers-reduced-motion: reduce) { .btn:active:not(:disabled), .hit:active { scale: 1; filter: brightness(0.92); } }
```

Today there is no `:active` style anywhere in the stylesheet (probed: zero `:active` rules), so nothing on this screen answers a tap.

---

## a. Structure (as it should be)

```
main (paper, full height)
  wrap (max 1120px, 2 cols >= lg: 1.1fr | 1fr, align START not center)
    A. Story column
       A1 Wordmark "PEERHALL"                         P3  identity
       A2 H1 headline                                 P1  what this is
       A3 Lede (1 paragraph)                          P2  why it matters tonight
       A4 HeroDemo (decorative, aria-hidden)          P2  proof by example
       [REMOVED] A5 real search form + "Sign in to search" note
    B. Get-started card (section, aria-label "Get started", sticky top 40px on lg)
       B0 Greeting line (time-aware, small)           P3  NEW
       B1 Card title + subtitle (one per step)        P1  title changes with the step
       B2 Step viewport (height-morphing container)   P1
          step "choose":  Google button (primary), Email button (secondary), in-app-browser note
          step "email":   Back, Email field, hint, "Email me a code"
          step "code":    Back, inbox line (+ address), 6 slot code input, resend timer, Open Gmail/Outlook
          step "done":    check mark + "You're in" (400ms, then the gate moves on)  NEW
          inline error/notice slot (reserved, aria-live)
       B3 Trust line "We never ask for your college portal password."  P2  moves BELOW B2, shown in every step
       B4 Invite disclosure "Have an invite code?"    P3  collapsed by default (button), expands to field + Look up
       B5 Footer links Terms · Privacy                P3
  C. Consent sheet (portal, modal) - opened by first tap on Google/Email
       C1 Title, C2 subtitle, C3 age radios (2 large rows), C4 under-18 message,
       C5 terms checkbox row, C6 affiliation line, C7 Accept (primary), C8 hint, C9 "Not now"
```

Changes, with reasons:

1. **Remove the landing search form (A5).** Signed out it can only answer "Sign in to search your class syllabus." (`lap-06-search-note.png`), a dead end 500px away from the sign-in card. It also sits under a fake search box (the HeroDemo), so the page shows two search fields and only one is real. Keep the demo; the demo is the pitch. In the demo build (`auth == null`) the search keeps working, so keep A5 only when `!auth`.
2. **Card aligns to the top of the story column, not centred.** Today the card is vertically centred, so every height change (error, step change, invite error) shifts its top edge: 186px -> 172px on invite error (`lap-05-invite-error.png`), -> 151px on email step (`lap-12-email-empty.png`), -> 118px on code step (`lap-15-code-empty.png`). The thing you are typing into should never move. Use `items-start` and `lg:sticky lg:top-10` on B.
3. **One subtitle per step.** "No password to make. We email a code, or you use Google." stays visible on the email and code steps where it no longer applies (`lap-15-code-empty.png`). B1 becomes per-step: choose = "Sign in to join your class" / "No password to make."; email = "Your email" / "We send a 6-digit code. Any inbox you read works."; code = "Check your inbox" / "Sent to {email}. Works for 10 minutes." Then drop the duplicated "Check your inbox" paragraph inside EmailCode.
4. **Trust line B3 moves out of SignInPanel** and renders once under the step viewport in every step (today it disappears on the email and code steps, exactly when the student is typing personal details).
5. **Invite box collapses (B4).** Most students arrive by an invite link (`/j/`), so the box is a fallback. Collapsed it is one 44px row: "Have an invite code?" with a chevron. That brings the card from 437px to about 330px and puts both sign-in buttons and the trust line inside the first phone screen with room to spare.
6. **Consent sheet takes focus and keeps it** (see C rows). Today focus stays on "Use email" behind the scrim and Tab walks out into the page (probed: after 12 Tabs focus is on "Continue with Google" behind the modal).
7. **Affiliation line (C6) must come from the curriculum record**, not a fixed university name. The string "Peerhall is not affiliated with APJ Abdul Kalam Technological University." is the KTU seed today; for a student on any other curriculum it is wrong. Fall back to "Peerhall is not affiliated with any university." when no curriculum is known (which, on the landing, is always).
8. **HeroDemo rung label** "Everyone on KTU 2024 CSE" is fine in a demo that is all made up, but render it from the demo scene data, never from app constants, so the real landing for another curriculum can swap it.

Priority order on a phone (top to bottom, all within 844px): A1, A2 (2 lines max at 390), B (choose step, collapsed invite), then A3, A4.

---

## b. Per-element detail

Columns: rest | hover | press | focus | disabled | loading | success / error | enter | exit | duration + easing | reduced motion.
"Std press" = the shared `.btn:active` rule above (scale 0.97, 90ms ease-out; release 160ms `--ease-release`). "Std focus" = existing 2px verdigris outline, offset 2px, appears in 120ms (outline-color transition from transparent).

### A. Story column

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success/Error | Enter | Exit | Dur + easing | Reduced motion |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A1 Wordmark | mono 13px ink-2 | none | none | n/a | n/a | n/a | n/a | fade 0->1 with A2 | none | 180ms `--ease-out`, delay 0 | instant |
| A2 H1 | clamp(2.1rem,6vw,3.6rem), 600, -0.03em, max 16ch | none | none | n/a | n/a | n/a | n/a | `appear` (opacity + 6px rise) | none | 180ms, delay 0 | opacity only, 1ms |
| A3 Lede | 15px ink-2, max 44ch | none | none | n/a | n/a | n/a | n/a | `appear` | none | 180ms, delay 40ms | 1ms |
| A4 HeroDemo frame | sheet tile, 3 result rows reserved (fixed height, no CLS) | none (decorative, `select-none`) | none | not focusable | n/a | first 600ms: show scene 0 query fully typed + results, THEN loop (fixes the empty box at load, `lap-01-rest.png`, `big-01-rest.png`) | n/a | `appear` delay 80ms | n/a | typing 50ms/char; result rows 300ms opacity + 6px rise, 120ms stagger; scene cross-fade 300ms | `STATIC_FRAME` (exists, verified `lap-20-reduced.png`); caret static |
| A4 rung chips | outline; lit chip = sunk fill + ink | none | none | n/a | n/a | n/a | n/a | colour fills left to right as rung climbs | n/a | 300ms colour (exists) | instant colour |
| A4 caret | 2px ink bar | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | blink steps(1) 1s, only after typing ends (exists) | static |
| A4 loop | pause when tab hidden (exists) AND when the card has focus-within (student is typing; motion in peripheral vision is distracting) | | | | | | | | | | |
| A5 search (demo build only) | unchanged | | Std press on Search | Std focus | | | | | | | |

### B. Get-started card

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success/Error | Enter | Exit | Dur + easing | Reduced motion |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B card container | sheet, 1px rule, radius tile, p 24 (lg) / 20 | none | none | `:focus-within` border -> `color-mix(rule, verdigris 35%)` | n/a | n/a | n/a | `appear`, delay 60ms | n/a | border 120ms | instant |
| B0 Greeting | 12.5px ink-3, one line above B1 (see section c) | none | none | n/a | n/a | n/a | n/a | fade in with card | n/a | 180ms | instant |
| B1 Title + subtitle | 17px 600 / 13px ink-2 | none | none | n/a | n/a | n/a | n/a | on step change: old text fades out 140ms `--ease-in`, new fades in + 4px rise 180ms `--ease-out`, starting at 100ms (overlap) | as enter | 140/180ms | cross-fade 1ms |
| B2 Step viewport | `overflow: clip`; height animates between steps (measure next step with ResizeObserver, set explicit height, then release to `auto`) | n/a | n/a | n/a | n/a | n/a | n/a | forward step: new content `translate 16px 0 -> 0` + opacity 0->1 | back step: mirror (`-16px`) ; outgoing leaves opposite way | content 220ms `--ease-out`, outgoing 140ms `--ease-in`, height 240ms `--ease-release` | no translate, no height animation, 1ms cross-fade |
| Google button (choose) | primary teal, h44, full width, Google "G" mark 18px at left (monochrome paper colour, not the 4-colour logo on teal) | bg -> verdigris-ink, 120ms | Std press | Std focus | dashed outline (existing `.btn-primary:disabled`) only while `gis === 'idle'` on real builds; label "Loading Google" | label "Opening Google" + 14px spinner ring replacing the G (rotation 700ms linear infinite; this stays alive under reduced motion as a 1.2s opacity pulse) | error -> inline error slot (below) | part of step enter | part of step exit | per tokens | pulse instead of spin |
| Google rendered GIS button (real builds) | Google's own iframe in a min-h-44 slot | owned by Google | owned by Google | owned by Google | n/a | "Signing you in" status under it gets the same spinner | | fade in 180ms when iframe height > 20px (no pop) | | 180ms | instant |
| Email button (choose) | secondary (sunk), h44, envelope icon 16px | bg -> rule, 120ms | Std press | Std focus | `opacity .55`, cursor not-allowed while Google busy | n/a | n/a | step enter | step exit | | |
| In-app browser note | 12.5px ink-2 text + 14px info icon (no copper: copper means "not sure" only) | | | | | | | `appear` | none | 180ms | 1ms |
| Back (email/code) | text button, chevron + label, min-h-44 | ink-2 -> ink 120ms; chevron nudges -2px x | Std press (scale on .hit) | Std focus | n/a | n/a | n/a | step enter | step exit | 120ms | no nudge |
| Email field `#ec-email` | `field` pill h44, `type=email`, `autocomplete=email`, `enterkeyhint=send`, autofocus | border -> ink-3 120ms | n/a | border verdigris + outline (exists) | while sending: `readOnly`, opacity .7 | n/a | invalid: NO native bubble (`lap-13b-email-invalid.png`). Add `noValidate` on the form; on submit with no "@" or no dot after it, show inline error "That email looks incomplete. Check for the @ and the part after it." and set `aria-invalid`, border -> ink (not red: palette has no red; weight + icon carry it). Typo hint: if the domain is one edit away from a common provider list (gmail.com, outlook.com, yahoo.com, icloud.com, hotmail.com), show a tappable "Did you mean name@gmail.com?" line under the field | step enter | step exit | 120ms | instant |
| Hint under email | 12.5px ink-3 | | | | | | | | | | |
| "Email me a code" | primary h44 full; disabled dashed until the field has text | verdigris-ink | Std press | Std focus | dashed (exists) | label -> "Sending the code" + spinner; keep this state at least 400ms even if the API is faster, so the student sees it happened (demo is ~0ms today: `lap-14-sending.png` already shows the code step at +50ms) | success = advance to code step; error = inline error slot | step enter | step exit | | spinner -> pulse |
| Inbox line (code step) | 13px ink-2, address in ink 600 with `break-all` | | | | | | | | | | |
| Code input (6 slots) | ONE real `<input inputmode=numeric autocomplete=one-time-code maxlength=6>` (keep, it is what OTP autofill needs), visually transparent and laid over six 44x52 slot boxes (sunk fill, 1px rule, radius card, mono 22px). Placeholder digits are gone; empty slots show nothing | slot border ink-3 | n/a | the slot at `value.length` gets verdigris border + a 2px caret blinking (steps 1s) | while verifying: slots readOnly, opacity .7 | after 6th digit: slots get a left-to-right sweep (each slot border verdigris, 30ms stagger) while verifying | success: all six borders verdigris, then step "done". Wrong code (no shake, no bounce): slots fade to empty over 160ms, focus returns to slot 1, error line "That code did not match. Check the newest email." (exists as copy) | step enter; slots appear together | | digit entry: digit fades in + scale 0.9->1, 120ms `--ease-out` | digit appears instantly; sweep becomes one 1ms colour change |
| "Sign in" button (code) | REMOVE from the default view: the code auto-submits at 6 digits (exists). Keep a visually hidden submit for Enter. Show the button only after a failed auto-submit, as "Try again" | | | | | | | | | | |
| Resend | text button, `hit`, ink-2; while counting "New code in 0:42" with a 2px progress underline shrinking to 0 over 60s (linear) | ink | Std press | Std focus | counting = disabled, ink-3 (contrast 6.9:1 on sheet, ok) | label "Sending" | sent: status line "New code sent. Use the newest email." (exists) appears with `appear`, auto-hides after 6s with fade 140ms | | | underline linear 60s | underline hidden; text countdown only, updating every 1s (today it ticks at 500ms, harmless) |
| Open mail app link | Shown for gmail/googlemail (exists) AND outlook/hotmail/live (outlook.live.com/mail) AND yahoo (mail.yahoo.com) AND icloud (icloud.com/mail); label "Open Gmail" etc.; opens new tab | underline thickens | Std press | Std focus | | | | `appear` | | 180ms | 1ms |
| Step "done" (NEW) | check mark 28px drawn in verdigris (SVG stroke-dashoffset 1->0), text "You're in." 15px 600 | | | | | | | check draws 320ms ease-out, text fades in at 120ms | whole card content fades 140ms as the next screen (name step) appears | hold 400ms total, then AuthGate proceeds; never wait on the animation for navigation, only for display | check shown already drawn; hold 250ms |
| Inline error slot | `role=alert`, 13px 600 ink, alert-circle icon 14px; min-height reserved 0, height morph via the card | | | | | | | `appear` 180ms | fade 140ms when the field changes (exists: errors clear on input) | | 1ms |
| B3 Trust line | 12.5px ink-3, lock icon 13px | | | | | | | | | | |
| B4 Invite disclosure row | `<button aria-expanded>` h44, "Have an invite code?" 13px 600, chevron right | ink-2 -> ink; chevron +2px x | Std press | Std focus | | | | | | | |
| B4 expanded | chevron rotates 90deg; reveals hint + field + Look up; field gets focus | | | | | | | height 0 -> auto 240ms `--ease-release`, content opacity 180ms delay 60ms | collapse 140ms `--ease-in` | | no height animation |
| Invite field `#ld-code` | mono pill h44, placeholder "Paste a code or link" | border ink-3 | | Std | | | on paste of a full `/j/CODE` URL: extract the code, show it normalised in the field, and enable Look up immediately (no extra validation round) | | | | |
| Look up | secondary h44; disabled when empty (exists) | rule | Std press | Std | `opacity .55` (secondary has no disabled style today; it renders identical to enabled, `lap-01-rest.png`) | label "Looking up" + spinner until `/j/` route resolves | error: inline under field with icon (copy exists) | | | | |
| B5 Terms / Privacy | 12px ink-2 underline, `hit` min-h-44 (exists) | ink | Std press | Std | | | | | | | |

### C. Consent sheet

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success/Error | Enter | Exit | Dur + easing | Reduced motion |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Scrim | `oklch(0 0 0 / .75)` + blur 4px | n/a | inert (exists, keep) | n/a | | | | opacity 0->1 (today it pops in at full strength) | opacity -> 0 | 180ms in / 140ms out | 1ms |
| Sheet (phone) | bottom sheet, radius 14 top, safe-area padding (exists) | | | on open, focus moves to the sheet title (`tabIndex=-1`) so screen readers read "Before you start"; Tab is trapped inside; on close focus returns to the button that opened it | | | | `sheet-up` 24px rise (exists) | translate 0 -> 24px + fade | 220ms `--ease-out` in / 140ms `--ease-in` out | fade only |
| Sheet (lg) | centred 480px modal. Change its keyframe from `slide-in` (24px from the right, a drawer motion on a centred dialog) to opacity + scale 0.98 -> 1 | | | same focus rules | | | | scale-fade | scale 1 -> 0.98 + fade | 220 / 140ms | fade only |
| Sheet height | anchor to the TOP on lg (`top: 15vh` instead of `m-auto`), so the under-18 message grows the sheet downward instead of moving the whole dialog up and down (181 -> 167 -> 194px between `lap-07`, `lap-09`, `lap-11`) | | | | | | | | | | |
| Age radio rows | 2 rows, min-h 52, whole row clickable (exists). Replace the browser radio with a 20px custom ring (1.5px ink-3; selected = verdigris ring + 10px verdigris dot) centred on the first text line (native one sits 3px high today, `lap-07-consent-google.png`) | border ink-3, 120ms | Std press on the row (scale 0.99, rows are big) | Std focus on the row via `:has(:focus-visible)` | | | | | | dot scales 0 -> 1, 160ms `--ease-release` | dot instant |
| Under-18 message | sunk card (exists) | | | | | | | `appear` + height morph | fade 140ms | | 1ms |
| Terms checkbox row | 20px custom box; whole row min-h 44 | | | Std | | | | | | tick draws (stroke-dashoffset) 160ms | instant tick |
| Terms / privacy links | verdigris-ink underline, open new tab (exists) | | | Std | | | | | | | |
| Accept and continue | primary h44 (today it is h36, the `.btn` default: add `h-11`) | verdigris-ink | Std press | Std | dashed (exists); the hint line under it says exactly what is missing (exists, keep) | n/a | success: sheet exits, then the pending action runs (exists). If the action was Email, the card steps to "email" with its own enter, 60ms after the sheet starts leaving | | | | |
| OK, leave (under 18) | primary h44 (exists) | | Std press | | | | | | | | |
| Not now | text button min-h-44 (exists) | | Std press | Std | | | | | | | |
| Escape key | today: inert. Keep inert for the scrim; but Escape SHOULD equal "Not now" when `onExit` exists (a keyboard user otherwise has to Tab to it; a stray Escape costs nothing because nothing was saved) | | | | | | | | | | |

---

## c. Slice-of-life touches (ranked)

1. **"Welcome back" on a returning device.** If localStorage has a last-used sign-in method (store only `'google' | 'email'` and, for email, the address the student typed, never a token), B0 reads "Welcome back. Last time you used Google." and that button gets a 1px verdigris ring; the email step pre-fills the address. Why: at 1am the student does not remember which button they used last month; picking the wrong one makes a second account.
2. **Code arrives, tab title tells you.** While on the code step, `document.title` becomes "Code sent - Peerhall"; when the tab regains focus after being hidden (they went to their mail app), the code field is already focused and a paste of 6 digits anywhere on the page fills it. Why: the round trip to the inbox is the most fragile 20 seconds of the flow; coming back should cost zero taps.
3. **Paste-anything code field.** Accept "123 456", "123-456", or a whole email sentence containing one 6-digit group; extract the digits. Why: students copy from mail previews on phones and get spaces and words.
4. **Time-aware greeting, quiet.** B0 uses the device clock via `new Date().getHours()` (local time, no timezone constant): 5-11 "Good morning.", 12-16 "Good afternoon.", 17-21 "Good evening.", 22-4 "Up late? It is all here when you are in." Why: the late one is the honest one; this product is used the night before an exam, and saying so once, softly, feels like someone noticed.
5. **"You're in." beat (step done).** A 400ms check mark between the code and the name step, instead of the hard cut seen today (`lap-17-verifying.png` is already the name screen 80ms after the sixth digit). Why: without it the student does not know whether the code worked or the app reset.
6. **Resend countdown as a draining underline** with "New code in 0:42". Why: a number counting down alone reads like a penalty; the line reads like progress.
7. **Mail-app shortcut for the student's actual provider** (Gmail, Outlook, Yahoo, iCloud), not only Gmail. Why: one tap to the inbox instead of three.
8. **Did-you-mean on email domains** ("gmial.com" -> "gmail.com"). Why: a typo costs a full 60-second resend cycle and makes them think the app is broken.
9. **Demo shows a filled frame at first paint** and then starts typing. Why: the first impression is currently an empty box with two lines (`lap-01-rest.png`), which reads as broken loading.
10. **Under-18 message keeps its warmth and adds a door**: "Nothing about you has been saved" (exists) plus a link "Read how we plan to include younger students" to `/help`. Why: a 17-year-old first-year should leave feeling expected, not rejected.

Nothing here slows a task: every touch either pre-fills, removes a tap, or appears beside the control without waiting.

---

## d. Responsive

| | Phone (< 640, tested 390x844) | Laptop (1024-1599, tested 1440x810) | Big screen (>= 1600, tested 1920x1080) |
|---|---|---|---|
| Layout | 1 column; order: wordmark, H1, card, lede, demo (exists via `contents` + `order`) | 2 columns 1.1fr / 1fr, gap 64, align START; card `sticky top-10` | same grid, max-width 1200, content block starts at 18vh from top instead of floating in the middle (`big-01-rest.png` has 190px dead space top, 180 bottom) |
| H1 | 2 lines max at 390 ("Everything students / know, one search away." needs clamp min 2rem) | 3 lines | 3 lines, 3.6rem cap |
| Card | full width, p 20; collapsed invite keeps the trust line inside the first screen (today Terms sits at y 606, ok, but code step pushes the invite field off-screen, `ph-15-code-empty.png`) | 472px | 480px max; do not grow |
| Code slots | 6 x 44px with 8px gap = 304px, fits 390 - 2x20 padding - 2x20 card padding = 310 | 6 x 52px, gap 10 | same as laptop |
| Consent | bottom sheet, safe-area padding, max 92dvh scroll (exists) | centred modal 480, top-anchored at 15vh | same |
| Keyboard (phone) | on email/code focus, `scrollIntoView({block:'center'})` inside a block-bodied effect; ensure the primary button stays above the keyboard (use `visualViewport` resize to keep it in view) | n/a | n/a |
| HeroDemo | row height 72 (2-line path) exists; keep | 54 | 54 |
| Zoom | respect existing `--zoom` (1.4 / 2) and `calc(100dvh/var(--zoom))` for any new viewport-height value (`top: 15vh` becomes `calc(15dvh/var(--zoom))`) | | |

---

## e. Top 5 problems today (worst first)

1. **The consent modal does not take or hold focus.** Opening it leaves focus on "Use email" behind the scrim; Tab walks into the blurred page (probe: after 12 Tabs, focus on "Continue with Google" under the modal). Keyboard and screen-reader users cannot tell it opened. It's the legal gate, so this is the worst one. Evidence: `lap-08-consent.png`, `lap-08a-consent-t60.png`.
2. **The sign-in card jumps on every state change.** It is vertically centred, so each step or error moves its top edge (186 -> 172 -> 151 -> 118px) and the field you are typing into slides away. Same for the consent dialog (181 -> 167 -> 194px). Evidence: `lap-01-rest.png`, `lap-05-invite-error.png`, `lap-12-email-empty.png`, `lap-15-code-empty.png`; `lap-07-consent-google.png`, `lap-09-consent-under18.png`, `lap-11-consent-ready.png`.
3. **Nothing confirms success, nothing answers a press.** There are no `:active` styles in the codebase. "Email me a code" shows its sending state for under 50ms in the demo, and the sixth digit hard-cuts to the name screen with no "you're in". The student cannot tell a tap from a miss, or a sign-in from a reset. Evidence: `lap-14-sending.png` (already on code step), `lap-17-verifying.png` (already on name step).
4. **A real search box that cannot search, under a fake one that looks real.** Signed out, the landing search only replies "Sign in to search your class syllabus." far from the sign-in card, right under a demo search field drawn with the same styling. Two search fields, zero working. Evidence: `lap-06-search-note.png`, `ph-01b-full.png`.
5. **Hero demo is an empty box at first paint, and the native email bubble breaks the look.** The proof-of-value tile renders with no results for the first ~2s (two hairlines in a 280px box). An invalid email throws Chrome's grey validation tooltip over the hint and button. Evidence: `lap-01-rest.png`, `big-01-rest.png`, `ph-01b-full.png`; `lap-13b-email-invalid.png`.

Also noted (fix while there): "Accept and continue" is 36px tall (below the 44px drawn size the rest of the card uses; the `::after` hit layer keeps the target legal but it looks smaller than its peers); the disabled secondary "Look up" looks the same as enabled; the subtitle "No password to make..." stays on steps where it no longer applies; the placeholder token `--ph` (oklch .55 on paper .155) measures about 4.0:1, under 4.5 for the "000000" hint that reads as content; the affiliation line hard-codes one university.

---

## Constraints check

- Palette: teal only on the primary action per step (Google, Email me a code, code-slot active state, Accept). Copper unused on this screen. No red introduced; errors use weight + icon.
- Fonts: Manrope + JetBrains Mono (loaded, verified). No Inter/Roboto/Arial.
- No gradients, no bounce, no shake, no three-card grid.
- Motion 90-240ms for UI; the only longer ones are the decorative demo (pauses when hidden or when the card has focus) and the 60s resend underline. Nothing blocks input; navigation never waits on an animation.
- Reduced motion: every row has a fallback; loading indicators stay alive as a pulse.
- Targets >= 44px; text contrast >= 4.5:1 (ink-3 on sheet ~6.9:1).
- Universal: clock-based greeting uses the device clock, no timezone; no country, date order or "semester"; affiliation line and demo rung label come from data.
- No portal scraping, no portal password: the trust line now shows on every step.

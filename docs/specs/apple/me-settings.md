# Spec: Me + Messages + Help (craft pass)

Status: design spec, 2026-12-14. Read-only review of the demo build (v0.16.0). No app code changed.
Routes: `/me`, `/messages`, `/messages/:id`, `/messages/requests/:rid`, `/help`.
Source: `src/features/me/*`, `src/features/messages/*`, `src/features/legal/HelpPage.tsx`, `src/features/legal/DeleteAccount.tsx`, `src/shell/Shell.tsx` (tabs, sidebars), `src/styles/index.css` (tokens, keyframes).
Evidence screenshots: `C:\Users\rishi\AppData\Local\Temp\claude\s\255819453165\scratchpad\me-shots\` (prefix `lap-` 1440x810, `ph-` 390x844, `big-` 1920x1080). The scratchpad can be cleared; re-run the capture if a file is gone.

Hard rules this spec keeps: dark palette unchanged; teal (`--verdigris`) = primary action only; copper = "not sure" only; red (`--bad`) = destructive/overdue only (already the rule in `index.css`); no Inter/Roboto/Arial; no bounce, no purple-blue gradients, no three-card grids; UI motion 120-240ms, never blocks input, always honours `prefers-reduced-motion`; targets >= 44px (`.btn`/`.hit` already extend the hit area); text contrast >= 4.5:1; no hard-coded country, timezone, date order, clock format or "semester"; no portal scraping, no portal passwords.

---

## 0. Motion tokens (add to `:root` in `index.css`, use everywhere below)

| Token | Value | Use |
|---|---|---|
| `--dur-press` | 90ms | scale down on pointer-down |
| `--dur-release` | 160ms | scale back on release |
| `--dur-fast` | 120ms | hover colour, focus ring, small fades |
| `--dur-base` | 180ms | appear, crossfade, row insert (matches `.anim-appear`) |
| `--dur-sheet` | 220ms | sheets, pane slides (matches `.anim-sheet`) |
| `--dur-exit` | 140ms | anything leaving (exits are faster than entries) |
| `--ease-out` | cubic-bezier(0.22, 1, 0.36, 1) | entries (exists) |
| `--ease-soft` | cubic-bezier(0.2, 0.8, 0.2, 1) | press release, switch thumb |
| `--ease-in` | cubic-bezier(0.4, 0, 1, 1) | exits |

New shared class, applied to every `.btn`, switch, list row and segmented option:

```css
.press { transition: transform var(--dur-release) var(--ease-soft), background-color var(--dur-fast) linear, color var(--dur-fast) linear; }
.press:active:not(:disabled) { transform: scale(0.97); transition-duration: var(--dur-press); transition-timing-function: ease-out; }
@media (prefers-reduced-motion: reduce) { .press, .press:active { transform: none; transition-property: background-color, color; } }
```

New keyframes: `exit` (opacity 1 -> 0, translate 0 -> 0 4px, `--dur-exit` `--ease-in`), `draw-tick` (stroke-dashoffset 1 -> 0, 240ms ease-out), `row-in` (opacity 0, translate 0 8px -> 0, `--dur-base` `--ease-out`). Add all three to the existing reduced-motion block (duration 1ms). Skeleton and `cell-wait` stay as they are.

New button variant `.btn-danger`: `bg-bad-soft text-bad-ink hover:bg-[color-mix(in_oklch,var(--bad)_28%,var(--sheet))]`; disabled = same dashed treatment as `.btn-primary:disabled`. Contrast: `--bad-ink` 0.82 on `--bad-soft` 0.30 passes 4.5:1.

---

## a. Structure

### /me ("Your notebook") as it should be

Order is by how often a student needs it, then by risk. Today account/settings sit in the middle and "When you study" is pushed below them with `lg:order-last` (see `lap-me-bottom.png`). Fix the order in the DOM, not with `order-*`.

1. **Header** (P1)
   - H1 "Your notebook" (keep).
   - Identity line: name · college · class label from the real profile. The demo must show the name the student typed (it shows "Aditi Nair" after signing up as "Meera", `lap-me.png`).
   - Context line (new, slice-of-life 1): one sentence, see section c.
   - Privacy chip "Only you can see this page" (keep, one place only). **Remove** the duplicate lock card in `MeSidebar` and the sidebar subtitle "Only you can see this": the promise is said three times on one screen today.
   - Phone only: sticky jump row under the header (see d).
2. **Region: Notebook** (`<section aria-labelledby>`, P1)
   - Tile "What your guide has noted" (2 cols on laptop): slips + "Tell the guide something" (keep, including the Fold).
   - Tile "Your guide's next note" + tone segmented control (keep).
   - Tile "Marks" (keep) + "Add a mark" (rename from "+ Add a Series 2 mark": the exam name comes from the class's exam calendar, never a literal).
   - Tile "This week" sentence + "Explained by you". **Move** "Download everything" out of this tile into Account.
   - Tile "When you study" heat map: **move** to directly after "This week" (full width). Remove `lg:order-last`.
3. **Region: People** (P2)
   - Messages entry row (keep `MessagesEntry`, restyle as a list row, see b).
   - Group invites (keep; renders nothing when empty).
   - Invite classmates (REAL only, keep).
4. **Region: Settings** (heading "Settings", P2). **Split out** of "Your account and data":
   - "What Peerhall uses": the two consent switches.
   - "Show everything" switch (+ "Start the calm first week" when legacy). Same row layout as the consent switches at every width (on phone it currently drops the switch onto its own line, `ph-me-bottom.png`).
5. **Region: Account and data** (heading "Account and data", P3), a grouped list, one row per action, label left, control right:
   - "Download a copy of your data" -> secondary button "Download". Status line below.
   - "This device" storage row (new): `navigator.storage.estimate()` usage, e.g. "Notes saved for offline reading: 48 MB". Button "Clear saved files" (secondary). Hide the row if the API is missing.
   - "Sign out" -> secondary button.
   - "Sign out everywhere" (real accounts only) -> tertiary button; confirm in a Sheet, never `window.confirm`.
   - Separator, then the danger row on its own: "Delete account" with one line of what goes, button `.btn-danger` "Delete account". It must never sit beside Sign out with the same look (`lap-me-switch-after.png`).
6. **Footer** (P4): not-affiliated line, legal links, version (keep). "Report a problem" stays here and also gets a row in Account ("Get help or report a problem" -> `/help`).

`MeSidebar` (laptop) jump list becomes: What the guide noted · Next note and tone · Marks · This week · People · Settings · Account and data. Each anchors to the region id.

### /messages

- **Inbox pane** (P1): title "Messages"; one-line rule ("Studies only. Stored, and reviewable if reported." keep); Chats/Requests tabs (keep, keyboard arrows already work); list.
  - Chat row: avatar, name, college chip (non-classmates), last line or "Draft: ..." (new), time. **Add** an unread dot (6px, `--ink`, not teal) and bold last line when unread.
  - Request row (keep) and "You asked" list (keep).
- **Thread pane** (P1):
  - Header: back (phone), avatar, name, relationship line, overflow "Block" (keep as tertiary text button; it opens a Sheet).
  - Log: messages **anchored to the bottom** (`ol` gets `min-h-full justify-end`) so a short thread sits on the composer, not stranded at the top with a 600px void (`big-msg-thread.png`).
  - **Add** day separators ("Today", "Yesterday", otherwise locale weekday + date) using the existing `dayLabel()`, rewritten on `Intl.DateTimeFormat` (see b).
  - **Group** consecutive bubbles from one author within 5 minutes: one time stamp under the last of the run; tighter gap (4px vs 10px); only the last bubble gets the tail corner.
  - **Remove** the always-visible "Report" link under every incoming message. Report lives in a per-message action: laptop shows a "Report" text button on row hover/focus-within; phone shows it when the bubble is tapped (tap toggles the meta row). Keyboard: each incoming bubble is focusable (`tabIndex=0`), Enter toggles its meta row.
  - Composer: attach (locked) button, textarea, send. Hint line under it (keep).
- **Request view** (keep layout, `lap-msg-request-open.png`). Block stays tertiary; Decline secondary; Accept primary.
- **Nothing open** (laptop): keep "Pick a chat".
- **Phone navigation fix (critical):** `/messages*` and `/help` belong to the Notebook tab. In `Shell.tsx`, `tabOf()` must map them to `me`, so the Notebook tab never hides there and shows as active. Today the phone tab bar drops Notebook on these routes and the student has no way back (`ph-msg-inbox.png`, `ph-help.png` vs `ph-me.png`). Inside an open conversation on phone, hide the tab bar (the composer becomes the bottom edge, like iMessage).

### /help ("Report a problem")

- Header (keep). Demo notice (keep).
- "What is it about?" radio cards (keep). Pre-select from `?about=` when arriving from a context (e.g. Account row -> `account`, Delete error -> `account`).
- "What happened?", "Another way to reach you" (keep).
- Send row.
- "Other ways" tile: **never render a placeholder** like `[to be added]` (`lap-help-short.png`). If `officerEmail` is unset, the line reads "write to the grievance officer listed on the Privacy notice" with a link.
- Laptop sidebar: use `MeSidebar` (Help is reached from Me), not the class subject tree it shows today. Phone: a back row "< Notebook" at the top.

---

## b. Per-element detail

Shared defaults (apply unless a row says otherwise):
- **Hover** (pointer: fine only): colour shift, `--dur-fast` linear. **Press**: `.press` (scale 0.97, 90ms ease-out; release 160ms `--ease-soft`). **Focus**: existing `:focus-visible` 2px teal outline, offset 2px; appears instantly (no transition on outline). **Disabled**: `cursor-not-allowed`, no hover, no press, `aria-disabled` reason in `title` if not obvious. **Loading**: label swaps to a progressive verb ("Signing out"), width locked with `min-width` from the rest label so the button does not jump, control disabled. **Reduced motion**: all translate/scale removed, opacity fades kept at <= 120ms or cut to 1ms where listed.

### /me

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | Reduced motion |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Page regions (tiles) | `bg-sheet` rounded-tile | none | none | n/a | n/a | Skeleton per tile matching its real shape (slip grid 2x3, bar chart 5 bars, heat 7x4) only if data takes > 300ms | ErrorBox inside the tile, rest of page usable | `row-in`, staggered 30ms per tile, max 6 tiles (180ms total stagger), first paint of the session only | none | 180ms `--ease-out` | no stagger, no translate, instant |
| Privacy chip | outline pill, lock icon teal | none (not interactive) | - | - | - | - | - | with header | - | - | - |
| Jump row chip (phone) | `btn-secondary` h-9 | `bg-rule` | `.press` | ring | - | - | active chip = `bg-ink text-paper` while its region is in view (IntersectionObserver) | none | - | colour 120ms linear | same |
| Slip (guide note) | card | border `--ink-3` 120ms | none (buttons inside take press) | focus-within: border `--ink-3` | - | - | "Not right"/Delete: Fold (existing, 420ms ease-in) then the status line "Forgotten..." `anim-appear` | `row-in` when added | Fold, then remaining slips close the gap with height 180ms `--ease-out` (FLIP) | as listed | Fold cut to 1ms (exists); gap closes instantly |
| Slip actions (Why?/Edit/Delete/Not right) | `btn-tertiary` h-8 | `text-ink` | `.press` | ring | - | - | Why? expands `because` with `anim-appear`; collapse uses `exit` 140ms | - | - | 120/180/140ms | opacity only |
| Add note input + Add | pill input; Add `btn-primary` | input border `--ink-3` | Add `.press` | input border teal (exists) | Add disabled until >= 3 chars (today it silently ignores) | - | new slip appears first in grid with `row-in`; input clears and keeps focus | - | - | 180ms | instant |
| Tone segmented | pill track, active `bg-ink` | inactive `text-ink` | `.press` on option | ring | - | - | active pill slides between options (absolute indicator, `translate-x`) | - | - | 180ms `--ease-soft` | indicator jumps, no slide |
| Pencil note (next note) | serif italic | - | - | - | - | - | on tone change: crossfade text, old `exit` 140ms, new `anim-appear` 180ms; underline redraws (existing `pencil-draw`) | - | - | 140+180ms | instant swap |
| Marks bars | hatch bars | bar `--fill` overlay + tooltip "DAA, 26 of 50" | - | bar focusable, same tooltip | - | - | new mark: ghost bar grows from 0 height, 240ms `--ease-out` | bars grow from 0 on first view, 30ms stagger, once per session | - | 240ms | static bars |
| Add a mark (button -> inline form) | `btn-secondary` | `bg-rule` | `.press` | ring | Save disabled until value valid; inline hint "0 to {max}" in `--ink-3` | - | invalid value: field border `--bad`, hint turns `--bad-ink` (not silent as today) | form `anim-appear` | form `exit` | 180/140ms | opacity only |
| Heat map cells | existing | cell outline `--ink-3` | `.press` | ring | - | - | selecting a cell updates the side panel number with count-up | - | - | count-up 400ms ease-out, once | number shows final value |
| "This week" total (2h 48m) | large mono | - | - | - | - | - | counts up from 0 on first view per session | - | - | 400ms `--ease-out` | final value |
| Messages entry row | list row: icon, "Messages", status line, chevron; whole row is the link | `bg-paper` | `.press` (0.99 on rows, not 0.97) | ring on row | - | status line skeleton 1 line | count badge for requests (`bg-ink text-sheet`, keep) | - | - | 120ms | no scale |
| Group invite row | name, inviter, Decline (secondary) Accept (primary) | buttons per default | `.press` | ring | both disabled while busy | pressed button shows "Joining" / "Declining" | Accept: row shows "Joined. Open chat" link for 3s then collapses; error: `role=alert` line under row | `row-in` | height collapse 180ms + `exit` | 180/140ms | instant |
| Consent switch (x2) and Show everything | track 48x28, **off: track `--sunk` border `--rule`, thumb `--ink-3`** (today the off thumb is `--paper` on `--sunk` and nearly invisible, `lap-me-switch-before.png`); on: track teal, thumb `--paper` | track border `--ink-3` | thumb widens 20->24px while held | ring on track | `opacity-60`, `title` says why (legacy) | - | toggles optimistic; if the server call fails, flip back and show "Not saved. Try again." under the row for 4s | - | - | thumb `translate-x` 160ms `--ease-soft` (replace `transition-all` on `left`), track colour 120ms | thumb jumps, colour instant |
| Download (Account) | `btn-secondary` "Download" | `bg-rule` | `.press` | ring | while busy | "Gathering your data" (exists) | success: line "Saved peerhall-my-data.json, {size}" with a 14px tick drawn (`draw-tick` 240ms); demo too (today the demo gives no feedback at all, `lap-me-download-after.png`); partial/error: exists, keep `role=alert` | status `anim-appear` | - | 180/240ms | tick shown static |
| Storage row | "Notes saved for offline reading: 48 MB" | - | - | - | button disabled at 0 B | "Clearing" | "Cleared. Files download again when you open them." | number count-up 400ms | - | 400ms | final value |
| Sign out | `btn-secondary` | `bg-rule` | `.press` | ring | while leaving | "Signing out" (exists) | error: exists | - | page fades out 140ms before navigation | 140ms `--ease-in` | instant |
| Sign out everywhere | `btn-tertiary` | `text-ink` | `.press` | ring | while leaving | "Signing out of every device" | opens Sheet: title "Sign out everywhere?", body "Every phone and laptop where you are signed in, this one too.", buttons "Cancel" (secondary, default focus) + "Sign out everywhere" (secondary) | Sheet `anim-sheet` | Sheet `exit` | 220/140ms | opacity only |
| Delete account (row button) | `.btn-danger` | darker bad-soft | `.press` | ring | - | - | opens `DeleteAccountSheet` | - | - | - | - |
| DeleteAccountSheet confirm | "Delete everything" becomes `.btn-danger` (today it is teal primary, `lap-me-delete-sheet.png`); "Keep my account" secondary **gets initial focus** | per variant | `.press` | ring | both disabled while busy | "Deleting" | error: exists; offer "Get help" link to `/help?about=account` | `anim-sheet` | `exit` | 220/140ms | opacity only |

### /messages

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | Reduced motion |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Chats / Requests tabs | pill track, active `bg-sheet` | inactive `text-ink` | `.press` | ring | - | count badge appears with `anim-appear` | - | - | - | indicator slides 180ms `--ease-soft` | jump |
| Chat row | avatar 40, name, last line, time | `bg-paper` | `.press` 0.99 | ring | - | inbox skeleton: 6 rows of avatar circle + 2 lines (matches real row) | unread: dot + `font-semibold text-ink` last line; draft: "Draft:" prefix in `--ink-2` | new chat arriving: `row-in` at top; reorder by FLIP 180ms | removed (blocked): `exit` + height collapse | 180ms | no FLIP, instant |
| Request row | as now | `bg-paper` | `.press` 0.99 | ring | - | same skeleton | - | `row-in` | after Accept/Decline: `exit` 140ms | - | instant |
| Request Accept / Decline / Block | primary / secondary / tertiary | per variant | `.press` | ring | all disabled while busy | pressed one shows "Accepting" etc. | Accept: navigate to the chat; the first message is already in the log and the composer placeholder reads "Reply about {topic}" | - | request view `exit` 140ms, thread pane `anim-slide` 220ms | as listed | crossfade 120ms |
| Thread pane (phone) | full screen, tab bar hidden | - | - | - | - | thread skeleton: 4 alternating bubble shapes | not-available state: exists | `anim-slide` from right 220ms | back: slide right `exit` 140ms | - | crossfade 120ms |
| Day separator | centred `label-caps`, `--ink-3`, hairline either side | - | - | - | - | - | - | with its messages | - | - | - |
| Bubble (incoming) | `bg-sheet` border `--rule`, tail bottom-left on last of run | laptop: meta row with "Report" fades in | tap (phone) toggles meta row | ring on bubble | - | - | - | new incoming: `row-in` 180ms | - | 180ms | opacity only 120ms |
| Bubble (mine) sending | `bg-sunk`, opacity 0.7, meta "Sending" | - | - | - | - | - | -> delivered: opacity to 1 (180ms), meta crossfades to time | `row-in` from 8px below, starts the instant Enter is pressed (optimistic) | - | 180ms | opacity only |
| Bubble held | **neutral, not copper**: border `--ink-3` dashed, clock icon 13px, meta "Held for review. Delivered if it passes." in `--ink-2` (copper is reserved for "not sure"; today held uses copper, `lap-msg-sent.png`) | - | - | - | - | - | - | crossfade from sending | - | 180ms | instant |
| Bubble blocked (not sent) | dashed `--bad` border, meta `--bad-ink` with alert icon + reason, `role=alert` (exists) | - | - | - | - | - | "Edit and resend" tertiary button puts the text back in the composer | `row-in` | - | 180ms | instant |
| Report (per message) | hidden until hover/focus/tap; `btn-tertiary` h-8 "Report" | `text-ink` | `.press` | ring | - | - | opens ReportSheet | fade 120ms | fade 140ms | - | instant |
| Composer textarea | `bg-sheet`, radius 20, min 44px | border `--ink-3` | - | border teal (no extra glow) | - | - | send error: text restored (exists) + error line `role=alert` | - | - | height change 120ms ease-out | instant |
| Composer height reset | **after send, reset `style.height` to `auto`** (today it stays tall after a 2-line message, `ph-msg-sending.png`) | - | - | - | - | - | - | - | - | 120ms | instant |
| Send button | enabled: `btn-primary` 44px circle, arrow icon | `bg-verdigris-ink` | `.press` + arrow nudges 2px up-right then back | ring | **disabled: solid `--sunk` circle, icon `--ink-3`** (replace the dashed outline that reads as broken, `lap-msg-sent.png`) | - | on send: arrow translates out 6px up-right and fades (120ms), new arrow fades in (120ms) | - | - | 120ms `--ease-out` | no nudge, colour only |
| Attach (locked) | 44px circle, lock icon, `--ink-3` | tooltip on hover/focus with the reason (exists as `title`; render a real tooltip so touch users get it on tap) | - | ring | always disabled for now; use `aria-disabled` not `disabled` so it stays focusable and can explain itself | - | - | - | - | - | - |
| Block (header) | `btn-tertiary` | `text-ink` | `.press` | ring | - | - | opens BlockSheet (keep copy); confirm button becomes `.btn-danger` (today teal primary) | - | - | - | - |
| ReportSheet | as now (`ph-msg-report-sheet.png` is good) | radio rows border `--ink-3` | `.press` 0.99 | ring | Send disabled until a reason | "Sending report" | done: title crossfades to "Report sent", tick drawn 240ms | `anim-sheet` | `exit` | 220/140ms | opacity only |

### /help

| Element | Rest | Hover | Press | Focus | Disabled | Loading | Success / error | Enter | Exit | Duration + easing | Reduced motion |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Kind radio cards | card, selected border teal | border `--ink-3` | `.press` 0.99 | ring | - | - | - | - | - | 120ms | no scale |
| "What happened?" | textarea | border `--ink-3` | - | border teal | - | - | live hint "A few words more, please." only after first blur or Send attempt (today it nags before typing) | - | - | - | - |
| Send | `btn-primary` | per variant | `.press` | ring | disabled until >= 10 chars (exists) | "Sending" | sent: tile crossfades to "Sent" panel; tick 240ms; line shows a reference ("Reference PH-4K2Q") and "We reply within 24 hours" | - | form `exit` 140ms | 140/180ms | instant |

### Formatting rules (universal scope)

- `clock()` in `ui/time.ts` hard-codes `'h:mm a'` (12-hour). Replace with `new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })`, which follows the device's locale and hour cycle.
- `dayLabel()`: "Today"/"Yesterday" stay; otherwise `Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'short' })`. Never `d MMM` literal.
- Inbox relative times ("3 hours", "2 days"): use `Intl.RelativeTimeFormat(undefined, { style: 'narrow' })`.
- Exam names ("Series 2"), term words and SGPA come from the class's curriculum data, never string literals in components (`MePage.tsx` `TONES` lines and `+ Add a Series 2 mark`).

---

## c. Slice-of-life touches (ranked)

1. **Drafts survive.** Unsent composer text is saved per chat (localStorage key `ph:draft:{chatId}`, cleared on send) and shown in the inbox as "Draft: ...". At 1 a.m. you get pulled away mid-question; your half-typed question about relaxation is still there.
2. **Phone way home.** Notebook tab stays visible and active on Messages and Help, and the tab bar steps aside inside a chat. Not cute, but the most cared-for thing on this list: a tired student never gets stuck.
3. **Context line under your name**, built from data you already have: "Series 2 in 6 days. DAA Module 3 is the one to look at." Late at night (local hour 23-04) it adds "Short session tonight?" instead of a cheery greeting. No line when there is no exam data, rather than a filler line.
4. **The conversation reads like a conversation**: anchored to the composer, day separators, grouped runs, one time per run. Scanning back to "what did Fathima say about the visited set" takes one glance.
5. **Accepting a request lands you ready to reply**: the first message is in the thread and the placeholder says "Reply about Dijkstra, Module 3". One fewer blank-box moment.
6. **Gentle receipts, never silent**: "Saved peerhall-my-data.json, 24 KB" with a drawn tick; "Report sent" with a tick; switches say "Not saved. Try again." if the server refuses. The student knows the thing happened without checking.
7. **Offline storage made visible**: "Notes saved for offline reading: 48 MB". The night before the exam, knowing the PDFs are on the device (and that the hostel Wi-Fi does not matter) is real calm.
8. **Empty states that point somewhere**: no chats -> "The quickest answers usually come from your own class." + button "Open Classroom". No requests -> keep the current line. No group invites -> render nothing (keep).
9. **Numbers that settle**: "This week so far 2h 48m" and marks bars count/grow once per session (400ms/240ms). Your effort gets a beat of acknowledgement and is never replayed.
10. **Safe default in scary places**: "Keep my account" and "Cancel" get initial focus in Delete and Sign out everywhere, so a tired Enter press keeps everything as it was.
11. **Help knows where you came from**: `/help?about=account` pre-selects the category, and the sent panel gives a reference to quote.

Rejected: "seen" receipts (privacy, and exam-night pressure), typing indicators (same), confetti or streak celebrations (gimmick), time-of-day themes (palette is fixed).

---

## d. Responsive

| | Phone (< 1024px, test 390x844) | Laptop (1024-1919, test 1440x810) | Big (>= 1920, test 1920x1080) |
|---|---|---|---|
| /me layout | one column; sticky jump row under the header (Notebook · People · Settings · Account), horizontally scrollable, `bg-paper/90` + `backdrop-blur-[6px]`, h-11 | 3-col grid as now (`max-w-[1180px]`); `MeSidebar` jump list gets the new regions | same grid, `max-w-[1180px]` centred; the shell's zoom rule handles QHD+; no extra columns |
| Settings rows | label and switch on one row always; label wraps, switch stays top-right | same | same |
| Account list | full-width rows, buttons right-aligned, danger row last | rows inside one tile, label column `max-w-read` | same |
| Messages | one pane at a time; tab bar visible on inbox (with Notebook active), hidden in a thread; composer is the bottom edge with `env(safe-area-inset-bottom)` | inbox 340px + thread; thread column `max-w-[640px]` | inbox 380px; thread column `max-w-[720px]`; log anchored to bottom so no void |
| Request view | full screen with back row | right pane `max-w-[560px]` | same, vertically starts at 15vh |
| Help | single column, back row "< Notebook" at top, Send full-width sticky above tab bar when the textarea is focused | 2/3 + 1/3 grid as now, `MeSidebar` on the left | same |
| Sheets | bottom sheet (`sheet-up`) | right panel (`slide-in`) | right panel, 520px |

---

## e. Top 5 problems today (worst first)

1. **Phone: Messages and Help strand the student.** On `/messages`, a conversation and `/help` the bottom bar drops the Notebook tab (it is reveal-gated and `tabOf()` does not map these routes to `me`), so nothing is active and there is no way back except the browser. The bar also stays on screen under the composer inside a chat. Evidence: `ph-msg-inbox.png`, `ph-msg-sending.png`, `ph-help.png` vs `ph-me.png`.
2. **Destructive actions look like everyday ones.** "Delete my account" is the same secondary pill right next to "Sign out"; the final "Delete everything" and the chat "Block" confirm are teal primary buttons; "Sign out everywhere" uses a native `window.confirm`. Evidence: `lap-me-switch-after.png`, `lap-me-delete-sheet.png`, `lap-msg-block-sheet.png`.
3. **/me has no information architecture past the notebook.** Account, consent switches and Show everything are crammed into one tile mid-page; "When you study" is pushed below them with `order-last`; "Download everything" sits in "This week" while the account tile's copy promises it; on phone Sign out is about six screens down; the privacy promise is said three times. Evidence: `lap-me-bottom.png`, `lap-me-download-after.png`, `ph-me-bottom.png`, `lap-me.png`.
4. **The conversation lacks basic craft.** Messages float at the top with a large void above the composer; no day separators (6:58 PM and 11:58 PM in one run); 12-hour clock hard-coded; the composer stays two lines tall after sending; the disabled send button is a dashed circle that looks broken; "Report" sits under every incoming message; held messages use copper, which is reserved for "not sure". Evidence: `big-msg-thread.png`, `lap-msg-sent.png`, `ph-msg-sending.png`, `lap-msg-blocked.png`.
5. **Small trust breakers.** Help shows the literal placeholder "[to be added]" for the grievance officer and the class syllabus tree as its sidebar; the switch off-thumb is nearly invisible; the demo download gives no feedback; the demo shows "Aditi Nair" whatever name was typed; no button has press feedback (`.btn` only transitions colour). Evidence: `lap-help-short.png`, `lap-me-switch-before.png`, `lap-me-download-after.png`, `lap-me.png`.

---

## Build order (one PR each, smallest risk first)

1. Shell: `tabOf()` maps `/messages*` and `/help` to `me`; hide the phone tab bar in `/messages/:id`. Test: on 390x844, open a chat, go back, tap Notebook.
2. Tokens + `.press` + `.btn-danger` + new keyframes in `index.css`, with the reduced-motion entries. Swap Delete/Block confirms to danger.
3. `/me` regrouping (DOM order, region ids, sidebar jump list, Account list, Settings split, storage row, Sign out everywhere Sheet).
4. Messages thread craft (anchor, separators, grouping, Intl clock, composer reset, send states, held neutral, report-on-demand, drafts).
5. Help fixes (placeholder, sidebar, `?about=`, reference on sent).

Each step: `npm run ready` passes, and screenshots at the three sizes are compared against the evidence files above.

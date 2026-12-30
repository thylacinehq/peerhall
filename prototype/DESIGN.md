# DESIGN.md: web prototype

Peerhall's look is a **dark bento dashboard in a Discord frame**. The visual reference is a Dribbble dashboard shot: big rounded tiles on near-black, white pill segmented controls, hatched bars and days, a calendar grid, an AI-help card and a donut. The frame comes from Discord: an icon rail, a sidebar that changes with the rail item, and the page.

The one idea carried over from the earlier light "Marginalia" design is **talk is temporary, knowledge stays**. Anything kept (an accepted answer, a teacher-checked note) is set in a reading serif with a copper margin rule. Everything else is sans. A student should see at a glance which text they can trust later.

Dark is the default. A light theme still exists in the tokens (`:root`), but every screen is designed and checked in dark (`[data-theme='dark']`).

## Type

| Role | Face | Where |
|---|---|---|
| Interface | Manrope 400 to 700 | Everything that is not below. |
| Kept answers | Newsreader, upright | Kept answer bodies, with the copper rule. |
| The guide's voice | Newsreader, italic | The guide's sentence on Home and Notebook, pencil notes. |
| Codes and numbers | JetBrains Mono 500 | Subject and module codes (`DAA M3`), page ranges, counts, minutes, scores, chart axes. |

- Page titles use `clamp()`; display numbers (61%, 26, 6) are 40 to 48px and tight.
- **Labels are sentence case.** `.label-caps` is 13px semibold `ink-2` with no uppercase. Uppercase is left to mono codes only.
- **Nothing under 12px** except mono chart axes (10.5 to 11px).
- Inter, Roboto, Arial and the system stack are banned.

## Colour (OKLCH tokens in `src/styles/index.css`)

Surfaces, darkest to lightest: `rail` (0.12) < `paper` (0.155, page) < `sheet` (0.2, tiles) < `sunk` (0.245, rows and fields inside tiles) < `rule` (0.315, borders and hatching). Text: `ink` 0.95, `ink-2` 0.79, `ink-3` 0.78. The placeholder colour `--ph` is 0.55 dark and 0.62 light.

Two accents, the same metal at two stages:

| Token | Dark value | Means |
|---|---|---|
| `verdigris` | oklch(0.76 0.1 178) | Solid, primary action, live, today. |
| `copper` | oklch(0.73 0.13 55) | Shaky, the weakest, exams, "this needs you". |

Source tags (`WA`, `GC`, `EM`, `LMS`, `TG`) each get a low-chroma hue pair (`--src-*` / `--src-*-bg`). They are mono letter chips, never brand logos.

### The module colour code (the one system every chart uses)

| Look | Means |
|---|---|
| Teal fill | Solid |
| Copper fill | Shaky |
| Dashed teal outline | Due for review |
| Hatched grey | Not started, no notes yet, or outside the exam portion |
| White ring | Selected |

**Score charts** (marks, minutes) are solid grey with the weakest bar in copper. They are not readiness, so they do not use teal.

## Layout

- **Laptop (1024px and up):** rail 84px (68px under 1280px wide), sidebar about 270px (Home's is 312px), then the page. Pages are bento grids, mostly `lg:grid-cols-3` with gap 14px.
- **Tiles size to their content** (`lg:items-start`). Never stretch a tile to its row and leave a hole; that was the most repeated grading complaint. If a row is uneven, give the short tile a second job or move it.
- **Phone (390px):** one column, bottom tabs Home / Notes / Classroom / Notebook. Phone pages stay short: Home's calendar shows only this week, file lists show one-line cards, and "Just came in" shows two arrivals.
- **Practice** is a focus mode with no frame: a question tile plus a side tile on laptop.
- **Drawers** (`Sheet`) open from the right on laptop and size to their content; on phone they are bottom sheets. The scrim is `oklch(0 0 0 / 0.75)` with a 4px blur.
- Every change is checked with `npm run shots` (390 and 1440) before it is called done.

## Shape

| Token | Radius | Used for |
|---|---|---|
| `rounded-tile` | 22px | Bento tiles, drawers. |
| `rounded-card` / `field` | 14px | Rows, cards and fields inside a tile. |
| `rounded-ctl` | full | Buttons, pills, segmented controls, chips. |

Depth comes from the surface steps above and a hairline `rule` border, not shadows. Only drawers cast a shadow.

## Components (`src/ui`)

- `Bento.tsx`: `PageHeader`, `Pill`, `HatchBars` (readiness and score bars; tones `solid`, `shaky`, `due`, `empty`, `plain`).
- `Tile` (exported from `HomePage.tsx`): every bento tile. Title is sentence case, 18px semibold.
- Buttons are CSS classes, not components: `btn btn-primary` (teal fill), `btn-secondary` (grey fill), `btn-tertiary` (text). A disabled primary is a dashed outline.
- `ModuleTicks.tsx` (`Tick`): the module square in the colour code.
- `Notch.tsx`: the margin tab that opens dated / kept / doubts for a module.
- `PencilNote.tsx`: the guide's italic note, with the marked phrase in copper.
- `Sheet.tsx`: drawers and bottom sheets.
- `SourceTag.tsx`, `Stamp.tsx` ("Checked by a teacher", mono and stamped), `Avatar.tsx`, `Icon.tsx`.

## Rail

Home, Class, Notes, Search, People, and You at the bottom, each an icon with its name under it (11.5px). The active item is an ink 12% chip with a 3px ink bar on the left edge, never teal. Inactive items have no fill; they fill with `rail-2` only on hover.

## Home

The For today card comes first, is the largest, sits one surface step lighter than the rest, and holds the only filled teal button. Then the add bar (raised at rest; teal glow on hover, focus and drag, or always while the class has posted nothing), the calendar with the next 14 days, and Read next. Today's classes and Asked you live in the sidebar; a phone shows them as tiles under the calendar.

## Motion

Things that appear fade in and rise 6px over 180ms (`--ease-out`). Reading progress in "Just came in" moves for real, page by page. No bounce. Under `prefers-reduced-motion` the rise goes away, but progress still moves.

## Copy

Plain and short. Every imported item names where it came from ("Shared by Arjun · WhatsApp"). Files show the name Peerhall read from the content; the raw arrival name ("Presentation1++++.pdf") is kept, struck through, so the student trusts the rename. The guide says why it thinks something ("Series 1: you lost 9 of the 12 marks on proofs"). The AI never claims more than its sources hold.

## Not allowed

Inter, Roboto or system-font defaults; indigo, purple or purple-to-blue gradients; gradient text; three equal feature cards; bounce animations; brand logos of WhatsApp, Google or Telegram; uppercase tile labels; tiles stretched to an empty row height; text under 12px outside chart axes; attendance (removed from the product: it needs portal scraping).

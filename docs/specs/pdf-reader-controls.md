# PDF reader controls

Founder, 2026-12-13: "very little interactivity with the PDF". Today the reader draws one page at a fixed
width, with prev/next and a page strip. Drive, Classroom, Chrome and pdf.js all give zoom, fit, scroll and
fullscreen. This spec picks the essentials and nothing else.

## What the four viewers share (and what we take)

| Control | Drive / Classroom | Chrome | pdf.js | Peerhall |
|---|---|---|---|---|
| - / + buttons, % readout | yes | yes | yes | yes |
| Zoom menu: fit page, fit width, presets | fit only | fit page, fit width | auto, actual, page fit, page width, 50-400% | Fit page, Fit width, 50-400% |
| Ctrl+wheel / pinch zoom at the cursor | yes | yes | yes | yes |
| Ctrl + / - / 0 | yes | yes | yes | yes (only inside the reader) |
| Page box you can type in | yes | yes | yes | yes |
| Continuous scroll | yes (only mode) | yes | yes (+ wrapped, spread) | continuous + single |
| Present / fullscreen | yes | yes | yes (presentation mode) | yes, F key |
| Rotate | no | yes | yes | yes |
| Thumbnails | yes | yes | yes | yes (toggle) |
| Find, print, download, select tool, spreads, scroll modes | some | yes | yes | deferred (search lives in Search) |

## Decisions

- Zoom is a scale, 100% = 1 CSS px per PDF point (a 960 pt slide is 960 px). Range 25%-400%.
  Modes: `page` (whole page visible), `width` (fills reader width), `custom` (percent).
- Default zoom `auto`: Fit page when page 1 is landscape (slides), Fit width when portrait (documents).
  A fit mode or a percent picked from the zoom menu is remembered per device and applied to the next PDF.
  Pinch, wheel, double-tap and the +/- buttons are not remembered, so zooming into one diagram does not
  follow you to the next file.
- Default view: **continuous**. It is what Drive, Classroom and Chrome do, scrolling is the first gesture on
  a phone, and with Fit page each slide still fills the screen one at a time. Single page stays one tap away
  in the view menu. Pages are virtualised: only pages within about half a screen of the viewport hold a
  canvas, so a 124-page deck costs the same memory as a 3-page one.
- Sharpness: canvases are redrawn at the new scale 140 ms after zoom settles; until then the old bitmap is
  stretched by CSS, so pinching never stutters. The pixel ratio comes from `canvasPixelRatio(4)`; all
  mounted canvases together stay under 16 M pixels (split between them, 4 M minimum each). Above that the
  bitmap is drawn lower and CSS-scaled.
- Present: F or the button. Browser fullscreen when allowed, a fixed overlay otherwise. Black, one slide,
  Fit page, arrows / Space / tap thirds move, Esc leaves. Controls fade after 2.5 s.
- Touch: pinch, double-tap toggles Fit page and 250%. The reader sets `touch-action: pan-x pan-y` so the
  browser's page zoom is off only there. Ctrl+wheel and the keys call `preventDefault` only while the
  pointer or focus is inside the reader.
- Narrow screens: the toolbar wraps; view, rotate, thumbnails and present collapse into a "more" menu
  under 520 px of toolbar width.
- "Looks scanned" is one line under the page (icon + text), not a card.
- Controls live in the lazy notes chunk. No icons added to the shared Icon set (the entry chunk has zero
  headroom); the reader has its own icons in the same 24 px grid, 1.6 stroke style.

## Keys

Left / Right, PageUp / PageDown (when a page fits the screen), Up / Down (when nothing scrolls): page.
Home / End: first / last. Ctrl +, Ctrl -, Ctrl 0: zoom, fit. F: present. Esc: leave present or close a menu.

## Deferred

Find in document, print, download, text select layer, two-page spreads, scroll-snap, remembering custom
zoom per file, annotation. Each is a separate feature, none was asked for.

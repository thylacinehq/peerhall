# Changelog

Every push to the live site bumps the version in `package.json` and adds an entry here.
The version shows at the bottom of the Me page, so anyone giving feedback can say which one they saw.

Live: https://thylacinehq.github.io/Scholia/

## 0.5.1 (2026-12-10)
- New name: **Peerhall**. The team picked it: your peers' notes and answers, in one shared hall, kept for the next batch.
- The app, page title, demo PDFs and share links now say Peerhall. The web address stays /Scholia/ until the GitHub repo is renamed.

## 0.5.0 (2026-12-10)
Phase 2 begins: the notes viewer shows the real PDF.
- Pages are drawn from the original PDF with pdf.js, exactly as uploaded, never reformatted. Sharp on high-density screens, redrawn on resize.
- Loading shows real progress (file, then page), and a clear error with "Try again" if a file fails.
- The PDF reader loads only when you open a file, so Home stays fast.
- Demo PDFs are generated samples (marked as such on every page), one per seeded file: slides, handwritten-style notes, board photos.
- Between 1024 and 1279px wide, the side panel now sits under the page so the page is not squeezed.
- Not yet: in-app zoom on phone (pinch-zoom works), selectable text.

## 0.4.1 (2026-12-10)
- Fixed: due dates now count calendar days. Two things due on the same date used to show different countdowns ("in 2 days" and "in 3 days") depending on the time of day.
- The version number now shows at the bottom of the Me page.

## 0.4.0 (2026-12-10), `ad36bde`
Team feedback: pages felt crowded, and could be more organized.
- Home goes from 7 tiles to 4: your guide, how ready you are, coming up (due list beside the calendar), your circle.
- Each fact shows once. The exam countdown lives in the header only; repeated due and shaky counts are gone.
- Boxes inside tiles became divider lines. Series 1 marks are one line on Home; the full breakdown stays on Me.
- Notes: new files show one detail line and a module summary instead of four page tags. File cards drop the preview text and show two topics, then "+N more".

## 0.3.0 (2026-12-09), `4d86f31`
- Design rounds 10 to 12. Each colour means one thing: copper is shaky only, teal is solid and primary actions only.
- Practice no longer shows the kept answer before you answer the card.
- Kept answers now clamp to three lines (a CSS conflict had disabled it everywhere).
- `DESIGN.md` rewritten for the dark bento system.
- First version published on GitHub Pages.

## 0.2.0 (2026-12-09), `4d001b4`
- Re-seeded on the KTU 2024 S5 syllabus: DAA, CN, ML, AI and MC with their real module splits.

## 0.1.0 (2026-12-05), `8cff240`
- First web prototype: Home, Classroom and Subject pages, Notes with search and a viewer, Ask, Practice, Me.

# Changelog

Every push to the live site bumps the version in `package.json` and adds an entry here.
The version shows at the bottom of the Me page, so anyone giving feedback can say which one they saw.

Live: https://thylacinehq.github.io/peerhall/

## 0.6.0 (2026-12-10)
Phase 2, part L4: library and search. Built after a research pass (KTU note sites, search design guidance from NN/g and Baymard, search tools, how students hunt for papers).
- **Search** is new, on every screen: a tab on phone, an icon on laptop, or press `/` (or Ctrl+K). It looks inside every page of every PDF, not just file names, plus past exam questions, kept answers and class messages.
- A hit opens the PDF on that exact page. Pages from one file are grouped together, with the matching words in bold.
- It starts in your class and says so. Each search shows how many results your college and all of KTU hold, and one tap widens. It never widens on its own.
- Paste a whole exam question and it names the syllabus topic first ("CN M2 · TCP and congestion control, came 2 times in past papers"), then the pages and past questions on it.
- Spelling slips still match ("dijsktra" finds Dijkstra), and common short forms work: MST, DP, DV, GBN, SVM, FOL and about 20 more find the pages that spell them out. When nothing matches anywhere, it offers a spelling fix or "Ask your class instead".
- Private groups and direct messages never show up in search.
- **Past questions** now sit on the syllabus: each one tagged with year, exam, marks and topic. Topics in the Notes tree and on subject pages show how many times they came (for example "Dijkstra 3×"). Picking a topic in Notes lists its past questions; one from a paper we hold opens on its page.
- **Subject pages no longer look alike:**
  - The Series 2 countdown shows once, in the header.
  - "Pick up where you left off" opens the last page you read in that subject.
  - "Asked most in past papers" lists that subject's top topics.
  - The margin opens on your shakiest module, not Module 1.
  - Topics are tappable chips.
  - Zero counts are hidden.
  - A subject with no class notes says so and points to other colleges' notes.
- Behind the scenes: page text is pulled from the PDFs at build time (`npm run pagetext`), and `node scripts/check-search.mjs` runs sample searches. Past questions are written for the demo, not copied from real papers.

## 0.5.3 (2026-12-10)
- The GitHub repo is now `thylacinehq/peerhall`, and the site moved to https://thylacinehq.github.io/peerhall/. Old /Scholia/ links no longer work.

## 0.5.2 (2026-12-10)
New Home layout, modelled on a calm dashboard pattern the team shared:
- Four numbers up top: days to Series 2, how ready you are, things due this week, time studied.
- How ready you are: one tall bar per module, shown against a striped 100% track. The module you pick turns solid.
- Today's goal: a half-circle showing minutes practised against today's target.
- Coming up: each due item has a ring that closes as the date gets near, and a tick to mark it done.
- Your guide: one suggestion with one button. "Ask your class instead" sits underneath.
- Focus module: right, tried and kept for the module to work on, with Practise and Read notes.
- Your circle: who is studying now, and the questions sent to you.
- On phone the guide comes first.
- Behind the scenes: the light theme's colours were tuned so it is ready for a later light-mode switch. Dark stays the default.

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

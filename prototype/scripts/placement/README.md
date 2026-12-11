# Placement pipeline (MVP step 1)

Places every PDF page on subject -> module -> topic. BM25 shortlist, LLM pick (Haiku 5.5 via Batches), Viterbi smoothing, confidence from agreement.

**Label.** Copy `labels-demo.csv` to `labels.csv`. One row per run of pages that share a topic: `file,page_from,page_to,module,topic,subject`.
Module is `M1`-`M4`, or `none` for cover pages and off-syllabus pages. Topic is the exact name from `src/data/seed.ts` (leave it empty if you only know the module). Subject is `daa`, `cn`, `ml`, `ai` or `mc`. Lines starting with `#` are ignored.

**Run.** From `prototype/`:
- `node scripts/placement/place.mjs notes.pdf --subject daa` places one PDF with the mock provider (no key, no network).
- `node scripts/placement/place.mjs notes.pdf --subject daa --dry-run` prints the Batches request JSON and a cost estimate. It never sends anything.
- `node scripts/placement/eval.mjs --labels scripts/placement/labels.csv --pdf-dir <folder of PDFs> --mode all` reports module and topic accuracy, accuracy per confidence level and a module confusion table. Add `--no-keywords` to see how much `keywords.json` is carrying.
- `--provider anthropic` on `place.mjs` runs the real batch and needs `ANTHROPIC_API_KEY`. `eval.mjs` runs the mock provider only.

Grow `keywords.json` when a topic keeps losing: add the words students actually write. Pages with no text layer come back with `needs_vision: true` and low confidence.

**Real notes.** In the app, Notes > Share a file adds a PDF from your device, places every page and keeps it in the browser only. Open "Check placements", fix or confirm pages, then "Download labels (CSV)". The CSV has the same columns as above and holds only pages you checked. Put the PDF in a folder and run `eval.mjs --labels <that csv> --pdf-dir <folder>`; the CSV's file column is the PDF's original file name.

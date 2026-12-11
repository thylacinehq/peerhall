# Peerhall

A notes-first study app for KTU engineering students. Every page of every PDF is placed on the syllabus (subject, module, topic), so you find the page you need, not just the file. Search starts in your class and widens to your college, then to all of KTU. PDFs are shown as they were uploaded, and good answers are kept for the next batch.

Live prototype: https://thylacinehq.github.io/peerhall/ (demo data, nothing real yet)
What changed in each version: [Releases](https://github.com/thylacinehq/peerhall/releases) and [prototype/CHANGELOG.md](prototype/CHANGELOG.md)

## Where it stands

The prototype runs on seeded demo data for KTU 2024 S5 CSE (DAA, CN, ML, AI, MC). It has the Today page, Classroom with the class timetable, subject pages, the Notes library with a real PDF viewer, search, Ask, Practice, the Me page with the study heatmap, and draft legal pages.

The MVP needs four more steps:

1. **Placement test** on about 30 real class PDFs. The pipeline is ready in `prototype/scripts/placement/`; it needs the PDFs.
2. **Backend** on Supabase (Mumbai). The schema, access rules and tests are in `supabase/`; it needs the account.
3. **Legal**: terms, privacy, takedown, consent and account deletion are built as drafts. A lawyer reviews them, and the grievance officer is named.
4. **Pilot** with one class.

Out of scope: attendance, and anything that logs in to a college portal with a student's password.

## Repo layout

| Folder | What it is |
|---|---|
| `prototype/` | The app: React 18, TypeScript, Vite, Tailwind, Zustand, pdf.js |
| `supabase/` | Database migrations, row-level security, seed data and PGlite tests |
| `docs/` | The research report the project started from, and design references |
| `backend/`, `frontend/` | The old Pulse chat platform, imported as a possible chat layer. Not used by the prototype. |

## Run it

```sh
cd prototype
npm install
npm run dev          # http://localhost:5190
npm test             # vitest
npm run typecheck
```

Database tests: `cd supabase/tests && npm install && npm test`.

## Working together

- `main` is what is live. Every release is tagged (`v0.8.0`) and gets a release page with its changelog notes.
- New work goes on a branch (`feat/...`) and comes back through a pull request.
- Every release bumps `prototype/package.json`, adds a `CHANGELOG.md` entry, and is deployed from `prototype/dist` to the `gh-pages` branch.
- Never commit real student data. The old Pulse database dump stays out of git.

## Licence

Proprietary. All rights reserved. See [LICENSE](LICENSE). The code is visible here, but you may not copy, reuse or redistribute it without written permission.

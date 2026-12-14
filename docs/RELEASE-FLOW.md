# Release flow: staging first, then production

Peerhall runs as two sites built from one codebase.

| | Staging (private) | Production (public) |
|---|---|---|
| Address | https://thylacinehq.github.io/peerhall/ | https://peerhall.pages.dev |
| Branch | `proto/web` | `main` |
| Data | Demo: sample data, nothing leaves the browser | Real: Supabase (Mumbai), Google and email sign-in, R2 files |
| Who it is for | Us: try ideas, find UI bugs, break things | Students |
| Deploys | Every push to `proto/web` that passes the gate (`deploy-staging.yml`) | Only when `main` is moved to a staging commit (`deploy-cf.yml`) |

**Real preview** (for checking sign-in and anything that needs the real server before promotion):
https://staging.peerhall.pages.dev, a Cloudflare preview of `proto/web` built with the real backend, not indexed,
not the public address. Deploy: `wrangler pages deploy <real build> --project-name peerhall --branch staging`.
Run it from `prototype/` so the invite-preview Function (`functions/j/[code].ts`) goes too. Not indexed because
Cloudflare sends `X-Robots-Tag: noindex` on every preview address (branch and hash URLs); the Function sends it on
`/j/` everywhere. Invite cards on staging need `SUPABASE_ANON_KEY` (and optionally `SUPABASE_URL`) in the Pages
project's **Preview** variables (dashboard: Settings > Variables and Secrets); without them staging shows the
generic card. Production gets them from `deploy-cf.mjs` (`wrangler pages secret bulk`) on every real deploy.

```mermaid
flowchart TD
  A[Idea or fix] --> B[Feature branch + worktree]
  B --> C{npm run ready<br/>types, tests, build, budget,<br/>e2e, layout at 12 sizes}
  C -- fails --> B
  C -- passes --> D[Merge into proto/web]
  D --> E[CI: gate again, publish demo<br/>to STAGING GitHub Pages]
  E --> F[Check staging by eye:<br/>screens, sizes, flows]
  F -- problems --> B
  F -- good --> G{Public-ready checklist<br/>below, all yes?}
  G -- no --> B
  G -- yes --> H[Promote: fast-forward main,<br/>bump version, CHANGELOG, tag, release]
  H --> I[CI: gate, demo e2e, real build,<br/>real-smoke, deploy PRODUCTION]
  I --> J[Live check on peerhall.pages.dev]
  J -- broken --> K[Roll back: redeploy the previous tag]
```

## Rules
- Nothing goes to `main` that has not been on staging first. `main` only ever fast-forwards to a `proto/web` commit.
- Database changes go to the real Supabase project only after their tests pass, and every one is logged in `supabase/PRODUCTION-LOG.md`.
- Experiments that need a real backend run on `localhost:5173` against the real project (it is an allowed redirect), never on staging.

## Public-ready checklist (every promotion)
1. `npm run ready` passes on the commit, and staging has been looked at on a phone size and a laptop size.
2. No sample or seed content shows to a real user: every screen shows real data or an honest empty state.
3. Nothing says "demo" on production, and nothing that does not work yet is shown as if it works.
4. Sign-in, sign-out, delete account and data export work on production.
5. Legal pages have no blanks or "Draft" markers that a user would rely on.
6. The CHANGELOG entry says, in plain words, what changed for students.

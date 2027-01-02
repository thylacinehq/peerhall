# AI gateway

Every model call from an Edge Function goes through `callAI` in `index.ts`. The only caller is
`explain-page` (see "Explain this page: two sites, two keys" below).

```ts
import { callAI } from '../_shared/ai/index.ts';
const r = await callAI({ job: 'placement', input: { trusted: candidates, untrusted: { page: text } },
  cacheKey: syllabusVersion, sourceFileIds: [fileId], classId, userId, schema });
if (r.outcome !== 'ok') return nonAiFallback();   // 'ai_off' | 'not_team' | 'over_cap' | 'error'
```

The order inside is fixed: job, kill switch, team check (dev-only jobs), cache, a reservation of the worst-case cost against the caps, the call
(timeout, then one retry with jitter on a transient error, to the same provider), a check against the schema,
settling the reservation to the real cost, and finally the cache write. Output that fails the schema becomes
`'error'`. It isn't stored and it isn't shown. Nothing is ever published automatically.

## Files

| File | What |
|---|---|
| `jobs.ts` | The job table. Every provider, pinned model id, price, cap, cache scope and prompt version lives here and only here. |
| `providers.ts` | The adapters. Real ones go in the marked block (`gemini` today). `fakeProvider` is for tests. |
| `explain-core.ts` | "Explain this page": output schema and the cleaner that keeps only ids on the page. Copied byte for byte to the reader; a test fails if the copies differ. |
| `gateway.ts` | `createGateway`: the logic, with no Deno or network inside (vitest runs it). |
| `prompt.ts` | Fences uploaded or typed text as `<untrusted_NAME>` data and defuses smuggled tags. |
| `schema.ts` | The output check. |
| `store.ts` | The database side, over the SQL functions in migration `20261215000100_ai_gateway.sql`. |
| `../../ai-sweeper/` | Runs queued background jobs (`ai_jobs`). Not deployed, not scheduled. |

## Add a job

1. Add an entry to `JOBS` in `jobs.ts`: `provider`, a pinned `model` (never "latest"), `maxTokens`, `promptVersion`,
   prices in USD per 1M tokens (put the pricing page and the date in a comment), `cacheScope`, and the per-user and
   per-class daily caps in micro-USD.
   - `global`: the same input always gives the same answer, as with a scanned page or a placement. Put the syllabus
     version in `cacheKey` for placement.
   - `class`: anything built from one class's material, such as cited answers. Put the hashes of the chunks used in
     `cacheKey`.
   - `none`: never cache.
2. The instruction is fixed text and must say that `<untrusted_*>` blocks are data. Anything a person typed or
   uploaded goes in `input.untrusted`, never in the instruction or in `trusted`.
3. Always pass `sourceFileIds`. A takedown or a deletion of any of those files purges the cached result. A result
   whose source is removed while the call is running is refused.
4. One provider per job. There's no fallback to a second provider: the caller's non-AI path is the fallback.
5. A background job also needs a loader in `ai-sweeper/index.ts`. A loader turns a file id and page number into input.
   The queue row never holds the content itself.
6. When you change the instruction, bump `promptVersion`. Old cached results then stop matching.

## Add a provider

Write the adapter in the marked block in `providers.ts`. It gets `key` and `signal` in the request and must never read
the environment itself. It throws `ProviderError(msg, transient)`, where transient covers 429, 5xx and network
errors. Register it in `PROVIDERS`.

## Turn AI on

Set these as project secrets. None of them is set today.

- `AI_ENABLED=1`. Anything else, including `true`, keeps AI off.
- `<PROVIDER>_PAID_KEY`, for example `GEMINI_PAID_KEY` or `ANTHROPIC_PAID_KEY`. The key has to come from a billed
  (paid-tier) project. There's no separate "paid" flag: a stored paid key is the guard. The gateway never reads
  `GEMINI_API_KEY`. That's the free-tier key, and Google may train on free-tier prompts and have people read them, so
  student content must never go through it.
- Raise the global cap: `update public.ai_limits set global_monthly_micros = ...` (it starts at 5 USD a month), and set
  the per-job caps in `jobs.ts`. A cap of 0 refuses everything.
- For the sweeper, also set `AI_SWEEPER_SECRET`, deploy `ai-sweeper`, and enable the pg_cron block in the migration.

To turn AI off, unset `AI_ENABLED`. Every call then returns `'ai_off'` before it touches the database.

## Explain this page: two sites, two keys

Founder decision 2027-01-02. It replaces the plan to move production to Claude Haiku 5.5. Staging and the main site call
the same deployed function, which picks by the request's Origin (`siteOf` in `explain-page/logic.ts`):

| Site | Who | Key |
|---|---|---|
| Main site, and any origin not listed | anyone signed in who can open the file | `GEMINI_PAID_KEY` only (job `explain_page_live`) |
| `https://staging.peerhall.pages.dev`, localhost | team only | `GEMINI_FREE_DEV_KEY` (job `explain_page`), then `GEMINI_PAID_KEY` when the free one is missing, over its call cap, rate limited (429), or not allowed to take the file |

An Origin can be forged, so it never protects content. The team check does: a non-team user who claims to be staging
gets `'not_team'`, and the gateway checks again before any devOnly job.

- The live key's caps are `EXPLAIN_LIVE_USER_DAILY_MICROS` and `EXPLAIN_LIVE_CLASS_DAILY_MICROS` in `jobs.ts`, under the
  global monthly cap. The class is the file's class.
- Without `GEMINI_PAID_KEY` the main site's probe answers `show: false` and a call answers `'ai_off'`.
- `GEMINI_PAID_KEY` must come from a project with an active billing account. The code can't tell: an unbilled key is a
  free key whatever it's called.
- To turn off the main site only, unset `GEMINI_PAID_KEY`. `AI_ENABLED` turns off both.
- The reader shows the button only in a build with `VITE_FEATURE_EXPLAIN=1`.

## Dev-only jobs

Founder decision 2026-12-15: on staging "Explain this page" runs first on the
founder's Gemini **free-tier** key, for **team members only** (roles admin and developer). Google may use free-tier
prompts for training and lets people review them, so a real student's content must never reach it.

- A job with `devOnly: true` reads `<PROVIDER>_FREE_DEV_KEY` (here `GEMINI_FREE_DEV_KEY`), never a paid key, and no
  other job ever reads that secret. Its kill switch is `AI_ENABLED=1` AND `GEMINI_FREE_DEV_KEY` set.
- `callAI` itself enforces the team: a devOnly job needs a signed-in user, and that user must pass the injected
  `isTeam` check before the cache, the ledger or the provider is touched. A missing check, a throw or anything but
  `true` is `'not_team'`. The real check is SQL `ai_is_team(uid)` (migration `20261215000200`), which asks
  `private.is_team(uid)` from branch `feat/team-roles`. Until that function exists, `ai_is_team` is false for everyone.
- Price is 0, so the money caps cannot bind. `callCaps` counts calls instead (`ai_reserve_calls`: per user per UTC
  day, per job per UTC day, on an advisory lock). Each call is still a line in `ai_usage`, settled at 0 micros.
- The model is pinned in `jobs.ts` (`gemini-3.5-flash-lite`, chosen 2026-12-15 from `models.list` on that key plus
  two test calls on the public sample `r-daa-greedy` page 4).
- Even for the team, `explain-page` sends only the bundled demo sample files to the free key: a file whose stored
  `sha256` is one of `public/samples/*.pdf` AND whose page carries the sample footer (`explain-page/samples.ts`).
  Anything else goes to the live key. With no live key it gets a 403 `{ error: "demo_only" }` and the reader says "Explain on real notes turns on when the paid
  AI is connected." The secret `FREE_KEY_REAL_CONTENT=1` lifts this; only the founder sets it.

To turn it on for the team on staging, in order:

1. Merge `feat/team-roles` (it creates the roles and `private.is_team`), then this branch.
2. Apply migrations `20261215000100_ai_gateway.sql` and `20261215000200_ai_dev_only.sql`.
3. Give the team their roles (admin or developer) in the roles table.
4. Set secrets `AI_ENABLED=1` and `GEMINI_FREE_DEV_KEY` (a free-tier key made for this, not `GEMINI_API_KEY`).
5. Deploy `explain-page` (`verify_jwt = true` is in `config.toml`).
6. Build the staging reader with `VITE_FEATURE_EXPLAIN=1`. The button shows only to a session whose
   `app_metadata.role` (or `roles`) holds admin or developer; the server checks again.

To turn it off, unset `AI_ENABLED` or `GEMINI_FREE_DEV_KEY`.

## What never goes in the ledger

`ai_usage` holds the job, provider, model, user id, class id, token counts, money and the outcome. It never holds
prompt text, response text, file names, page text or the question asked. No column exists for any of them, and a test
pins the column list. `ai_jobs.last_error` holds an error class (`timed out`, `no_loader`), never content. Logs carry
error classes only. Deleting an account nulls its `user_id` in the ledger and drops its spend rows.

## moderate-message is not on the gateway yet

`moderate-message` still calls Anthropic directly with `ANTHROPIC_API_KEY`. To move it, the gateway needs an
Anthropic adapter, and real adapters wait for the provider research. Without one, a `moderation` job would return
`'ai_off'` for every message, even after the key is set. Messages would stay pending forever, which is fail-closed,
but it's still a change in behaviour. Once the adapter lands, the move is: a `moderation` job (`claude-haiku-5-5`,
60 tokens, `cacheScope: 'none'`), the verdict enum as its schema, `ANTHROPIC_PAID_KEY` in place of
`ANTHROPIC_API_KEY`, and the same 502 "retry" on any non-ok outcome.

## Spend control

`ai_reserve` locks the spend rows (per user per job per day, per class per job per day, and global per month) with
`FOR UPDATE` in one fixed order, and then checks all three. Parallel reservations queue on the lock, so the caps can't
be overshot. Each call reserves the worst case for two attempts: every input byte counted as a token, plus the full
`maxTokens` of output. `ai_settle` then moves the totals to the real cost. A timed-out attempt is charged at the
worst case, because the provider may have billed for it. A reservation that never settles (the function crashed)
stays charged. That's the safe direction. Days and months are UTC.

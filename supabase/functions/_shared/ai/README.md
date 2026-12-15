# AI gateway

Every model call from an Edge Function goes through `callAI` in `index.ts`. It's switched off, and nothing calls it yet.

```ts
import { callAI } from '../_shared/ai/index.ts';
const r = await callAI({ job: 'placement', input: { trusted: candidates, untrusted: { page: text } },
  cacheKey: syllabusVersion, sourceFileIds: [fileId], classId, userId, schema });
if (r.outcome !== 'ok') return nonAiFallback();   // 'ai_off' | 'over_cap' | 'error'
```

The order inside is fixed: job, kill switch, cache, a reservation of the worst-case cost against the caps, the call
(timeout, then one retry with jitter on a transient error, to the same provider), a check against the schema,
settling the reservation to the real cost, and finally the cache write. Output that fails the schema becomes
`'error'`. It isn't stored and it isn't shown. Nothing is ever published automatically.

## Files

| File | What |
|---|---|
| `jobs.ts` | The job table. Every provider, pinned model id, price, cap, cache scope and prompt version lives here and only here. |
| `providers.ts` | The adapters. Real ones go in the marked block. `fakeProvider` is for tests. |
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

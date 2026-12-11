# Peerhall backend (Supabase)

Postgres schema, RLS, storage policies and a pgmq queue, written and tested locally. No Supabase project exists yet. Target region for the hosted project: Mumbai (ap-south-1).

## Layout

- `config.toml` local CLI config (project not linked).
- `migrations/` ten files, applied in name order. `..._pgmq.sql` is last and isolated.
- `seed.sql` fictional data only (2 colleges plus one in another university, 3 classes, 6 users, a DM, a private group).
- `tests/` its own npm package (PGlite and vitest). Nothing else in the repo depends on it.

## Run the tests

```
cd supabase/tests
npm install
npm test
```

Last run: 58 passed, 1 skipped (the pgmq test), about 3.5 s. Migrations 1 to 9 and the seed are applied for real; Supabase's own pieces (`auth.users`, `auth.uid()`, `auth.jwt()`, roles `anon`/`authenticated`/`service_role`, a minimal `storage.objects`) are stubbed in `tests/setup.js`.

## Not tested yet

- pgmq: PGlite has no pgmq extension, so migration 10 never runs in tests. Its queue, the revoke on the `pgmq` schema and the enqueue trigger are unverified.
- Real Supabase behaviour behind the stubs: the real `auth.uid()`/`auth.jwt()`, the real `storage.objects` columns and `storage.foldername`, the Storage API, GoTrue, PostgREST. `config.toml` was written without the CLI installed and has not been run through `supabase start`.
- Performance: no query plans at scale. Page visibility goes through `files` for every page row (an EXISTS per row); measure it with real data before launch.
- The extraction worker, Edge Functions, and the front end: not written.

## When the Supabase account exists

1. Create a project in the Mumbai region (ap-south-1). Save the database password.
2. Install the Supabase CLI, then `supabase login`.
3. From the repo root of this branch: `supabase link --project-ref <ref>`.
4. Run `supabase db push --dry-run` and read it, then `supabase db push`. (The pgmq migration needs the `pgmq` extension available on the project.)
5. Run the seed only on a local or throwaway database, never on production: `supabase db reset` locally applies `seed.sql`.
6. Run `supabase db advisors` (CLI 2.81.3 or newer) and fix what it flags.
7. Make yourself an admin by setting `app_metadata.role = "admin"` on your user (service role or dashboard, never from the client).
8. Give the extraction worker a service-role key (server side only) and a database connection that can use `pgmq`.

## Decisions baked in (change in the migrations if you disagree)

- Admin is a JWT claim `app_metadata.role = admin`. It lets an admin read takedowns, grievances, consents and all files. Admins cannot read study sessions or private conversations.
- Account deletion: see the header of `migrations/20261211000009_account_deletion.sql`. Uploaded files are deleted, not anonymised.
- Takedown requests need a signed-in requester. A rights holder with no account needs an Edge Function using the service role.
- Search and `pages_for_topic_key` are SECURITY INVOKER, so RLS filters every hit. Search language is English only.

# Peerhall backend (Supabase)

Postgres schema, RLS, storage policies and a pgmq queue, written and tested locally. No Supabase project exists yet. Target region for the hosted project: Mumbai (ap-south-1).

## Layout

- `config.toml` local CLI config (project not linked).
- `functions/delete-account/` Edge Function (Deno) for account deletion; `drain.ts` is its testable Storage half.
- `migrations/` twenty-one files, applied in name order. `..._pgmq.sql` is isolated. `20261212000001-02` add the academic model; `20261212100001-03` hold invites, class items (posting, merging, confirmations) and the open timetable. `20261213000001-05` are the second security pass (deletion queue, vote tenure, rate limits, groups, function privileges); see "Security pass 2" below.
- `seed.sql` fictional data only (2 colleges plus one in another university, 3 classes, 6 users, a DM, a private group).
- `tests/` its own npm package (PGlite and vitest). Nothing else in the repo depends on it.

## Run the tests

```
cd supabase/tests
npm ci
npm test
```

Every migration except pgmq, and the seed, are applied for real; Supabase's own pieces (`auth.users`, `auth.uid()`, `auth.jwt()`, roles `anon`/`authenticated`/`service_role`, a minimal `storage.objects`) are stubbed in `tests/setup.js`.

## The academic model (migrations 20261212000001 and 02)

An authority sets a curriculum, institutions deliver it, learners enrol in it. Every rung is optional.

```
orgs (university | college | school | board | exam_body | provider ...; parent_id, aliases[], external_ids)
  |  authority_org_id
curricula (versioned: version_label, based_on_id -> previous/parent, label_pack, credit_scheme,
  |         source_url + source_hash, status draft|published, program_id -> legacy programs)
  +-- requirement_groups (all | pick_n | min_credits)
  +-- curriculum_courses (stage?, group?, required)  --> courses (owner_org_id?, code, credits + credit_scheme,
                                                          predecessor_id)
                                                          |
                                                    syllabus_nodes (recursive; stable key; kind label;
                                                          |         parent_id; concept_id?)
                                                    concepts <--> concept_edges (typed; external_ids: wikidata, openalex)

auth.users --< enrolments (role primary|minor|prep|self; org?, curriculum?, course?; at least one set)
auth.users --< proposals (missing institution|curriculum|course|topic; max 10 per 24 h; staff resolves)
```

- Labels come from `curricula.label_pack` (max 8 keys: stage, unit, topic ...). No country or word lives in a column.
- Provenance on every reference table: `source`, `trust` (official | crowd | unconfirmed | inferred), `confirmed_by`. Trust is by count: `crowd` is only legal with 2 or more distinct confirmers (a check constraint). Who increments `confirmed_by` belongs to the confirmations work on feat/db-class; this branch only stores the count.
- RLS: reference tables are readable by anon and signed-in users, with no write grants at all (service_role only, even admins). Draft curricula are visible to admins only. `enrolments` are mine only (30 per user). `proposals`: insert and read my own; `status` cannot be set by the user; only admins resolve.
- Legacy tables stay and still work. `private.sync_legacy_to_academic()` mirrors them into the new tables with the same ids (migration 02 runs it; `seed.sql` runs it again). So `page_placements.topic_id`, past questions and `classes` still point at valid rows, and the app reads the syllabus through `curricula -> curriculum_courses -> courses -> syllabus_nodes`. New curricula do not need legacy rows.
- Seed: KTU `B.Tech 2024` (CSE S5 only; production has S1 to S8 from `20261215000030`) plus the fictional ESU, and MITS (Muthoot Institute of Technology and Science, Puthencruz) as a KTU college org with trust `unconfirmed`. MITS has no class: branch, semester and division are unknown.

### Add a new university's curriculum

Run as service_role (SQL editor or a script). Nothing here touches legacy tables.

1. `insert into orgs (kind, name, short, country, aliases, external_ids, source, trust)` for the university, then colleges with `parent_id`. Use `trust = 'unconfirmed'` until checked.
2. `insert into curricula (name, version_label, authority_org_id, label_pack, credit_scheme, source_url, source_hash, status)`, status `draft`. The label pack names the words: `{"stage":"Trimester","unit":"Unit","topic":"Topic"}`.
3. For each course: `insert into courses (owner_org_id, code, title, credits, credit_scheme)`, place it with `insert into curriculum_courses (curriculum_id, course_id, stage)`, and put electives in `requirement_groups` (`pick_n`, n = 1) via `group_id`.
4. Add the tree to `syllabus_nodes`: top level has `parent_id` null, children point at their parent (same course only, enforced). Give every node a stable `key` (`m3`, `m3/dijkstra`); keep it when the syllabus is revised.
5. Optionally set `concept_id` (insert into `concepts` with `external_ids`, e.g. `{"wikidata":"Q..."}`) so the topic links to other universities.
6. Revising: `select new_curriculum_version(<curriculum>, '2027 scheme')` (same courses, draft, `based_on_id` set) and `select new_course_version(<course>)` for a course whose content changed (same node keys, new ids, `predecessor_id` set). Edit the copy, then set `status = 'published'`.
7. To have the app read it for a class, set `curricula.program_id` to the class's program (the app takes the newest published curriculum for it).
8. If someone proposed it first, mark the `proposals` row `accepted` and set `resolved_id`.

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

## Classes, invites and posting (migrations 20261212100001 to 3)

Rule behind all of it: anyone in a class can post notices, dates, timetable changes and files, and can share the invite. The `rep` role gives no approval power over class content (it still can remove a member and delete class chat messages, from migration 2). Trust is the number of distinct people who saw or confirmed a thing. 18+ only. No portal credentials.

### Invites
- `peek_class(code)`: callable signed out. Returns institution, programme, term label ("S5"), group name, member count, and nothing else (no class id). A miss returns no rows and counts against the caller's address (first `x-forwarded-for`; one shared bucket if missing): 20 misses in 10 minutes, then error 54000.
- Codes expire 30 days after creation or rotation. Any member can read the code and call `rotate_invite_code(class)` (10 a day); the old code dies at once. Codes match case-insensitively.
- `join_class(code)` now requires current consents: the latest `age_18` is granted and the latest `terms` is granted for `private.current_terms_version()` (bump that function when the terms change). A wrong or expired code returns NULL, not an error, because a raising function rolls back its own attempt counter; 10 misses an hour per user, then 54000. Suspended accounts get PH002, missing consent PH001.
- `create_class(college, programme, semester, division)`: any consenting signed-in user, 5 a day. The programme must belong to the college's university; a user's college is set on first use and must match after. A duplicate (college, programme, semester, division) fails 23505 and shows no code. The creator is stored in `classes.created_by` and joins as an ordinary `student`.
- `report_class(class, kind, body)` (wrong_info, squatting, claim, abuse): any signed-in user, even a non-member; reporters read their own, admins read and close all. No automatic effect.

### Posting and merging (`class_items`, `item_sightings`, `item_flags`)
All writes go through RPCs; tables have no write grants. Members read items of their class.
- `post_or_merge(class, kind, title, text, due, all_day, due_checked, subject, source_kind)` returns the merged item. It joins an existing item when the normalised text hash matches any of its sightings, or when kind is not `other`, there is a date, and kind + subject + due day (Asia/Kolkata) are equal. This mirrors `dedupeCards` in `prototype/src/ingest/notice.ts`, except the hash is made on the server (sha256), skipped when the normalised text is under 12 characters, and never made from non-Latin text.
- `seen_via` = distinct people with a sighting. The same person posting again adds nothing. 30 posts an hour per user.
- Date state: `none`, `inferred` (parsed, nobody has said it is right), `checked` (a person set or approved this exact date). A second poster does not check a date; `confirm_item` does. Notifications and countdowns must use only `checked`.
- Corrections (`correct_item`): each person has one current vote per field. Date: all sightings with a date vote. Title and subject: only the creating post and corrections vote. Most distinct voters wins; a tie goes to the newest vote. So a lone correction beats a lone original, and two people agreeing beat one corrector. Full history stays in `item_sightings`.
- Removing a wrong post (open founder question, current default): any member who did not post or confirm it can `flag_item`. The item is hidden from the class when distinct flags >= N and flags > seen_via, with N = `private.removal_flag_threshold()` (3). It comes back by itself when confirmations catch up. A poster can `retract_item`: if nobody else saw it, it is gone for good; otherwise only their own sightings are withdrawn. Hidden and retracted rows are kept for admins.

### Timetable
Any member can insert, change or delete `timetable_entries`. A trigger stamps `set_by` from the JWT. Every change lands in `timetable_history` (old row, new row, who, when; members read it). 300 changes an hour per person. Last write wins on the live row; there is no undo RPC yet. The app's "replace the whole grid" writes many rows, so one edit can use a large part of that budget.

### Lifecycle
- `profiles.status` is `active` or `suspended`, changed only by an admin through `admin_set_user_status`. `private.is_member`, `is_rep`, `my_college`, `my_university` and `can_see` return nothing for a suspended user, so a live JWT stops reading class content and cannot post or join. Not gated: the user's own profile (so they can see why), their own study data and DMs. Auth-level `banned_until` still has to be set separately.
- Consent evidence: migration 9 deletes consents with the account. A `before delete` trigger on `auth.users` first copies the `terms` and `age_18` rows into `consent_evidence` under a one-way hash of the user id (service role only). Whether that is lawful, and for how long, is a question for counsel.

## Decisions baked in (change in the migrations if you disagree)

- Admin is a JWT claim `app_metadata.role = admin`. It lets an admin read takedowns, grievances, consents and all files. Admins cannot read study sessions or private conversations.
- Account deletion: see the header of `migrations/20261211000009_account_deletion.sql`. Uploaded files are deleted, not anonymised.
- Takedown requests need a signed-in requester. A rights holder with no account needs an Edge Function using the service role.
- Search and `pages_for_topic_key` are SECURITY INVOKER, so RLS filters every hit. Search language is English only.

## Connecting the app

The front end (`prototype/`) reads and writes through one seam, `prototype/src/data/api/`. Two adapters sit behind the same `Api` interface: `demo` (the seed data and the Zustand store, the default) and `supabase` (this schema, through `@supabase/supabase-js`). `api/index.ts` picks the backend once, at build time.

### Switch it on

1. Create the project and push the migrations (see "When the Supabase account exists" above).
2. In Authentication, enable the Email provider (magic link) and the Google provider, and add the app's URL (for local dev `http://localhost:5190/`) to the redirect URLs.
3. In `prototype/`, copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Project settings, API: the project URL and the anon/publishable key). Never a service-role key: every `VITE_` variable ships to the browser.
4. `npm run dev`. Both variables set means supabase mode; either one missing means demo mode, exactly as before.
5. Make a class and give out its join code: insert into `classes`, then read the generated code from `class_join_codes` (it is created with a default). Add yourself as `rep` in `class_members` by hand once; every later student joins with the code.

### What a student sees in supabase mode

Sign-in screen (email link or Google), then a "Join your class" step that calls `join_class(p_code)`, then the app. `/terms` and `/privacy` stay readable signed out. Errors from `join_class` are turned into sentences (`P0002` bad code, `42501` another college, `28000` signed out).

### Converted to the seam

- Notes library (files for the class, college or all-KTU circle, their placed page ranges, the syllabus tree in the sidebar, past questions for a topic) and the viewer's file lookup.
- Timetable page (read, plus rep-only edits) and study blocks (add, remove).
- Study sessions: the Me heatmap, the Home "Studied" figure and the Home goal gauge (read). `sessions.record` exists but nothing calls it yet.

Every converted read shows real progress (the same cell bar as the PDF reader) and an error with "Try again". The demo adapter returns already-settled promises, so demo screens render on the first frame, byte-identical to before.

### On the interface and in the adapter, but no screen uses it yet

Kept answers, class messages (read and post), progress (the schema has no per-module progress table, so supabase returns an empty list), consent, takedowns.

### Not converted (still demo data in every mode)

- Home: exam countdown, readiness, deadlines, the Today tile (it still reads the store's timetable), the guide's suggestion.
- Classroom and subject pages, the margin sheet, Ask, kept answers on screen, practice, Me (guide notes, progress), Search (its index is the bundled page text), the legal screens (consent gate, takedown form and log, share sheet, delete account: they still use the local legal store).
- The PDF itself: `pdf-early.ts` fetches `/samples/<id>.pdf`. In supabase mode it needs signed URLs from the `notes` bucket and the `previews` bucket.
- Uploading a file, a "Sign out" button inside the app (only the join step has one), the "Just came in" feed and the Series 2 portion tile (both hidden in supabase mode: no table behind them).

### Schema gaps the seam had to work around

- `study_blocks` and `study_sessions` have `subject_id` and `topic_id` but no `module_id`. A block keeps its module in `note` as `module:<id>`; a session keeps only its subject.
- `study_sessions` records when a session was logged, not when it began. The start is worked back as logged-at minus minutes, which is what the heatmap's time-of-day buckets use.
- `timetable_entries` has no label for a lab or MOOC hour. An entry with no subject shows its `room` text as the slot name, and counts as a lab if that text contains the word "lab".
- `takedown_requests.reason` is one free-text column. The app's reason id and details are packed as `<reason>\n<details>`.
- Profiles are visible only within your own college, so an uploader from another college shows no name.

### Tested and not tested

Unit tests (`npx vitest run` in `prototype/`) cover the row-to-type mappers and, with a recording fake client, the queries each adapter function builds, the circle filters, the progress reports, the error paths, and the join and sign-in calls. A browser check against a dead local address confirmed the sign-in screen, the "Failed to fetch" message and the signed-in error state.

Never run: any real PostgREST response, RLS as the app's users would hit it, magic-link and Google redirects, `join_class` against a real database, the `.limit(5000)` on placements at real scale (PostgREST's `max-rows` setting may cap it lower), embedded selects like `class:classes(... program:programs(code))` against the real foreign keys, and the React query hook on a genuinely slow network.

## Security pass 2 (migrations 20261213000001 to 5)

### Account deletion (really deletes)
- Every deleted `files` row queues its objects in `pending_storage_deletions` through a trigger: the PDF in `notes` and the folder `{file_id}/` in `previews`. Whoever deleted the row (the owner, a cascade, the erase) makes no difference.
- `delete_my_account()` is gone. The only way in is the Edge Function `delete-account` (JWT checked, service role): `erase_account_data(uid, delete_shared)` wipes the data in SQL, the function empties Storage through the Storage API (the queue, plus strays under `notes/{uid}/`), and only then calls `auth.admin.deleteUser`. If Storage cannot be emptied the account stays open and the person can try again; every step can be repeated.
- **Shared files stay by default** (founder decision). A file with `class_id` set or a share level wider than `class` keeps its row and its bytes; `uploader_id` becomes NULL (show "a former member") and Storage ownership is released so the user can be deleted. `deleteShared: true` deletes them too. Private files go always. A file named in a takedown request that was not rejected goes always (the table has no "personal information" category, so any such request counts).
- **The terms and privacy notice must say this** (kept shared files, detached from the person; the CC BY consent row of such a file goes with the account). Counsel to review.
- Deploy: `supabase functions deploy delete-account`. It reads only `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, which the platform injects; set nothing by hand and commit no secret.
- Only on the real project: that `auth.admin.deleteUser` succeeds for a user whose kept objects have `owner` and `owner_id` cleared (the migration updates both columns, unverified against real Storage); that `list` and `remove` behave as `drain.ts` assumes; that the CORS preflight works from the app origin. Tested here: the SQL (both paths, the queue) and `drain.ts` against a fake bucket.

### Votes need tenure (72 hours)
`private.vote_tenure()` is the one constant. Confirm, correct and merge sightings and flags from someone who joined the class less than 72 hours ago are recorded but count for nothing (`seen_via`, checked date, title/date/subject tally, hiding). The creating post always counts. `item_confirmers(item)` gives members the display names with `counts` and `new_member`, so the card can say "Anu, Rahul and 3 others" and "joined today". An item is re-judged when it is next recomputed (any post, confirm, correct or flag), so a vote that has just aged in shows after the next action.

### Rate limits
`peek_class` also has a global ceiling: 300 misses per 10 minutes for everyone, because the per-address key is the first `x-forwarded-for` entry, which a client may forge. **On the real project, send a forged `X-Forwarded-For` to `peek_class` and see whether `private.client_key()` changes**; if it does, key on the last hop the platform appends. `private.cleanup_rate_events()` drops rate events older than a day and finished queue rows older than 30 days; migration 3 schedules it hourly with pg_cron when the extension is installable, otherwise call `public.run_maintenance()` (service role) from any scheduler.

### Groups
A group creator can add themselves and people who share a class with them (`private.shares_class`). Anyone else gets an invite (`add_to_group`, 30 a day) and joins with `accept_group_invite`. DMs are unchanged.

### Function privileges
New functions get no EXECUTE for PUBLIC, anon or authenticated; grant explicitly in the migration that creates them. That includes helpers in `private` that RLS policies call (`grant execute ... to authenticated`): forgetting fails loudly, never opens a hole. Anon may run only `peek_class`, `search_all`, `pages_for_topic_key`; `tests/security2.test.js` fails if that list changes.

## Before the alpha: email and sign-in abuse (dashboard steps)

The local CLI cannot set these, and neither is in `config.toml` as a live value (no secrets in the repo). `otp_expiry` is set to 600 s in `config.toml`; on the hosted project set it too.

1. **Custom SMTP** (the built-in sender allows 2 emails per hour for the whole project, so the third student cannot sign in). Create a Resend, Postmark or SES account and verify the sending domain (SPF, DKIM). Dashboard: Authentication, then Emails (Settings), SMTP Settings, turn on Enable custom SMTP, enter sender email and name, host, port, username, password, Save. Then Authentication, Rate Limits: raise "emails sent per hour" above the 2 default. Send yourself a code from the app to check it. The email template must print `{{ .Token }}`.
2. **Auth OTP expiry**: Authentication, Providers, Email: "Email OTP Expiration" = 600 (seconds).
3. **Cloudflare Turnstile**: in Cloudflare, Turnstile, Add widget for the app hostname, copy the site key and the secret. Supabase dashboard: Authentication, Attack Protection, Enable Captcha protection, provider Turnstile, paste the secret, Save. The site key is public and goes in the app (`VITE_TURNSTILE_SITE_KEY`, not yet wired: `sendEmailCode` must pass `options.captchaToken` to `signInWithOtp` first, or sign-in breaks the moment captcha is on). Never put the secret in the repo or in a `VITE_` variable.
4. Keep Google sign-in off or behind the same captcha decision; set Site URL and redirect URLs to the final origin.

## File bytes in Cloudflare R2 (migrations 20261214000600 and 20261214000610)

File bytes go to the R2 bucket `peerhall-files`, never to Supabase Storage. The `notes` bucket and its policies stay for old rows; nothing new is written there.

- `functions/r2-sign` (verify_jwt = true) answers four actions. `upload` inserts the `files` row with the caller's own JWT (so class membership and the 2 GiB / 50-a-day quota are judged by the database), sets `storage_path = 'r2:classes/<class>/files/<file>.pdf'` and `status = 'queued'` with the service role, and returns a 5 minute PUT URL signed for exactly that content type and byte length. `confirm` checks the object is at R2 with the announced size and sets `status = 'ready'` (a wrong size deletes the object and the row). `download` returns a 5 minute GET URL only for a row the caller can read. `delete` is for the uploader and removes row and bytes.
- Lists show only `uploaded` and `ready` files, so a half-finished upload is invisible to everyone but its uploader and is swept after an hour.
- `publish_file_pages(file, pages, placements)` is the one write path for page text and placements (`file_pages` has no client grant). Replaces what the uploader sent before.
- `publish_past_questions(file, year, exam, questions)` (migration `20261217000600`) is how a shared past paper becomes `past_questions` rows. Only the uploader, while a member of the file's class, for a listed file with `origin = 'past_paper'`, on the file's own subject; module and topic must belong to it or are left empty. The rows take the file's circle (`share_level`, and the new `class_id` that `pyq_read` passes to `can_see`), replace on a second call, narrow when the file narrows and go when it is deleted. The app splits the paper on the device with fixed rules (`prototype/src/ingest/past-paper.ts`, no AI) and calls this after `publish_file_pages`; a server without it just gets no questions.
- Deleting a `files` row queues `bucket = 'r2'` with the object key; `delete-account` drains it through the same signer (`_shared/sigv4.ts`, tested against AWS's published example).
- Secrets on the project: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`. Bucket CORS must allow GET, PUT and HEAD with the `content-type` header from the site's origin.
- `20261214000610_ktu_reference_data.sql` is production data: KTU, B.Tech CSE, semester 5 (5 courses, 20 modules, 111 topics, 111 topic keys) and one unconfirmed college (MITS), mirrored into the academic model. `seed.sql` clears it first because the fixtures use their own ids.
- `20261215000030_ktu_cse_2024_s1_to_s8.sql` is production data too, GENERATED from `reference/ktu-cse-2024/s1.json` ... `s8.json` by `reference/ktu-cse-2024/build-migration.mjs` (edit the term file, rerun the script; `--check` fails when the migration is stale, and both test suites run it). It adds KTU B.Tech CSE semesters 1 to 8 (115 courses, 400 modules, 3628 topics) through the legacy tables and the sync, then fixes what the legacy tables cannot say: `courses.category` (core, program_elective, lab, project, mooc ...), `trust = 'unconfirmed'` for every course whose code or text the sources did not confirm, scheme-code `aliases`, and one `requirement_groups` row (`pick_n`, n = 1) per pick-one basket with its options `required = false`. That includes S5's Artificial Intelligence, now one PE-2 option. The app gives a student every required course of their stage plus what they picked (`enrolments`, written by `Api.chooseElectives`); labs, projects and MOOCs are listed as other courses, not subjects. Slots with no confirmed course list (minor, honours, open electives from other departments) are in the term files as `openSlots` and are not loaded.
- `prototype/scripts/real-e2e.mjs` runs the whole flow against a real project or a local stack with three throwaway users (see its header).

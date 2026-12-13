# Production change log

Every change made to the real Peerhall Supabase project (`peerhall`, Mumbai) and its connected services. Newest at the bottom. Never edit old entries; add a new one to correct them.

Standing approval (founder, 2026-12-14): database changes may be applied without asking, only after the full database test suite passes, and each one is recorded here. Anything that deletes real data still needs a yes first.

No keys, passwords or tokens are ever written here.

| When (IST) | What changed | Checks before | Result |
|---|---|---|---|
| 2026-12-13 | Repo linked to project ref `hizpyulfrzhnzxitdscl` (ap-south-1). | Dry run listed 25 pending migrations. | Linked. |
| 2026-12-13 | Applied 25 migrations, `20261211000001` to `20261214000200` (founder said yes). | Database tests passing at the time. | All applied. 44 tables, 0 without row level security. Buckets private. Advisors: 0 errors. |
| 2026-12-13 | Auth settings: site URL `https://thylacinehq.github.io/peerhall/`, redirect URLs (live site + localhost:5173), 6-digit codes, 10-minute expiry. API settings left at Supabase defaults. | Config diff reviewed; only auth changed. | Applied. Code-email templates refused on the free tier with the built-in sender; parked in `config.toml` until custom SMTP. |
| 2026-12-13 | Live isolation check with 2 throwaway users (created and deleted with the secret key). | - | 8/8 pass: own profile only, cannot read or edit another's profile, no classes before joining, consent evidence hidden, storage empty, non-admin cannot suspend, bad invite rejected. Test users deleted. |
| 2026-12-14 | Function secrets set: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` (Cloudflare R2 bucket `peerhall-files`, company account). | Key tested first: put 200, get ok, delete 204, other buckets 403. | Set. Token was pasted in chat: roll it once uploads work. |
| 2026-12-14 | Applied 4 migrations: `20261214000300_client_errors`, `20261214000400_chat_moderation`, `20261214000500_file_tags`, `20261214000501_consent_personalise`. | Database tests: 257 passed, 1 skipped. Dry run listed exactly these 4. | All applied, remote up to date. Advisors: 0 errors, 26 warnings (intended callable functions). Live isolation check 8/8, test users deleted. |
| 2026-12-14 | Applied 4 migrations: `20261214000600_r2_file_storage`, `20261214000610_ktu_reference_data`, `20261214000700_moderator_console`, `20261214000800_start_your_class`. | Database tests: 329 passed, 1 skipped. App gate passed (841 tests, 37 e2e steps). Dry run listed exactly these 4. | All applied, remote up to date. Advisors: 0 errors, 37 warnings (intended callable functions). Reference data: 5 KTU S5 courses, 131 syllabus nodes, 1 college (MITS, unconfirmed). 0 real users. Live isolation check 8/8, test users deleted. |
| 2026-12-14 | Edge Functions `r2-sign` and `delete-account`: deploy attempted, blocked pending founder approval (function deploys are outside the standing OK for database changes). | - | Not deployed. Uploads in supabase mode wait on this. |
| 2026-12-14 | Auth email: custom SMTP via Resend (`smtp.resend.com:465`, sender `Peerhall <no-reply@mail.thylacine.site>`, sending-only key read from the founder's Windows user env at push time), 6-digit code email templates switched on, email rate limit 30/hour requested. Domain `mail.thylacine.site` added in Resend by the founder, DNS (DKIM, SPF, bounce MX) in the personal Cloudflare account; root DMARC already present. | Public DNS showed all records. Config diff showed only SMTP + templates. | Applied, auth config up to date. Test code sent to the company Gmail: API 200. Creates an auth user for that address (no profile or consent until sign-in finishes). |
| 2026-12-14 | Sign-in email wording: subject "Your Peerhall sign-in code"; added "Never share this code. Peerhall will never ask for it by phone, chat or email." | Config diff showed only the 2 template subjects and bodies. | Applied, auth config up to date. |

# Spec: Feature 1, First run (landing to first action)

Status: plan, 2026-12-13. Steps 1.1 to 1.8 of `docs/FLOW-LOG.md`. This is the PLAN team output; no app code was changed.
Test target: the REAL build (production settings, Supabase). The staging demo shows the same screens with a pretend sign-in (`data/api/demo-auth.ts`); a check says "real" when it only applies to production.

Words used: S = a signed-out student, M = a signed-in member.

## 0. What I found in the code (read this first)

These facts shape every step. Each is a defect or a gap the Flow and Debug teams must check.

1. **Consent is saved on the device only.** `useLegal` (`data/legal.ts`) persists consent to localStorage. `api.consent.current()` and `api.consent.record()` exist in `data/api/supabase.ts`, but nothing in the app calls them. The server functions `join_class` and `create_class` refuse with `PH001` unless `consents` has a granted `age_18` row and a `terms` row at the current version (`private.has_current_consents`). So on production a student who ticks the box can still be refused at join, and a second device asks again. This is the root of founder defects 1.3 and 1.8.
2. **The terms version lives in two places** that must match: `CONSENT_VERSION` in `legal-rules.ts` and `private.current_terms_version()` in migration `20261212100001`. Bumping one and not the other refuses everybody. It needs a test that reads both.
3. **Google sign-in is a full-page redirect** (`signInWithOAuth`). Google shows the Supabase project address. `SignInPanel` sets `busy=true` and never clears it on success, so when the browser restores the page from its back-forward cache (Back from Google) the buttons stay disabled and the page looks frozen. Only an error in the URL (`oauthReturnError`) clears it.
4. **Supabase email codes last 1 hour by default**, but the screen says 10 minutes. The auth setting `mailer_otp_exp` must be 600 on production, or the copy is a lie.
5. **The college search is `ilike` on name and city only** (`supabase-classes.ts`, limit 30). No typo tolerance, no aliases column on `colleges`, no `pg_trgm`. `orgs` and `courses` already have `aliases text[]`; `colleges` does not.
6. **There is no in-app-browser handling.** Opening a link from Instagram, then tapping Google, gives Google's `403 disallowed_useragent`: a dead end with no way back.
7. Landing search says "Sign in below to search your class syllabus" when signed out on real, so 1.1's "syllabus tree, search" is not usable before sign-in. Decision 4.
8. The "new class" invite card is remembered in localStorage only (`peerhall-new-class`), so it does not follow the creator to a second device.

## 1. Research, short (cited)

**Email code sign-in.** Use one real text input with `inputmode="numeric"` and `autocomplete="one-time-code"`, not `type="number"` (breaks paste, drops leading zeros). Strip non-digits on every input and on paste, cut to 6, and show a 30 to 60 second resend cooldown in plain words ([Twilio](https://www.twilio.com/en-us/blog/developers/best-practices/otp-input-forms-html), [web.dev](https://web.dev/articles/sms-otp-form), [uxpatterns.dev](https://uxpatterns.dev/patterns/forms/code-confirmation)). Peerhall already does this; the gaps are the expiry copy and the wrong-versus-expired wording. Supabase: one email per address per 60 s by default, expiry default 1 hour, and the codes to branch on are `otp_expired` and `over_email_send_rate_limit`, not message text ([error codes](https://supabase.com/docs/guides/auth/debugging/error-codes), [passwordless email](https://supabase.com/docs/guides/auth/auth-email-passwordless)). Mail scanners can burn magic links, which is why Peerhall sends codes.

**Google: popup versus redirect.** Google's older library defaults to a popup and reports `popup_closed_by_user`. One project reports mobile popups opening a new tab that never returns, so it uses full redirect on mobile and popup on desktop; FedCM removes the popup, but Brave Shields has blocked it and left a frozen card ([Google reference](https://developers.google.com/identity/sign-in/web/reference), [Brave issue](https://github.com/brave/brave-browser/issues/53689)). Verdict for Peerhall: keep redirect, because it works on every phone and no popup blocker applies. Fix the three things around it: cancel, Back (back-forward cache) and the address shown.

**In-app browsers.** Google blocks its sign-in page in embedded webviews with `403 disallowed_useragent` (policy since 30 Sep 2021). The supported answer is the system browser or a Custom Tab, and faking the user agent is against the terms ([Google blog](https://developers.googleblog.com/upcoming-security-changes-to-googles-oauth-20-authorization-endpoint-in-embedded-webviews/), [MojoAuth](https://mojoauth.com/blog/in-app-browser-login-passkeys-oauth-magic-links), [OpenOut](https://openout.app/blog/google-sign-in-error-disallowed-useragent)). I found no source saying WhatsApp behaves the same; test it. So: detect by user agent where we can, and always keep the email code as the path that works.

**Age and consent.** India's DPDP Rules (notified 13 Nov 2025; the children's rule, Rule 10, applies from 13 May 2027) treat anyone under 18 as a child and need verifiable parental consent, which is why Peerhall is 18+ only. Practitioner sources say a consent record should hold timestamp, notice version and mechanism, and that users are told again when the notice changes ([matters.ai](https://www.matters.ai/compliance/dpdp/dpdp-rules-2025), [acavya](https://acavya.com/guides/verifiable-parental-consent-dpdp-rules)). That is commentary, not the rule text; counsel should confirm. Peerhall's `consents` table (append-only, with `terms_version` and `created_at`) and `consent_evidence` already fit; the missing piece is writing to them.

**Invite previews.** Discord shows server name, description, approximate member count and an error for expired or invalid links, all without sign-in ([Discord.dog](https://discord.dog/blog/discord-invite-preview)). Peerhall's `peek_class` already returns institution, programme, term, group and member count. I found no Slack-specific source; treat Slack as unverified.

**Onboarding to a first action.** Duolingo lets people do the first lesson and delays sign-up; the "about 20 percent more daily users" figure is quoted from an interview I could not verify ([Appcues](https://goodux.appcues.com/blog/duolingo-user-onboarding), [relaunch.ai](https://relaunch.ai/blog/duolingo-onboarding-teardown-7-b-tests-behind-their-9-conver.html)). Notion's invite step can be left empty and its empty state gives one cue plus a template; Slack's invite step is skippable ([useronboarding.academy](https://useronboarding.academy/onboarding-teardowns/notion), [userpilot](https://userpilot.com/blog/slack-onboarding/)). Peerhall cannot delay sign-in, because the class is the product. So we copy the rest: a preview before any question, no step that blocks without a reason, and one action at the end.

**Institution list.** AISHE (Ministry of Education) counts about 45,000 colleges under 328 affiliating universities. A dataset "All Colleges as per AISHE Dashboard" (about 4 MB) is on the [Aikosh platform](https://aikosh.indiaai.gov.in/home/datasets/details/all_india_survey_oh_higher_education.html); university codes look like `U-0260` (Kerala University). I could not confirm the college code format or the licence; verify both before importing. Fuzzy search: a `pg_trgm` GIN index (`gin_trgm_ops`); `word_similarity` and the `<%` operator suit search boxes better than whole-string `similarity()`; GIN is weak for ranked nearest-neighbour, so filter with GIN and rank in the query ([Postgres docs](https://www.postgresql.org/docs/current/pgtrgm.html), [Encore](https://encore.dev/articles/postgres-trigram-search)). I found no source on aliases; the alias design below is our own.

## 2. The flow in one picture

```
/ (landing) -> tap Google or Use email
/j/CODE (preview) -> same sign-in panel
      |
 [age + terms sheet: only if this device has no record yet]
      |
 provider opens -> session exists -> write consent rows (if the server has none)
      -> name (if blank) -> code | no code -> confirm class -> Today with one action
```

Order rule (settles "asked again and again"): **age and terms are asked once, before the provider opens, and written to the server the moment a session exists.** After that no screen asks again on any device, until `CONSENT_VERSION` changes.

## 3. Steps

---

### 1.1 Landing

**Purpose.** Tell a stranger what Peerhall is in five seconds and put sign-in and the invite code within one tap.

**Happy path.**
1. S opens https://peerhall.pages.dev on a phone. Sees the headline, a short moving demo, a search box, the sign-in card (Continue with Google, Use email), "Have an invite code?" and Terms / Privacy links.
2. S taps Continue with Google or Use email: go to 1.3, then 1.4.
3. Or S pastes a code or link into the code box and taps Look up: go to 1.2.

**States.**
- Loading: the page is static and draws before any check. The sign-in check shows a progress bar "Checking your sign-in" and, after 15 s, "Peerhall is taking too long" with Try again (exists).
- Empty: n/a.
- Error, sign-in check fails: "Sign-in could not be checked", the reason, Try again (exists).
- Offline: the page still loads from cache after one visit. Tapping a sign-in button offline shows "Could not reach Peerhall. Check your connection and try again." and the buttons stay usable.
- Not allowed: n/a.
- Already signed in and in a class: S never sees the landing; `/` goes to Today. Signed in without a class: the join flow (1.5, 1.6).
- Returning user, signed out on purpose: the landing, nothing extra.
- Returning user, session ended elsewhere: the "Your session ended" page with one button back to sign-in; the page they were on is remembered (exists).
- Account deleted: the goodbye page, then the landing on tap (exists).
- Second device: same as a new visitor.
- In-app browser: banner above the buttons, see 1.4a.
- Search box signed out on real: see decision 4. Until decided, the note "Sign in below to search your class syllabus" stays and must not look like an error.

**Acceptance checks.**
- 1.1-A1 At 390 px and 1440 px there is no sideways scroll and every button is at least 44 px tall.
- 1.1-A2 Headline and both sign-in buttons draw in under 2 s on a throttled "Fast 3G" profile, with no sign-in call needed to draw them.
- 1.1-A3 Real build: the page shows no sample student names, notices or files, and nothing says "demo".
- 1.1-A4 A code typed with spaces, or a whole `/j/ABC123` link pasted into the code box, reaches the preview for that code. A 3-character code shows "Codes are 4 to 32 letters and numbers" and does not navigate.
- 1.1-A5 Signed in and in a class, opening `/` lands on Today with no landing flash longer than the sign-in check.
- 1.1-A6 With the network off after first load, tapping Continue with Google shows a plain offline sentence within 3 s, and the button works again once online, with no refresh.
- 1.1-A7 Terms and Privacy links open inside the app and have no "Draft" markers a user would rely on (release checklist item 5).

**Data written.** None. Reads nothing from Supabase before sign-in except `peek_class` via 1.2.

**Out of scope.** Marketing pages, pricing, a language switcher, a live syllabus tree before sign-in (decision 4).

---

### 1.2 Invite preview (`/j/CODE`)

**Purpose.** A classmate's link shows which class it opens before anything is asked of S.

**Happy path.**
1. S taps a link a classmate sent in WhatsApp.
2. The page shows "You are invited to join a class" and a card: college, programme, term label, group, member count (from `peek_class`). No member names.
3. S taps Join this class. The sign-in card opens in place, saying "Your invite is saved."
4. After sign-in, the join flow lands on the confirm step for this class (1.6).

**States.**
- Loading: "Looking up the class", announced as a status. After 20 s it becomes the error state with Try again (exists in `usePeek`).
- Bad code (wrong, expired, rotated, not found): "This link is not valid. Ask anyone in your class to send it again", with a button to enter another code. Wrong and expired look the same on purpose; the server counts misses and we do not reveal which.
- Rate limited (`54000`): "Too many tries. Wait a little and try again."
- Offline: "Could not reach the server. Check your connection and try again." with Try again.
- Already signed in, not in a class: the join flow reads the code from the URL and goes to confirm (exists).
- Already signed in and already in this class: Today, with the toast "You are already in this class." (today the route redirects silently; add the toast).
- Already signed in and in a different class: Today; the code is dropped; no error (decision 3).
- Returning user, signed out: the same preview, then sign-in.
- Second device: the code lives in sessionStorage and does not follow S; the link does. Fine.
- In-app browser: the preview works (plain page); the sign-in panel shows the in-app notice (1.4a).
- Link preview in chat apps: the static page carries generic Open Graph tags (title "Join your class on Peerhall", one line, one image) and no class data. Crawlers do not run the app, and class details should not be handed to bots. A per-class preview is later.

**Acceptance checks.**
- 1.2-A1 `/j/<valid code>` signed out shows the class card with a non-empty institution and a member count within 2 s on a normal connection, with no sign-in prompt before it.
- 1.2-A2 `/j/<garbage>` shows "This link is not valid" and an enabled button; no spinner lasts more than 20 s.
- 1.2-A3 After Join, email sign-in and name, S reaches confirm for the same class without retyping the code. The same holds after the Google round trip on Android Chrome and iPhone Safari.
- 1.2-A4 "Not my class" clears the saved code (sessionStorage `peerhall-invite-code` is gone) and returns to the landing.
- 1.2-A5 Pasting the link into WhatsApp shows the Peerhall title and image, not a blank card or "localhost".
- 1.2-A6 Six wrong codes in a row end in "Too many tries", not a crash or a blank card.
- 1.2-A7 Real build: the card never shows the demo class.

**Data written.** None for S. Reads `peek_class(p_code)` (over `classes`, `class_join_codes`, `colleges`, a `class_members` count). The server counts failed guesses (migration `20261213000103_rate_limit_hardening`).

**Out of scope.** Naming who invited, class photos, per-class link cards for crawlers, QR codes.

---

### 1.3 Age and terms

**Purpose.** Confirm S is 18 or older and accepts the terms, once, on the record, kept on the server.

**Happy path.**
1. S taps a sign-in button for the first time on this device. A sheet "Before you start" opens: "I am 18 or older" / "I am under 18", a box "I accept the terms of use and the privacy notice" (both link to the pages), and Accept and continue (disabled until 18+ and the box are ticked).
2. S ticks both and taps Accept and continue. The sheet closes and the provider opens (Google) or the email field appears.
3. After sign-in succeeds (1.4) the app writes the two consent rows to the server. S sees nothing.
4. Next time, on any device, S signs in and is not asked.

**States.**
- Loading: n/a for the sheet. The write after sign-in runs behind "Checking your sign-in".
- Empty: n/a.
- Under 18: see 1.4b.
- Error on the write (network): carry on to the next screen, retry the write before the first server call that needs it (join, create). If it still fails: "We could not save your agreement. Check your connection and try again." with Try again. Never ask the questions again to recover.
- Offline: the sheet works offline (it is local); the write waits for the session.
- Not allowed: n/a.
- Already signed in, server has a current record: the sheet never opens.
- Already signed in, server has an OLD terms version: the sheet opens once, titled "The terms changed" with one line on what changed. Accepting writes a new `terms` row only; age is not asked again.
- Returning user, same device: no sheet.
- Second device: no sheet. The device reads the server record at sign-in and fills the local copy from it.
- Account deleted, new one made: asks again (new user id).
- In-app browser: the sheet works.
- Legal pages: opening Terms or Privacy from the sheet does not trigger the sheet on those pages (exists).
- Escape and tap-outside do nothing (as built). Add a visible "Back to the start" link so S is never trapped.

**Acceptance checks.**
- 1.3-A1 Real: a brand-new account that ticks 18+ and terms once is never shown the sheet again after Google returns, after a refresh, after sign-out and sign-in, or in a second browser. This is the founder's defect; it becomes a step in `scripts/e2e.mjs`.
- 1.3-A2 Real: after first sign-in, `consents` has exactly one `terms` row (with `terms_version` equal to the current version) and one `age_18` row with `granted = true` for that user, and `join_class` succeeds with no `PH001`.
- 1.3-A3 Bumping `CONSENT_VERSION` makes the sheet appear once for an existing user, for the terms box only; after accepting it never reappears. A unit test fails if `CONSENT_VERSION` and `private.current_terms_version()` differ.
- 1.3-A4 Accept and continue is disabled until both are chosen. A keyboard user can reach, tick and submit it. A screen reader announces "Before you start" as the dialog title.
- 1.3-A5 With Google, the sheet shows once before leaving the site, and not again when the browser returns from Google (check on a phone).
- 1.3-A6 Killing the network between sign-in and the write: the next launch retries, and no sheet shows.
- 1.3-A7 At 360 x 640 the Accept button is not hidden behind the keyboard or the browser bar.

**Data written.** `consents` (append-only): `{user_id, kind:'terms', terms_version, granted:true}` and `{user_id, kind:'age_18', granted:true}`, written by `api.consent.record` right after the first session. Device copy: localStorage `peerhall-legal`, a cache only; the server is the truth. On account delete the rows go and a hash-only copy stays in `consent_evidence` (migration `20261212100001`; flagged for counsel).

**Out of scope.** Date of birth, the optional consents (`personalise`, `class_stats`, asked later in Me), an under-18 route, parent consent.

---

### 1.4 Sign in

**Purpose.** Get S into an account with Google or a 6-digit email code, and never leave them on a dead screen.

**Happy path, Google.**
1. S taps Continue with Google (after 1.3). The button reads "Opening Google" and goes disabled.
2. Google asks which account; S picks one.
3. S lands back on Peerhall. The page shows "Checking your sign-in", then the next step (name, code, or Today).

**Happy path, email.**
1. S taps Use email. An email field appears, with Back.
2. S types an address and taps Email me a code. The screen reads "Check your inbox. We sent a 6-digit code to a@b.com. It works for 10 minutes." The field is focused and the phone keyboard is numeric.
3. S pastes or types six digits. At the sixth digit it submits itself ("Checking"), then moves on.
4. "Send a new code in 54s" counts down; "Wrong email?" returns to the address with it kept.

**States.**
- Loading: Google "Opening Google"; email "Sending the code" / "Checking". Nothing else jumps.
- Empty: an empty email disables send; fewer than 6 digits disables Sign in.
- Error: see 1.4a.
- Offline: both methods show the offline sentence and stay usable after reconnecting, with no refresh.
- Not allowed: suspended (`PH002`): "This account is suspended. To ask about it, write to the grievance officer (the address is on the privacy page)."
- Already signed in: the panel never shows.
- Returning user: same panel. An email that has an account signs in; one that does not creates it (`signInWithOtp` does both, so the copy says "Sign in", not "Create account").
- Second device: the same Google account or email reaches the same account (1.8).
- In-app browser: 1.4a. Back from Google: 1.4a.

**Acceptance checks.**
- 1.4-A1 Real: Google sign-in on Android Chrome, iPhone Safari and desktop Chrome ends on the next screen in under 10 s after picking the account, with no manual refresh.
- 1.4-A2 Email: a code sent to a real inbox arrives in under 60 s (Resend); typing it signs in; pasting "Your code is 123 456" leaves exactly 123456 in the field.
- 1.4-A3 The field has `inputmode="numeric"` and `autocomplete="one-time-code"`; on iPhone Safari the keyboard offers the code from Mail where available.
- 1.4-A4 "Send a new code" is disabled with a countdown for 60 s after each send, then works. Wrong email? keeps the typed address. Back on the email form returns to the two buttons with nothing lost.
- 1.4-A5 Real: the email says 10 minutes and the code really expires at 10 minutes (`mailer_otp_exp` = 600). A code used at 11 minutes shows the wrong-or-expired sentence.
- 1.4-A6 The Google screen shows "Peerhall" and a Peerhall-owned address, not a `supabase.co` address (needs decision 1; until then mark this check Later, not dropped).
- 1.4-A7 Buttons are 44 px or taller; the code field is readable at 200 percent text.
- 1.4-A8 After sign-in the URL has no `#access_token`, no `?code=` and no `error=`.

**Data written.** `auth.users` and `auth.identities` (Supabase), the session in browser storage, and a `profiles` row created on first sign-in (display_name blank). No password, no phone number.

**Out of scope.** Phone OTP, Apple sign-in, passkeys, magic links, a "stay signed in" switch, Google One Tap and FedCM (revisit if the redirect proves flaky), a custom Google popup.

---

### 1.4a Sign-in problems

**Purpose.** Every way sign-in can fail ends in a plain sentence and a working next button, never a frozen page.

**Happy path (recovery).**
1. Something fails (cancelled Google, wrong code, expired code, blocked app).
2. S sees one sentence saying what happened and one thing to do, in the same panel, with the buttons enabled.
3. S retries or switches method and gets in.

**Cases and words.**

| Case | What S sees | Next |
|---|---|---|
| Cancelled on Google (`error=access_denied`) | "Sign-in was cancelled. You can try again." | buttons enabled, URL cleaned |
| Back from Google (page restored from cache) | the panel as it was, buttons enabled, no error | no refresh needed |
| Other Google error | "Google sign-in did not finish. Try again, or use email." | same |
| Window blocked (only if a popup or new-tab fallback is ever added) | "Your browser blocked the Google window. Allow it, or use email." | same |
| In-app browser (Instagram, Facebook, TikTok, Line, Android "wv" webview) | Banner: "Google blocks sign-in inside other apps. Open this page in your browser from the menu, or use email." plus a Copy link button; Use email moves above Continue with Google | email works inside the webview |
| Google's own 403 `disallowed_useragent` anyway | Google's page, which we cannot style; Back returns to the normal panel | the banner should have prevented it |
| Wrong code | "That code is wrong or has expired. Check the latest email, or ask for a new code." Digits kept, cursor in the field | edit or resend |
| Expired code (`otp_expired`) | the same sentence (the server answers both alike; do not claim to know which) | resend |
| Too many tries (`over_email_send_rate_limit`, 429) | "Too many tries. Wait for the timer, then ask for a new code." Timer starts | wait |
| Email not arriving | after the timer ends: "Not there? Check spam, or try another email." | resend, Wrong email? |
| Likely typo (a domain one edit from gmail, yahoo, outlook, hotmail, icloud) | after sending: "Is a@gmial.com right?" with Wrong email? | edit |
| Offline | "Could not reach Peerhall. Check your connection and try again." | retry |
| College Google account blocked by its admin | Google's message; under the buttons: "If your college blocks Google, use email." | email |
| Suspended | the `PH002` sentence | write to the grievance officer |

**States.** Every failure clears the busy state within 1 s. Returning, second device and already signed in see the same panel and sentences.

**Acceptance checks.**
- 1.4a-A1 Back from Google returns to the sign-in panel within 1 s with both buttons enabled; no refresh, no spinner. (Add a `pageshow` handler: if `event.persisted`, clear busy.)
- 1.4a-A2 Cancelling on Google's account picker returns with the cancelled sentence, and refreshing does not show it again.
- 1.4a-A3 Open the live link inside Instagram's in-app browser (Android and iPhone): the banner shows, Use email completes sign-in inside the webview, Copy link puts the page address on the clipboard. Repeat for WhatsApp, Facebook and Gmail's in-app view and record which of them block Google.
- 1.4a-A4 A wrong code leaves the digits editable; a 7th digit cannot be typed; one request is sent per sixth digit, not two.
- 1.4a-A5 An expired code (wait 11 minutes, or use the code from the first of two sends) shows the same sentence as a wrong one, and a fresh code then works.
- 1.4a-A6 Sending twice inside 60 s shows "A code was sent a moment ago. Use the latest email, or wait for the timer" and keeps the typed digits.
- 1.4a-A7 No error sentence contains "Supabase", "token", "JWT", "403", or a stack trace.
- 1.4a-A8 With a forced error inside the panel, an error screen with Try again shows, not a white page, and the crash is reported to `client_errors` without the email address.

**Data written.** `client_errors` only, for unexpected failures (existing reporting). Failed code tries are counted by Supabase's own limits.

**Out of scope.** Account recovery by support, an SMS fallback, "I lost my email", CAPTCHA.

---

### 1.4b Under 18

**Purpose.** Refuse kindly, keep nothing, leave the door open for later.

**Happy path.**
1. In the 1.3 sheet S picks "I am under 18".
2. A note appears in place: "Peerhall is for people aged 18 and over for now. We are working on a safe way to include younger students. Nothing about you has been saved."
3. Accept and continue stays disabled. S can close the page or go back to the start.

**States.** Loading and empty: n/a. Offline: same (nothing is sent). Returning: the choice is not remembered, so S can pick again. Already signed in: unreachable.

**Acceptance checks.**
- 1.4b-A1 Choosing under 18 makes zero network requests and writes nothing to localStorage or sessionStorage.
- 1.4b-A2 The note is read out by a screen reader (`role="status"`), and the sheet still offers a way back to the landing.
- 1.4b-A3 The note says "nothing saved" only if A1 is true; one test pins both.
- 1.4b-A4 No provider (Google or email) opens from this state by any route, Enter key included.

**Data written.** None. (The `consents` table has no "under 18" row by design; only a granted `age_18` counts.)

**Out of scope.** Parent consent, a waitlist or email capture for under-18s, a lock-out cookie (decision 5), date of birth.

---

### 1.5 Your name

**Purpose.** Get a name the class will recognise, in one field, with a suggestion ready.

**Happy path.**
1. Signed in with no name on the profile: S sees "What should your class call you?", with the Google name pre-filled (email users get an empty field).
2. S edits and taps Continue.
3. The next step opens (code or confirm).

**States.**
- Loading: Continue reads "Saving".
- Empty: Continue is disabled; helper text "Your class will see this."
- Error on save: "Could not save your name. Try again." Typed text kept.
- Offline: the plain network sentence.
- Not allowed: 2 to 60 characters after trimming; no `@`; not only digits or symbols. The sentence names the rule ("Use your name, not an email address.").
- Already has a name (returning user, second device): the step is skipped.
- Profile read fails: skip the step rather than block (exists, see `useAuth`); S can set the name later in Me.
- In-app browser: fine.

**Acceptance checks.**
- 1.5-A1 Google user: the field arrives filled with their Google name. Email user: empty, focused, and on a phone the keyboard does not cover Continue.
- 1.5-A2 "  Anu  " saves as "Anu"; "a" and "me@x.com" are refused with a sentence and nothing is saved.
- 1.5-A3 Enter submits; a double tap on Continue sends one write.
- 1.5-A4 After saving, a refresh does not show the step again; on a second device it is never shown.
- 1.5-A5 The helper text says plainly who sees the name (the class and moderators), and the Privacy page says the same.
- 1.5-A6 Nothing on the step asks for a roll number, phone number or "real name only".

**Data written.** `profiles.display_name` (RLS: own row only).

**Out of scope.** Photo, handle, pronouns, roll number, phone, bio, a name-change cool-down (later, in Me).

---

### 1.6 Join class

**Purpose.** Put S in the class their classmate invited them to, after S confirms it is theirs.

**Happy path.**
1. S arrives with a saved code (from 1.2): the confirm step shows the class card and two buttons, "Join this class" and "Not my class".
2. S taps Join. The button reads "Joining".
3. S is in and Today opens (1.7).
4. With no saved code, the code screen asks for one (a code or a whole link); Look up goes to confirm.

**States.**
- Loading: the card looks up with a 20 s limit, then Try again (exists).
- Empty: an empty code box disables Look up.
- Bad code: "That code does not match a class. Check it with someone in your class."
- College mismatch (`42501`): "That class is at a different college from the one on your account." Appears only for later classes (decision 3).
- Consent missing (`PH001`): should never show if 1.3 works. If it does, the app writes the consent rows and retries once instead of showing it.
- Suspended (`PH002`), rate limit (`54000`), session expired (`28000`): their existing sentences. `28000` goes to sign-in and comes back to the same step.
- Offline: network sentence, Try again.
- Already in a class (second device, or joined elsewhere): the gate sees `class_members` and goes to Today.
- Double tap on Join: the second call returns the same class id and succeeds quietly (test that `join_class` is idempotent).
- Returning user with a saved code for a class they already joined: the code is dropped.
- "Not my class": clears the saved code and shows the code box.
- In-app browser: fine.

**Acceptance checks.**
- 1.6-A1 Real: invite link, email sign-in, name, confirm, Join. M is in the class, `class_members` has one row for them, and Today shows that class's name.
- 1.6-A2 Joining from two tabs leaves one `class_members` row and no error shown.
- 1.6-A3 A rotated (old) code shows the bad-code sentence; the new code from `rotate_invite_code` works.
- 1.6-A4 Sign out on the confirm step and sign in as another account: the saved code is still offered (it belongs to the link, not the account) and the first account's name is nowhere on screen.
- 1.6-A5 No screen in this step asks for a roll number, registration number, portal login, attendance or marks. A test greps the strings.
- 1.6-A6 The confirm card shows the same facts as the preview (institution, programme, term, group, count).
- 1.6-A7 From tap on Join to Today is under 3 s on a normal connection.

**Data written.** `class_members` (via `join_class`) and the server's rate-limit counters for misses. Clears sessionStorage `peerhall-invite-code`.

**Out of scope.** Admin approval of members, changing class later, several classes at once (decision 3), leaving a class.

---

### 1.6a No code

**Purpose.** S has no code: let them ask a classmate in one tap, or start the class if none exists.

**Happy path, ask.**
1. On the code screen S taps "I don't have a code". The screen reads "Ask anyone in your class. They can send the link from Today or Me." Ask on WhatsApp opens WhatsApp with a ready message (no phone number needed); Copy message copies it.
2. S pastes the reply into the code box.

**Happy path, start the class.**
1. S taps "Nobody in my class is here yet". Steps: university or board, college, programme, stage, division, a duplicate check, review. The header reads "Start your class, step N of 6" and Back works at every step.
2. S taps Start. The class exists; S is its first member; Today opens with the invite card (1.7).

**States.**
- Loading each list: rows or skeleton, 20 s limit, then Try again.
- Empty search: "No college matches 'xyz'. Check the spelling, or add it." plus "My college is not listed" (exists).
- Not listed (university, college, programme): S types the name; it is usable at once and marked unconfirmed; staff see it in `proposals` (exists, migration `20261214000800`).
- Duplicate class found: show the existing class card with "Ask for its link" and "Start a new one anyway".
- Create error `23505`: "This class already exists. Ask a classmate for the link."
- Offline: lists fail with the network sentence; typed answers are kept.
- Region line: "Your class starts with times in Asia/Kolkata and dates day first" comes from the college data, never from a hard-coded country. A class with no region data shows no such line.
- The word "semester" comes from the curriculum's label pack (`stageWord`), falling back to "Stage".
- Already in a class: unreachable. Second device: if S started a class on another device, the gate puts them in it.
- In-app browser: fine; the WhatsApp link works.

**College search (the picker).**
- Client today: accent-blind, case-blind, any-order word match (`matches`). Server today: `ilike` on name and city.
- Plan: (a) a migration enabling `pg_trgm` and `unaccent`; (b) `colleges.aliases text[]` (lower-cased: "rit kottayam", "gec thrissur", "cet"), `colleges.external_ids jsonb` holding `{"aishe": "..."}` (same shape as `orgs.external_ids`), and a generated `search_text` (name, short, city, aliases, unaccented, lower-cased); (c) a GIN `gin_trgm_ops` index on `search_text`; (d) an RPC `search_colleges(p_university uuid, p_q text, p_limit int default 20)` that ranks exact short code first, then prefix, then `word_similarity(p_q, search_text)` above 0.3, then name; (e) the picker debounces 200 ms.
- Names: seed KTU-affiliated Kerala colleges first (the university and some colleges exist in `20261214000610_ktu_reference_data`). The national list comes from the AISHE "All Colleges" dataset on Aikosh. Before importing, confirm the licence and the college code format; keep the import as a SQL seed file with a source note, not hand edits.
- Aliases come from AISHE short names, staff-reviewed search strings that found nothing (stored without any user id), and accepted "not listed" proposals.

**Acceptance checks.**
- 1.6a-A1 Typing "rajiv gandi inst" or "RIT kottayam" in the college step lists Rajiv Gandhi Institute of Technology, Kottayam first, with no exact spelling needed.
- 1.6a-A2 A one or two letter query lists the first 20 colleges of that university by name, not an error and not an empty list.
- 1.6a-A3 `search_colleges` answers in under 300 ms with 45,000 rows loaded (EXPLAIN shows the GIN index) and never returns more than the limit.
- 1.6a-A4 The ask-on-WhatsApp link opens WhatsApp with the exact `ASK_MESSAGE` sentence on phone and desktop; Copy message copies the same text.
- 1.6a-A5 Back works at every step including the "not listed" forms, and answers already given are kept.
- 1.6a-A6 For a college with no timezone or date data, no hard-coded "India", "IST" or "semester" text appears anywhere.
- 1.6a-A7 A second person starting the same class ("div b", "B", " b ") is told it exists, and no duplicate row is created (`norm_division`).
- 1.6a-A8 After Start, the creator sees an invite link (copy and WhatsApp) within one screen, and the link works in a private window as a stranger (1.2).

**Data written.** `classes`, `class_members` (creator), `class_join_codes` (first code); only for "not listed": `universities`, `colleges`, `programs` (`confirmed = false`) and `proposals`. New: `colleges.aliases`, `colleges.external_ids`, `search_colleges`.

**Out of scope.** Live AISHE sync, checking that S really studies there (never ask for roll numbers or portal logins), browsing all classes, merging duplicate colleges (staff tool).

---

### 1.7 Home, first run

**Purpose.** Land M on Today with exactly one thing to do.

**Happy path.**
1. M arrives on Today. If the class has no files, a card reads "Nobody has added notes yet. You can be first." with Add a PDF and "Or paste a notice".
2. M taps Add a PDF, picks a file; it is read, placed on a subject and module, and appears in the class library.
3. The card disappears for good as soon as anything exists. If M just started the class, an "Invite your classmates" card shows for 7 days with Copy link and WhatsApp.

**States.**
- Loading: Today draws its frame first; the card area shows a skeleton, never the empty-class card (so a class with files never flashes "Nobody has added notes").
- Empty class: the card above.
- Class already has files (joined a live class): no empty card. One quiet action instead, such as "Add what your class is missing"; not three equal tiles.
- Error loading: "Could not load your class. Try again." Never the empty card, which would be untrue.
- Offline: the card shows; Add a PDF explains "You are offline. Add it when you are back." and nothing is lost.
- PDF too big, wrong type, or scanned with no text: a plain sentence with the limit and what to do (quotas in `20261214000101_pdf_size_and_quota`).
- Not allowed: suspended or over quota: the quota sentence.
- Returning user, second device: the empty card shows only while the class has no files. The invite card follows the creator only if stored on the server (check 1.7-A5).
- In-app browser: the file picker works in most; if not, "Open in your browser to add files."

**Acceptance checks.**
- 1.7-A1 Real: a new member of an empty class sees exactly one primary button on the card, and the file picker is two taps from Today.
- 1.7-A2 After adding one PDF the card is gone on reload and on a second device, and the file shows in the subject it was placed on.
- 1.7-A3 A class with files never shows "Nobody has added notes yet", even for a frame (screen recording at 4x CPU slowdown).
- 1.7-A4 Real build shows no sample notices, chats or files for a new class (release checklist item 2).
- 1.7-A5 The creator signs in on a new device within 7 days and still sees the invite card; today it is device-only, so either move it to the server or mark Later with the reason.
- 1.7-A6 The page passes 390 px and 1440 px checks and the first-load budget in `npm run ready`.
- 1.7-A7 "Or paste a notice" opens notice entry in one tap (today it goes to `/classroom`; Flow team to judge if that is acceptable).

**Data written.** For a PDF: `files` (and its page text index) and R2 storage `peerhall-files`. For a notice: `class_items` / notices tables. For the invite card, today only localStorage `peerhall-new-class`.

**Out of scope.** Product tour, checklist, AI answers (L5), scanned-page reading, chat-export import, push notifications.

---

### 1.8 Second device

**Purpose.** The same person on a new phone or laptop gets in with no repeated questions and the same class and data.

**Happy path.**
1. S opens Peerhall on a new device and signs in with the same Google account or the same email.
2. Peerhall reads the server: consent is current, name is set, class is joined.
3. Today opens on S's class with S's files and settings.

**States.**
- Loading: "Checking your sign-in", then Today, with no flash of the name step, the join step or the age sheet.
- Empty: nothing local; server data shows. Device-only items are labelled "Saved on this device only".
- Error reading the profile, membership or consent: "Sign-in could not be checked" with Try again (exists). It never falls through to the join screen or the age sheet on an error.
- Offline: cannot sign in; the offline sentence.
- Not allowed: suspended sentence.
- Same email, different method (Google on one, email code on the other): one account if emails match. Test it; if Supabase makes two users, see decision 2.
- Two devices at once: signing out on one ends that device only; the other keeps working until its token ends, then shows "Your session ended" (exists).
- Account deleted on device A: device B finds out on its next check and shows the goodbye page (exists).
- In-app browser: sign-in by email works.
- Device-only data (IndexedDB, localStorage, on-device `personalise` scoring) is listed in `docs/READINESS.md` G2 and labelled where shown.

**Acceptance checks.**
- 1.8-A1 Real: account made on phone A (age, terms, name, class). On laptop B, sign in with the same method: no age sheet, no name step, no join step; Today shows the same class within 5 s.
- 1.8-A2 Same, with the other method (create with Google, sign in on B with the email code at the same address): same user id in `auth.users`, same class.
- 1.8-A3 Clear site data on B and sign in again: still no repeated question.
- 1.8-A4 A file added on A shows on B; a notice added on B shows on A on next open or within 30 s (G2).
- 1.8-A5 If reading `consents` fails on B right after sign-in, the app shows Try again, not the age sheet.
- 1.8-A6 Sign out on A; B stays signed in. Delete the account on B; on A the next open shows the goodbye page.
- 1.8-A7 `scripts/e2e.mjs` has a two-browser-context test: context 1 completes first run; context 2 signs in and lands on Today with no first-run screen.

**Data written.** None new; this step reads `consents`, `profiles`, `class_members`, `classes`, `files`.

**Out of scope.** Moving device-only data between devices, QR sign-in, "sign out everywhere", a device list in Me.

---

## 4. Build order for the Debug team, and what the tests must pin

1. Consent to the server (1.3, 1.8): call `api.consent.current()` after every session; if current, fill the local cache; if not, show the sheet once, then `record`. Pin: the version-match test; the two-context e2e.
2. Sign-in robustness (1.4, 1.4a): clear busy on `pageshow`; an `isInAppBrowser(ua)` function with a table test; branch on `otp_expired` and 429 by code; production `mailer_otp_exp = 600`, with the "10 minutes" copy read from one constant.
3. Google address (1.4-A6): decision 1.
4. College search (1.6a): migration, `search_colleges`, DB tests in `supabase/tests` (typo, alias, prefix, empty, limit), and the AISHE import with its source note.
5. Home (1.7): skeleton before the empty card; invite card to the server or marked Later.
6. Real-smoke on production after promotion: the whole flow once with a throwaway email.

Every database change is logged in `supabase/PRODUCTION-LOG.md` and goes to the real project only after its tests pass (RELEASE-FLOW rules). Nothing in this feature collects roll numbers, attendance, marks or portal passwords; tests grep the strings.

## 5. How a tester walks it

Phone (390 px, Android Chrome and iPhone Safari) and laptop (1440 px), on the real build, with a fresh browser profile each time. Record: a screenshot at each step, the network tab for 1.4b, the `consents` rows for 1.3, and a clock for every "within N s" check. Defects go in the FLOW-LOG row for that step.

## 6. Decisions needed from the founder

1. **Google address.** The Google screen shows the Supabase project address. Recommend a Supabase custom auth domain on a domain you own (for example under thylacine.site). It needs the paid add-on and one DNS record from you. The alternative is to live with it for the alpha; I would not, because students judge trust in two seconds.
2. **Same email, two methods.** If someone makes an account with Google and later uses the email code at the same address, is that one account? Recommend yes; it needs the Supabase "link identities by email" setting checked and tested.
3. **One class per account.** The flow assumes one class. Recommend keeping that for the alpha and handling second classes later; say if a student needs two on day one.
4. **Signed-out search on the landing.** Today it asks S to sign in. Recommend a read-only KTU syllabus tree on the landing (public reference data, no student content), as proof the product is real; it needs an `anon` read policy on the reference tables. If you say no, remove the box from the landing instead of showing it with a "sign in" note.
5. **Under-18 lock.** Recommend no lock-out cookie (we store nothing, and a self-declared answer cannot be policed). If counsel wants one, it is a single flag and changes check 1.4b-A1.

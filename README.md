# Peerhall

Formerly the working name Scholia. Named Peerhall on 2026-12-10. The domains and npm name were free on that date; no trademark search yet.

Live prototype: https://thylacinehq.github.io/peerhall/

An AI-native academic communication OS: workspaces, channels and threads for students, mentors and educators, with a built-in AI academic coach, persistent searchable Q&A, and strict professional-conduct moderation. Students talk, AI listens, knowledge accumulates.

**The plan of record is [docs/deep-research-report.md](docs/deep-research-report.md).** The project follows it. This README only records where we are and what we adapt.

## Following the report

- **Scope:** start with one defined community (a few courses or clubs at one or two colleges) and solve one problem: faster, persistent answers to student questions.
- **MVP:** group chat plus Q&A for that community. The AI searches existing knowledge and suggests answers with citations, routes unanswered questions to peers or mentors, and enforces simple conduct rules. Resolved answers become tagged, searchable entries.
- **Launch order:** student-first in a niche, then institutions once there are success stories.
- **Next steps (from the report):** brand, survey and 10 interviews, chat sprint, AI Q&A, moderation, recruit a pilot, measure and iterate.

## Plan at a glance (all from the report)

**Goals.** One persistent, trusted place where students get answers and find people and past knowledge, in an academic-only network. Answer at least 80 percent of questions within 24 hours. Retention above 40 percent at week 1 and above 20 percent at month 1. Viral coefficient above 0.5. Grow from 100 to 500 to 2,000 students in the first six months.

**Objects.** Users (student, TA, faculty, admin), workspaces (college, department, interest), channels (public or private), threads, direct messages, questions, answers (AI or human, always attributed), topics, courses, resources, knowledge entries, a reputation score, moderation flags and appeals, and audit logs.

**Surfaces.** Workspaces, channels, threads, DMs and notifications; question posting with a duplicate check; AI answer suggestions with citations; routing unanswered questions to experts; a knowledge base and search; the AI coach; a moderation queue with appeals; admin analytics.

**Measures.** Registrations, DAU and MAU, messages and threads, questions asked and answered, answer rate and response time, Q&A turned into knowledge entries, week 1 and month 1 retention, invites per user, moderation volume and false positives, paid seats, NPS.

**Roadmap.** Closed alpha in 1 to 2 courses, beta pilot, public beta with mobile apps, then institutions. See the Gantt in the report.

## Status

Planning on `main`. The code base is the Pulse messaging platform (Node, Express, React, Postgres with pgvector, Redis), imported on branch `base/pulse` as the chat layer. Pulse's own docs are in `docs/pulse/`. Its database dump holds real user data and is kept out of git in `.local/`.

Product pain is unproven: see the evidence review before building on top of it.

An earlier class-stream prototype (forward a notice, get a card, reminder) is parked on the local branch `archive/class-stream-prototype`. It holds a Solid PWA, a Cloudflare worker with 46 tests and a labelled corpus of 41 KTU notices. It is not pushed.

## Adaptations for our context

Nothing in the report is cut. These only fix local facts, and any of them can be struck:

- **India, not the US.** The report cites FERPA and COPPA. For KTU colleges the relevant rules are the DPDP Act and the IT Intermediary Rules, so the pilot is 18+ only with terms, a grievance contact and a retention policy.
- **LMS and SSO integrations come after the pilot.** The report lists them as integrations; KTU classes use etlab, so they are sequenced later.
- **Survey and interviews both**, as the report says: the 20-question form for reach, the 10 interviews for depth.

## Risks carried over from earlier work

- Nobody with authority required the app, so students stayed on WhatsApp. A sponsor teacher is the mitigation.
- A free WhatsApp group plus a chatbot already covers a lot. The bet is that a persistent, sourced record of answers is something they cannot copy.
- A question board needs answerers. The answer path has to include the AI and a teacher, not only peers.

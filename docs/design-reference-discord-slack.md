# Discord and Slack design reference for Peerhall

Sources: official docs only, fetched 2026-10-28. Discord base: https://docs.discord.com/developers/ (old discord.com/developers/docs 301s there). Slack base: https://docs.slack.dev/. Anything not confirmed is marked UNKNOWN.

## 1. Entity model

**Discord** (https://docs.discord.com/developers/resources/channel)
- Guild contains channels. Types: text 0, voice 2, category 4, announcement 5, stage 13, directory 14, forum 15, media 16; DM 1, group DM 3; threads: announcement 10, public 11, private 12.
- Thread: `parent_id` points to the text/forum channel; `thread_metadata` holds `archived`, `auto_archive_duration` (60/1440/4320/10080 min), `locked` (only MANAGE_THREADS can unarchive), `invitable` (private). Users must join to post; posting auto-joins and auto-unarchives. Guilds cap active threads and per-thread members.
- Forum/media channels contain only threads. Up to 20 `available_tags` (name, emoji, `moderated` flag limiting who may apply), up to 5 `applied_tags` per post, `default_sort_order` (latest activity or creation date), `default_forum_layout` (list/gallery), 4096-char `topic` used as guidelines, flags `REQUIRE_TAG` and `PINNED` (post pinned in channel).
- Members and roles: see section 2. Separate Member and User objects. UNKNOWN from fetched pages: full role object fields.

**Slack** (https://docs.slack.dev/apis/web-api/using-the-conversations-api)
- Workspace (team), optionally grouped in an Enterprise org. Everything channel-like is a "conversation": public, private, IM, MPIM, plus Slack Connect shared channels. IDs prefix C/G/D, and shared channels can change prefix, so do not key on it.
- Threads are not a separate entity: a message with `thread_ts` equal to its own `ts` is a parent, otherwise a reply; `conversations.replies` returns parent then replies (https://docs.slack.dev/messaging/retrieving-messages). Thread archive/membership: UNKNOWN (no thread-level archive found).
- Slack has no forum or Q&A channel type in the pages fetched: UNKNOWN.

## 2. Permissions

**Discord** (https://docs.discord.com/developers/topics/permissions)
- Permissions are one big-integer bitfield sent as a string. Compute: OR of @everyone plus all role permissions; owner/Administrator get everything. Then channel overwrites apply in order: @everyone deny/allow, role deny/allow, member deny/allow. Overwrite = `{id, type (0 role, 1 member), allow, deny}`.
- Notable flags: View Channel, Send Messages, Manage Messages, Manage Roles, Kick, Ban, Moderate Members (timeout), Manage Threads, Pin Messages, Administrator. Denying View Channel makes other channel perms moot. Timed-out members keep only View Channel and Read Message History.

**Slack**
- Apps get OAuth scopes split per conversation type: `channels:read`, `groups:read`, `im:read`, `mpim:read`, and `*:history` equivalents; apps only see conversations they are allowed into (https://docs.slack.dev/apis/web-api/using-the-conversations-api, https://docs.slack.dev/reference/events/message).
- Human access is by channel membership. Events are delivered only for what the installing user can see (https://docs.slack.dev/apis/events-api/).
- Enterprise IDP groups can set default channels (https://docs.slack.dev/admins/). Guest roles and user groups: UNKNOWN (not on pages fetched).

## 3. Realtime and events

**Discord** (https://docs.discord.com/developers/events/gateway-events, .../gateway)
- Events: `MESSAGE_CREATE/UPDATE/DELETE/DELETE_BULK`; `THREAD_CREATE/UPDATE/DELETE/LIST_SYNC/MEMBER_UPDATE`; `GUILD_MEMBER_ADD/UPDATE/REMOVE` (needs privileged GUILD_MEMBERS intent); `MESSAGE_REACTION_ADD/REMOVE/REMOVE_ALL/REMOVE_EMOJI`.
- Intents are opt-in flags on Identify. Privileged: GUILD_PRESENCES, GUILD_MEMBERS, MESSAGE_CONTENT (portal toggle, review for verified apps). Without MESSAGE_CONTENT, content is empty except DMs, mentions, own messages.
- Sync: heartbeat with sequence number, Resume with `session_id` and `seq` replays missed events; Invalid Session means re-identify. Sharding at 2,500 guilds per shard.

**Slack**
- Events API: HTTP POST per event, ack 2xx within 3 s, retries at ~0, 1 and 5 minutes; subscriptions disabled if over 95% fail across 60 min (https://docs.slack.dev/apis/events-api/). Names: `message` (variants `message.channels/groups/im/mpim`; subtypes `message_changed`, `message_deleted`, `thread_broadcast`), `reaction_added/removed`, `member_joined_channel`, `team_join`, `file_created/deleted`. A dedicated thread-created event: UNKNOWN.
- Socket Mode: WebSocket opened via `apps.connections.open` with `xapp-` token, ack by envelope ID, up to 10 connections, rotates every few hours, not allowed for Marketplace apps (https://docs.slack.dev/apis/events-api/using-socket-mode).
- RTM: classic apps only, no new creation, granular-permission apps cannot use it; use Events API or Socket Mode (https://docs.slack.dev/legacy/legacy-rtm-api).

## 4. Moderation and safety

**Discord AutoMod** (https://docs.discord.com/developers/resources/auto-moderation)
- Triggers (max per guild): KEYWORD 6, SPAM 1, KEYWORD_PRESET 1, MENTION_SPAM 1, MEMBER_PROFILE 1. Event types: MESSAGE_SEND (send or edit), MEMBER_UPDATE.
- Actions: BLOCK_MESSAGE (custom reason up to 150 chars), SEND_ALERT_MESSAGE to a channel, TIMEOUT (keyword and mention-spam only, max 4 weeks), BLOCK_MEMBER_INTERACTION. Exemptions: 20 roles, 50 channels per rule. Needs MANAGE_GUILD (+ MODERATE_MEMBERS for timeout). Events `AUTO_MODERATION_ACTION_EXECUTION` go only to bots with MANAGE_GUILD.
- User reports and appeals: UNKNOWN in the developer docs fetched.

**Slack** (https://docs.slack.dev/admins/)
- Enterprise-only APIs: Audit Logs, Admin Oversight (channel info, membership, specific messages), Legal Holds, SCIM, invite-request approval, app approval controls. Message deletion, retention, DLP, content moderation: UNKNOWN (retention page returned 404; page does not cover them).

## 5. Search, read state, notifications, saved items

- Discord forum post lifecycle: post = thread; auto-archives after inactivity, new message revives it, lock stops revival; PINNED flag keeps posts on top. Search, read state, notifications API: UNKNOWN.
- Slack `search.messages` is legacy (user token, `search:read`, Tier 2); the Real-time Search API (`assistant.search.context`) is the recommended replacement (https://docs.slack.dev/reference/methods/search.messages).
- Slack canvases: `canvases.create/edit` (markdown only, 1 MiB, tables 300 cells, no Block Kit); canvas can attach to a channel, and viewers without channel access see a locked label (https://docs.slack.dev/surfaces/canvases). Lists API, read state, saved items: UNKNOWN.

## 6. Rate limits and scale

- Discord: 50 req/s global per bot; per-route buckets keyed to channel/guild/webhook, read `X-RateLimit-*` headers, honor `Retry-After`; 10,000 invalid (401/403/429) requests per 10 min per IP means a ban (https://docs.discord.com/developers/topics/rate-limits). Gateway: 120 sent events/60 s per connection, 1,000 identifies/24 h.
- Slack: tiers 1-4 (~1, 20, 50, 100 req/min per method per workspace per app); ~1 message/s per channel; Events API 30,000 deliveries/h per workspace per app (https://docs.slack.dev/apis/web-api/rate-limits). Newer limits on `conversations.history/replies` for non-Marketplace apps: UNKNOWN (not on the page).
- Small-team implication: build on own database and own websocket; use these only as ceilings to design around (batch, back off, cursor pagination).

## 7. Copy, change, avoid

- Copy: Discord additive allow/deny overwrite order; reason: explainable and testable.
- Copy: Discord forum tags with a `moderated` flag and REQUIRE_TAG; reason: ready model for class Q&A and TA-only "answered" tags.
- Copy: Discord timeout semantics (read-only while timed out); reason: proportionate and reversible.
- Copy: Slack threads as first-class replies under a parent; reason: simple.
- Copy: Slack channel-scoped history scopes; reason: least privilege for the AI assistant.
- Change: Discord auto-archive; reason: Q&A must persist and stay searchable, archive only as a visual state.
- Change: AutoMod alert-only default; reason: academic-conduct cases need human review plus an appeal record, which neither product models.
- Avoid: Discord privileged-intent gating for member/content data; reason: own the data, no per-feature approval gate.
- Avoid: Slack lack of a native Q&A type and answer acceptance; reason: answers would rot in scrollback.
- Avoid: Slack Enterprise-only audit and legal tooling; reason: audit trail must be core, not a premium tier.
- Avoid: Slack ephemeral-feeling history for campus records; reason: need retention rules per course.

## Mapping table

| Peerhall | Discord | Slack | Recommended Peerhall design |
|---|---|---|---|
| Workspace | Guild | Workspace/team (Enterprise org above) | One tenant per college, with courses/clubs as child spaces. |
| Class channel | Text/forum channel in category | Public or private channel | Typed channel (class, club, announcements, Q&A) with role-based default visibility. |
| Thread | Thread (parent, archive, lock) | Message with `thread_ts` | First-class thread under a message; closing never hides it from search. |
| Question | Forum post (title + tags) | Parent message of a thread | Dedicated entity with tags, course, status open/answered/resolved. |
| Answer | Reply in forum thread | Thread reply | Reply flagged "accepted" by asker or TA, optional "faculty-verified" badge. |
| Knowledge entry | Pinned forum post (PINNED) | Canvas | Versioned page promoted from an accepted answer, with source link and editor history. |
| Moderation flag | AutoMod alert / report (UNKNOWN) | Admin tools (UNKNOWN, Enterprise) | Flag object (reporter, rule, evidence snapshot, status) feeding a review queue. |
| Appeal | None found | None found | Appeal object tied to a flag/action; reviewed by a different person; outcome logged. |
| Role | Role bitfield + overwrites | Scopes, membership, IDP groups | Fixed roles student/TA/faculty/admin plus per-channel overrides; capabilities as named flags. |

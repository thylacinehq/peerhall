// Moderator console: one queue, actions, append-only audit, view logging, admin-only.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U, F } from './setup.js';

const key = (a, b) => [a, b].sort().join(':');

async function setup() {
  const db = await makeDb();
  const q = (uid, sql, params = [], opts) => as(db, uid, (d) => d.query(sql, params), opts);
  const adm = (sql, params = []) => q(U.eli, sql, params, { admin: true });
  const one = async (sql, params = []) => (await db.query(sql, params)).rows;
  const conv = (await one(`select id from public.conversations where dm_key = $1`, [key(U.ana, U.ben)]))[0].id;
  await db.query('delete from public.conversation_messages where conversation_id = $1', [conv]);
  const say = async (uid, body) =>
    (await q(uid, `insert into public.conversation_messages (conversation_id, author_id, body) values ($1, $2, $3) returning id, state`, [conv, uid, body])).rows[0];
  /** A reported message, with a little talk before it. */
  const reported = async (body = 'you are useless, go away') => {
    await say(U.ben, 'did you finish module 3?'); await say(U.ana, 'half of it');
    const m = await say(U.ana, body);
    await q(U.ben, `select public.report_message($1, 'harassment', 'rude')`, [m.id]);
    const c = (await one(`select id from public.moderation_queue where message_id = $1`, [m.id]))[0].id;
    return { m, c };
  };
  const state = async (id) => (await one('select state, hidden from public.conversation_messages where id = $1', [id]))[0];
  const audit = (kind, ref) => one(`select * from public.mod_audit where case_kind = $1 and case_ref = $2 order by created_at`, [kind, ref]);
  return { db, q, adm, one, say, reported, state, audit, conv };
}

describe('admin only', () => {
  let t, c;
  beforeAll(async () => { t = await setup(); c = (await t.reported()).c; });
  it('a student cannot read the queue, the audit, or call any action', async () => {
    await expect(t.q(U.ben, 'select * from public.mod_queue()')).rejects.toThrow(/admin only/);
    await expect(t.q(U.ben, `select public.mod_open_case('chat', $1)`, [c])).rejects.toThrow(/admin only/);
    await expect(t.q(U.ben, `select public.mod_act('chat', $1, 'allow')`, [c])).rejects.toThrow(/admin only/);
    expect((await t.q(U.ben, 'select * from public.mod_audit')).rows).toHaveLength(0);
    await expect(t.q(U.ben, `insert into public.mod_audit (action, case_kind, case_ref) values ('view', 'chat', $1)`, [c])).rejects.toThrow();
    expect((await t.one(`select count(*)::int n from public.mod_audit`))[0].n).toBe(0);
  });
  it('anon cannot call them either', async () => {
    await expect(t.q(null, 'select * from public.mod_queue()')).rejects.toThrow();
    await expect(t.q(null, 'select * from public.mod_audit')).rejects.toThrow();
  });
  it('a signed-in user whose token lacks the admin role is refused', async () => {
    await expect(t.q(U.ana, 'select * from public.mod_queue()')).rejects.toThrow(/admin only/);
  });
  it('the queue carries no message text', async () => {
    const rows = (await t.adm('select * from public.mod_queue()')).rows;
    expect(JSON.stringify(rows)).not.toMatch(/useless/);
    expect(rows.find((r) => r.kind === 'chat')).toMatchObject({ report_count: 1, reasons: ['harassment'] });
  });
});

describe('opening a case', () => {
  it('shows the message, the few before it, the reporter reasons, and logs the view', async () => {
    const t = await setup(); const { c } = await t.reported();
    const out = (await t.adm(`select public.mod_open_case('chat', $1) as c`, [c])).rows[0].c;
    expect(out.body).toBe('you are useless, go away');
    expect(out.context.map((x) => x.body)).toEqual(['did you finish module 3?', 'half of it']);
    expect(out.context.map((x) => x.who)).toEqual(['other', 'author']);
    expect(out.reports).toEqual([{ reason: 'harassment', details: 'rude' }]);
    expect(JSON.stringify(out)).not.toContain(U.ben); // the reporter is not named
    expect(out.account.strikes_30d).toBe(0);
    const rows = await t.audit('chat', c);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: 'view', actor_id: U.eli, target_user: U.ana });
    await t.adm(`select public.mod_open_case('chat', $1)`, [c]);
    expect(await t.audit('chat', c)).toHaveLength(2); // every open counts
  });
  it('context is at most four messages and never later ones', async () => {
    const t = await setup();
    for (let i = 0; i < 6; i++) await t.say(i % 2 ? U.ana : U.ben, `earlier ${i}`);
    const m = await t.say(U.ana, 'the reported one');
    await t.say(U.ben, 'a later message');
    await t.q(U.ben, `select public.report_message($1, 'spam')`, [m.id]);
    const c = (await t.one(`select id from public.moderation_queue`))[0].id;
    const out = (await t.adm(`select public.mod_open_case('chat', $1) as c`, [c])).rows[0].c;
    expect(out.context.map((x) => x.body)).toEqual(['earlier 2', 'earlier 3', 'earlier 4', 'earlier 5']);
  });
  it('a closed or unknown case cannot be opened', async () => {
    const t = await setup(); const { c } = await t.reported();
    await t.adm(`select public.mod_act('chat', $1, 'dismiss')`, [c]);
    await expect(t.adm(`select public.mod_open_case('chat', $1)`, [c])).rejects.toThrow(/no open case/);
    await expect(t.adm(`select public.mod_open_case('nope', $1)`, [c])).rejects.toThrow(/unknown case kind/);
  });
});

describe('chat actions', () => {
  it('allow delivers a held message and restores a hidden one', async () => {
    const t = await setup(); const { m, c } = await t.reported();
    await t.db.query(`update public.conversation_messages set state = 'held', hidden = true where id = $1`, [m.id]);
    await t.adm(`select public.mod_act('chat', $1, 'allow', 'fine')`, [c]);
    expect(await t.state(m.id)).toEqual({ state: 'delivered', hidden: false });
    expect((await t.one('select status from public.moderation_queue where id = $1', [c]))[0].status).toBe('restored');
    expect((await t.audit('chat', c)).at(-1)).toMatchObject({ action: 'allow', actor_id: U.eli, note: 'fine' });
  });
  it('remove takes it down without a strike; remove + strike adds one', async () => {
    const t = await setup(); const a = await t.reported('rude one'); const b = await t.reported('ruder one');
    await t.adm(`select public.mod_act('chat', $1, 'remove')`, [a.c]);
    expect(await t.state(a.m.id)).toEqual({ state: 'blocked', hidden: true });
    expect((await t.one('select count(*)::int n from public.chat_strikes'))[0].n).toBe(0);
    await t.adm(`select public.mod_act('chat', $1, 'remove_strike')`, [b.c]);
    expect((await t.one('select count(*)::int n from public.chat_strikes where user_id = $1', [U.ana]))[0].n).toBe(1);
    expect((await t.one('select status from public.moderation_queue where id = $1', [b.c]))[0].status).toBe('removed');
  });
  it('mute 24h takes it down and pauses the author', async () => {
    const t = await setup(); const { m, c } = await t.reported();
    await t.adm(`select public.mod_act('chat', $1, 'mute_24h')`, [c]);
    expect((await t.state(m.id)).hidden).toBe(true);
    const mute = (await t.one(`select until > now() + interval '23 hours' as ok from public.chat_mutes where user_id = $1`, [U.ana]))[0];
    expect(mute.ok).toBe(true);
    await expect(t.say(U.ana, 'hello again')).rejects.toThrow(/paused/);
  });
  it('suspend needs a note, suspends, strikes, and the note is audited', async () => {
    const t = await setup(); const { m, c } = await t.reported();
    await expect(t.adm(`select public.mod_act('chat', $1, 'suspend')`, [c])).rejects.toThrow(/note is required/);
    await expect(t.adm(`select public.mod_act('chat', $1, 'suspend', '   ')`, [c])).rejects.toThrow(/note is required/);
    expect((await t.state(m.id)).hidden).toBe(false); // nothing happened
    await t.adm(`select public.mod_act('chat', $1, 'suspend', 'repeated harassment')`, [c]);
    expect((await t.one('select status from public.profiles where id = $1', [U.ana]))[0].status).toBe('suspended');
    expect((await t.state(m.id)).hidden).toBe(true);
    expect((await t.audit('chat', c)).at(-1)).toMatchObject({ action: 'suspend', note: 'repeated harassment', target_user: U.ana });
  });
  it('dismiss brings a hidden (reported) message back and closes the case', async () => {
    const t = await setup(); const { m, c } = await t.reported();
    await t.db.query(`update public.conversation_messages set hidden = true where id = $1`, [m.id]);
    await t.adm(`select public.mod_act('chat', $1, 'dismiss')`, [c]);
    expect(await t.state(m.id)).toEqual({ state: 'delivered', hidden: false });
    expect((await t.adm('select * from public.mod_queue()')).rows).toHaveLength(1 /* the seeded takedown */);
  });
  it('an acted case cannot be acted on twice; bad input is refused', async () => {
    const t = await setup(); const { c } = await t.reported();
    await expect(t.adm(`select public.mod_act('chat', $1, 'banish')`, [c])).rejects.toThrow(/unknown action/);
    await t.adm(`select public.mod_act('chat', $1, 'remove')`, [c]);
    await expect(t.adm(`select public.mod_act('chat', $1, 'remove_strike')`, [c])).rejects.toThrow(/no open case/);
    expect((await t.audit('chat', c)).filter((r) => r.action !== 'view')).toHaveLength(1);
  });
  it('a strikes case (no message) can be muted or suspended but not "removed"', async () => {
    const t = await setup();
    for (const w of ['you are a bitch', 'you are a bitch', 'you are a bitch']) await t.say(U.ana, w);
    const c = (await t.one(`select id from public.moderation_queue where source = 'strikes'`))[0].id;
    await expect(t.adm(`select public.mod_act('chat', $1, 'remove')`, [c])).rejects.toThrow(/about an account/);
    await t.adm(`select public.mod_act('chat', $1, 'suspend', 'three strikes then more')`, [c]);
    expect((await t.one('select status from public.profiles where id = $1', [U.ana]))[0].status).toBe('suspended');
  });
});

describe('takedowns', () => {
  const TD = 'b0000000-0000-4000-8000-000000000001';
  it('appear with their legal due date, sorted ahead of everything else', async () => {
    const t = await setup(); await t.reported();
    const rows = (await t.adm('select * from public.mod_queue()')).rows;
    expect(rows.map((r) => r.kind)).toEqual(['takedown', 'chat']);
    const due = new Date(rows[0].due_at).getTime();
    const made = (await t.one('select created_at, resolve_due_at from public.takedown_requests where id = $1', [TD]))[0];
    expect(due).toBe(new Date(made.resolve_due_at).getTime());
    expect(due - new Date(made.created_at).getTime()).toBe(7 * 86400_000);
    expect(rows[0].label).toBe('LIT B dynamic programming notes');
  });
  it('opening shows the file and requester and logs; remove takes the file down, allow keeps it', async () => {
    const t = await setup();
    const out = (await t.adm(`select public.mod_open_case('takedown', $1) as c`, [TD])).rows[0].c;
    expect(out).toMatchObject({ requester: 'Dev Example', file_title: 'LIT B dynamic programming notes' });
    expect(out.account.id).toBe(U.cai);
    await t.adm(`select public.mod_act('takedown', $1, 'remove', 'valid claim')`, [TD]);
    expect((await t.one('select taken_down_at is not null as down from public.files where id = $1', [F(2)]))[0].down).toBe(true);
    const td = (await t.one('select status, resolution_note from public.takedown_requests where id = $1', [TD]))[0];
    expect(td).toEqual({ status: 'removed', resolution_note: 'valid claim' });
    const t2 = await setup();
    await t2.adm(`select public.mod_act('takedown', $1, 'allow', 'not theirs')`, [TD]);
    expect((await t2.one('select taken_down_at is null as up from public.files where id = $1', [F(2)]))[0].up).toBe(true);
    expect((await t2.one('select status from public.takedown_requests where id = $1', [TD]))[0].status).toBe('rejected');
    expect((await t2.audit('takedown', TD)).map((r) => r.action)).toEqual(['allow']);
  });
});

describe('flagged class items and files', () => {
  it('an item flagged by classmates is queued; acting closes it; a new flag reopens it', async () => {
    const t = await setup();
    const C1 = 'c0000000-0000-4000-8000-000000000001';
    const it = (await t.q(U.ana, `select * from public.post_or_merge($1, 'other', 'Free tuition at 98', 'spam text')`, [C1])).rows[0];
    expect((await t.adm('select * from public.mod_queue()')).rows.filter((r) => r.kind === 'item')).toHaveLength(0);
    await t.q(U.ben, `select public.flag_item($1, 'spam')`, [it.id]);
    const row = (await t.adm('select * from public.mod_queue()')).rows.find((r) => r.kind === 'item');
    expect(row).toMatchObject({ ref: it.id, label: 'Free tuition at 98', report_count: 1 });
    await t.adm(`select public.mod_act('item', $1, 'dismiss')`, [it.id]);
    expect((await t.adm('select * from public.mod_queue()')).rows.some((r) => r.kind === 'item')).toBe(false);
    // Someone else flags it later: back in the queue.
    await t.db.query(`insert into public.item_flags (item_id, user_id, reason) values ($1, $2, 'again')`, [it.id, U.cai]);
    expect((await t.adm('select * from public.mod_queue()')).rows.some((r) => r.kind === 'item')).toBe(true);
    await t.adm(`select public.mod_act('item', $1, 'remove_strike')`, [it.id]);
    expect((await t.one('select retracted_at is not null as gone from public.class_items where id = $1', [it.id]))[0].gone).toBe(true);
    expect((await t.one('select count(*)::int n from public.chat_strikes where user_id = $1', [U.ana]))[0].n).toBe(1);
  });
  it('a file flagged by a peer who can see it is queued; remove takes it down', async () => {
    const t = await setup();
    await expect(t.q(U.ana, `select public.flag_file($1, 'x')`, [F(1)])).rejects.toThrow(/own file/);
    await expect(t.q(U.dev, `select public.flag_file($1, 'x')`, [F(1)])).rejects.toThrow(/no such file/); // cannot see it
    await t.q(U.ben, `select public.flag_file($1, 'copyrighted textbook scan')`, [F(1)]);
    await t.q(U.ben, `select public.flag_file($1, 'again')`, [F(1)]); // same person: no change
    expect((await t.q(U.cai, 'select * from public.file_flags')).rows).toHaveLength(0);
    const row = (await t.adm('select * from public.mod_queue()')).rows.find((r) => r.kind === 'file');
    expect(row).toMatchObject({ ref: F(1), report_count: 1, label: 'LIT A greedy notes' });
    await t.adm(`select public.mod_act('file', $1, 'remove', 'scan of a textbook')`, [F(1)]);
    expect((await t.one('select taken_down_at is not null as down from public.files where id = $1', [F(1)]))[0].down).toBe(true);
    expect((await t.adm('select * from public.mod_queue()')).rows.some((r) => r.kind === 'file')).toBe(false);
  });
});

describe('the audit is append-only', () => {
  it('not even the table owner can change or delete a row, and service role can only append', async () => {
    const t = await setup(); const { c } = await t.reported();
    await t.adm(`select public.mod_act('chat', $1, 'allow')`, [c]);
    await expect(t.db.query(`update public.mod_audit set note = 'x'`)).rejects.toThrow(/append-only/);
    await expect(t.db.query(`delete from public.mod_audit`)).rejects.toThrow(/append-only/);
    await expect(t.db.query(`truncate public.mod_audit`)).rejects.toThrow(/append-only/);
    await expect(t.q(U.eli, `delete from public.mod_audit`, [], { admin: true })).rejects.toThrow();
    await expect(t.q(U.eli, `insert into public.mod_audit (action, case_kind, case_ref) values ('view', 'chat', $1)`, [c], { admin: true })).rejects.toThrow();
  });
  it('deleting the moderator account does not rewrite history', async () => {
    const t = await setup(); const { c } = await t.reported();
    await t.adm(`select public.mod_act('chat', $1, 'allow')`, [c]);
    await t.db.query('delete from auth.users where id = $1', [U.eli]);
    expect((await t.audit('chat', c))[0].actor_id).toBe(U.eli);
  });
});

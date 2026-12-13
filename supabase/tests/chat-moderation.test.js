// Chat moderation: screening, requests, blocks, media gate, reports, strikes, retention.
// ana + ben share class A. cai (class B), dev (other college) and gus (other university) share a class with nobody.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U } from './setup.js';

const key = (a, b) => [a, b].sort().join(':');
let seq = 0;

async function setup() {
  const db = await makeDb();
  const q = (uid, sql, params = [], opts) => as(db, uid, (d) => d.query(sql, params), opts);
  const one = async (sql, params = []) => (await db.query(sql, params)).rows;
  /** A classmate DM created the way the app does it: the creator inserts the conversation, then both members. */
  const dm = async (a, b) => {
    // The seed already holds the ana-ben DM, with one message. Reuse it, emptied.
    const had = await one(`select id from public.conversations where dm_key = $1`, [key(a, b)]);
    if (had.length) { await db.query('delete from public.conversation_messages where conversation_id = $1', [had[0].id]); return had[0].id; }
    const id = `d0000000-0000-4000-8000-0000000004${String(++seq).padStart(2, '0')}`;
    await q(a, `insert into public.conversations (id, kind, dm_key, created_by) values ($1, 'dm', $2, $3)`, [id, key(a, b), a]);
    await q(a, `insert into public.conversation_members (conversation_id, user_id) values ($1, $2), ($1, $3)`, [id, a, b]);
    return id;
  };
  const say = (uid, conv, body, extra = '') =>
    q(uid, `insert into public.conversation_messages (conversation_id, author_id, body${extra ? ', media_kind' : ''}) values ($1, $2, $3${extra ? ', $4' : ''}) returning id, state, category, hidden`,
      extra ? [conv, uid, body, extra] : [conv, uid, body]).then((r) => r.rows[0]);
  return { db, q, one, dm, say };
}

describe('screening on insert', () => {
  let t, conv;
  beforeAll(async () => { t = await setup(); conv = await t.dm(U.ana, U.ben); });

  it('a plain academic message is delivered at once between classmates', async () => {
    const m = await t.say(U.ana, conv, 'Did you get the Dijkstra proof from Module 3?');
    expect(m.state).toBe('delivered');
    expect((await t.q(U.ben, 'select id from public.conversation_messages where id = $1', [m.id])).rows).toHaveLength(1);
  });
  for (const [label, body] of [
    ['an Indian mobile number', 'call 98765 43210 tonight'],
    ['a number with +91 and dashes', 'my +91-98765-43210'],
    ['digits split by dots', '9.8.7.6.5.4.3.2.1.0'],
    ['a number spelled in words', 'nine eight four seven one two three four five six'],
    ['an e-mail', 'mail me at ana.k@gmail.com'],
    ['an e-mail spelled out', 'ana at gmail dot com'],
    ['a handle', 'find me @ana_codes'],
    ['an app name', 'add me on insta'],
    ['an external link', 'see https://example.com/x'],
  ]) {
    it(`blocks ${label}, and the recipient never sees it`, async () => {
      const m = await t.say(U.ana, conv, body);
      expect(m.state).toBe('blocked');
      expect(['contact', 'link']).toContain(m.category);
      expect((await t.q(U.ana, 'select 1 from public.conversation_messages where id = $1', [m.id])).rows).toHaveLength(1);
      expect((await t.q(U.ben, 'select 1 from public.conversation_messages where id = $1', [m.id])).rows).toHaveLength(0);
    });
  }
  it('does not block numbers that are not phone numbers', async () => {
    const m = await t.say(U.ana, conv, 'Q4 is worth 10 marks, page 245, year 2019');
    expect(m.state).toBe('delivered');
  });
  it('a soft word goes to the AI check as pending, and only the author sees it meanwhile', async () => {
    const m = await t.say(U.ana, conv, 'want to meet up in the library?');
    expect(m).toMatchObject({ state: 'pending', category: 'borderline' });
    expect((await t.q(U.ben, 'select 1 from public.conversation_messages where id = $1', [m.id])).rows).toHaveLength(0);
  });
  it('the AI verdict comes back through the service role only', async () => {
    const m = await t.say(U.ana, conv, 'any chance to meet up for the lab record?');
    await expect(t.q(U.ana, `select public.resolve_pending_message($1, 'allow')`, [m.id])).rejects.toThrow(/permission denied/i);
    await t.db.query(`select public.resolve_pending_message($1, 'allow')`, [m.id]);
    expect((await t.q(U.ben, 'select 1 from public.conversation_messages where id = $1', [m.id])).rows).toHaveLength(1);
  });
  it('a held message creates a moderator queue item', async () => {
    const m = await t.say(U.ana, conv, 'come over and bring the lab record');
    await t.db.query(`select public.resolve_pending_message($1, 'hold', 'borderline')`, [m.id]);
    const r = await t.one(`select source, status from public.moderation_queue where message_id = $1`, [m.id]);
    expect(r).toEqual([{ source: 'hold', status: 'open' }]);
    expect((await t.q(U.ana, 'select state from public.conversation_messages where id = $1', [m.id])).rows[0].state).toBe('held');
  });
  it('a client cannot choose its own state', async () => {
    const r = await t.q(U.ana, `insert into public.conversation_messages (conversation_id, author_id, body, state) values ($1, $2, 'call 98765 43210', 'delivered') returning state`, [conv, U.ana]);
    expect(r.rows[0].state).toBe('blocked');
  });
  it('a non-member cannot insert or read', async () => {
    await expect(t.say(U.cai, conv, 'hello')).rejects.toThrow(/row-level security/i);
    expect((await t.q(U.cai, 'select 1 from public.conversation_messages where conversation_id = $1', [conv])).rows).toHaveLength(0);
  });
});

describe('who can open a chat', () => {
  let t;
  beforeAll(async () => { t = await setup(); });
  it('a stranger cannot add someone outside their class to a DM', async () => {
    const id = 'd0000000-0000-4000-8000-000000000490';
    await t.q(U.dev, `insert into public.conversations (id, kind, dm_key, created_by) values ($1, 'dm', $2, $3)`, [id, key(U.dev, U.ana), U.dev]);
    await expect(t.q(U.dev, `insert into public.conversation_members (conversation_id, user_id) values ($1, $2)`, [id, U.ana])).rejects.toThrow(/row-level security/i);
  });
  it('classmates can, unless one has blocked the other', async () => {
    await t.dm(U.ana, U.ben);
    await t.q(U.ben, `insert into public.chat_blocks (blocker_id, blocked_id) values ($1, $2)`, [U.ben, U.ana]);
    const id = 'd0000000-0000-4000-8000-000000000491';
    await t.q(U.ana, `insert into public.conversations (id, kind, dm_key, created_by) values ($1, 'dm', 'x:y', $2)`, [id, U.ana]);
    await expect(t.q(U.ana, `insert into public.conversation_members (conversation_id, user_id) values ($1, $2)`, [id, U.ben])).rejects.toThrow(/row-level security/i);
  });
  it('a block is private: only the blocker reads it', async () => {
    expect((await t.q(U.ben, 'select * from public.chat_blocks')).rows).toHaveLength(1);
    expect((await t.q(U.ana, 'select * from public.chat_blocks')).rows).toHaveLength(0);
  });
  it('after a block, the blocked person can still send but the blocker sees nothing', async () => {
    const conv = (await t.one(`select id from public.conversations where dm_key = $1`, [key(U.ana, U.ben)]))[0].id;
    const m = await t.say(U.ana, conv, 'are you there?');
    expect(m.hidden).toBe(true);
    expect((await t.q(U.ana, 'select 1 from public.conversation_messages where id = $1', [m.id])).rows).toHaveLength(1);
    expect((await t.q(U.ben, 'select 1 from public.conversation_messages where id = $1', [m.id])).rows).toHaveLength(0);
  });
});

describe('message requests', () => {
  let t;
  beforeAll(async () => { t = await setup(); });
  const send = (from, to, body = 'Could you explain the relaxation step?') =>
    t.q(from, `select public.send_message_request($1, 'node', 'daa-m3', 'Dijkstra, Module 3', $2) as r`, [to, body]);

  it('classmates must message directly', async () => {
    await expect(send(U.ana, U.ben)).rejects.toThrow(/same class/);
  });
  it('a request lands with the recipient, who sees the topic and college', async () => {
    await send(U.dev, U.ana);
    const rows = (await t.q(U.ana, 'select * from public.my_message_requests()')).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ topic_label: 'Dijkstra, Module 3', sender_name: expect.any(String) });
    expect(rows[0].sender_college).toBeTruthy();
  });
  it('the recipient reads it from the table; a third person cannot', async () => {
    expect((await t.q(U.ana, 'select 1 from public.message_requests')).rows).toHaveLength(1);
    expect((await t.q(U.gus, 'select 1 from public.message_requests')).rows).toHaveLength(0);
    expect((await t.q(U.gus, 'select * from public.my_message_requests()')).rows).toHaveLength(0);
  });
  it('the sender cannot write the table directly', async () => {
    await expect(t.q(U.dev, `insert into public.message_requests (sender_id, recipient_id, topic_kind, topic_ref, topic_label, first_message) values ($1, $2, 'node', 'x', 'x', 'hi')`, [U.dev, U.ben])).rejects.toThrow(/permission denied/i);
  });
  it('a contact detail in the first message is refused with a reason', async () => {
    await expect(send(U.dev, U.ben, 'text me on 98765 43210')).rejects.toThrow(/blocked:contact/);
  });
  it('a second request while one is pending is quietly merged', async () => {
    await send(U.dev, U.ana);
    expect((await t.q(U.ana, 'select * from public.my_message_requests()')).rows).toHaveLength(1);
  });
  it('accept opens a DM with the topic and first message, both are members', async () => {
    const id = (await t.q(U.ana, 'select id from public.my_message_requests()')).rows[0].id;
    const conv = (await t.q(U.ana, `select public.respond_message_request($1, 'accept') as c`, [id])).rows[0].c;
    expect(conv).toBeTruthy();
    const msgs = (await t.q(U.dev, 'select body, state from public.conversation_messages where conversation_id = $1', [conv])).rows;
    expect(msgs).toHaveLength(1);
    expect(msgs[0].body).toMatch(/^About: Dijkstra, Module 3/);
    expect(msgs[0].state).toBe('delivered');
    expect((await t.q(U.dev, 'select * from public.my_sent_requests()')).rows[0]).toMatchObject({ status: 'accepted', conversation_id: conv });
    expect((await t.q(U.ana, 'select * from public.my_message_requests()')).rows).toHaveLength(0);
  });
  it('a stranger chat holds each new message as pending for the AI check', async () => {
    const conv = (await t.one(`select id from public.conversations where dm_key = $1`, [key(U.ana, U.dev)]))[0].id;
    const m = await t.say(U.ana, conv, 'Sure, start with the priority queue.');
    expect(m.state).toBe('pending');
    expect(m.category).toBe('stranger');
    expect((await t.q(U.dev, 'select 1 from public.conversation_messages where id = $1', [m.id])).rows).toHaveLength(0);
  });
  it('another person cannot answer someone else\'s request', async () => {
    await send(U.gus, U.ana);
    const id = (await t.q(U.ana, 'select id from public.my_message_requests()')).rows[0].id;
    await expect(t.q(U.ben, `select public.respond_message_request($1, 'accept')`, [id])).rejects.toThrow(/no such request/);
  });
  it('decline looks like pending to the sender, and blocks a new request for 30 days', async () => {
    const id = (await t.q(U.ana, 'select id from public.my_message_requests()')).rows[0].id;
    await t.q(U.ana, `select public.respond_message_request($1, 'decline')`, [id]);
    expect((await t.q(U.gus, 'select status from public.my_sent_requests()')).rows).toEqual([{ status: 'pending' }]);
    await send(U.gus, U.ana); // reports "sent", stores nothing
    expect((await t.q(U.ana, 'select * from public.my_message_requests()')).rows).toHaveLength(0);
    expect((await t.one(`select count(*)::int as n from public.message_requests where sender_id = $1`, [U.gus]))[0].n).toBe(1);
  });
  it('after 30 days the cooldown ends', async () => {
    await t.db.query(`update public.message_requests set decided_at = now() - interval '31 days' where sender_id = $1`, [U.gus]);
    await send(U.gus, U.ana);
    expect((await t.q(U.ana, 'select * from public.my_message_requests()')).rows).toHaveLength(1);
  });
  it('block ends it silently and adds a block', async () => {
    const id = (await t.q(U.ana, 'select id from public.my_message_requests()')).rows[0].id;
    await t.q(U.ana, `select public.respond_message_request($1, 'block')`, [id]);
    expect((await t.q(U.gus, 'select status from public.my_sent_requests()')).rows.every((r) => r.status === 'pending')).toBe(true);
    expect((await t.q(U.ana, 'select * from public.chat_blocks')).rows).toHaveLength(1);
    await send(U.gus, U.ana);
    expect((await t.q(U.ana, 'select * from public.my_message_requests()')).rows).toHaveLength(0);
  });
  it('five requests a day per person; the sixth is refused', async () => {
    const t2 = await setup();
    const targets = [U.ana, U.ben, U.cai, U.eli];
    const s = (to) => t2.q(U.dev, `select public.send_message_request($1, 'file', 'f1', 'A file', 'Is this the latest version?')`, [to]);
    for (const x of [...targets, U.gus]) await s(x);
    await expect(s(U.ana)).rejects.toThrow(/too many/);
  });
  it('a soft-hit first message waits for the AI check and is invisible meanwhile', async () => {
    const t2 = await setup();
    await t2.q(U.dev, `select public.send_message_request($1, 'node', 'daa-m3', 'Dijkstra', 'can we meet up to discuss it')`, [U.ana]);
    expect((await t2.q(U.ana, 'select * from public.my_message_requests()')).rows).toHaveLength(0);
    const id = (await t2.one('select id from public.message_requests'))[0].id;
    await t2.db.query(`select public.resolve_pending_request($1, 'allow')`, [id]);
    expect((await t2.q(U.ana, 'select * from public.my_message_requests()')).rows).toHaveLength(1);
  });
});

describe('pictures and files wait until both have replied', () => {
  let t, conv;
  beforeAll(async () => { t = await setup(); conv = await t.dm(U.ana, U.ben); });
  it('refused before both have spoken', async () => {
    await expect(t.say(U.ana, conv, 'diagram', 'image')).rejects.toThrow(/both replied/);
    await t.say(U.ana, conv, 'Here is the question.');
    await expect(t.say(U.ana, conv, 'diagram', 'image')).rejects.toThrow(/both replied/);
  });
  it('allowed once each has a delivered message', async () => {
    await t.say(U.ben, conv, 'Which question?');
    const m = await t.say(U.ana, conv, 'diagram', 'image');
    expect(m.state).toBe('delivered');
  });
  it('a blocked message does not count as a reply', async () => {
    const t2 = await setup(); const c = await t2.dm(U.ana, U.ben);
    await t2.say(U.ana, c, 'first'); await t2.say(U.ben, c, 'call 98765 43210');
    await expect(t2.say(U.ana, c, 'diagram', 'image')).rejects.toThrow(/both replied/);
  });
  it('links are blocked before and held for the AI check after', async () => {
    const t2 = await setup(); const c = await t2.dm(U.ana, U.ben);
    expect((await t2.say(U.ana, c, 'see www.example.com')).state).toBe('blocked');
    await t2.say(U.ana, c, 'hello'); await t2.say(U.ben, c, 'hi');
    expect((await t2.say(U.ana, c, 'see www.example.com')).state).toBe('pending');
  });
});

describe('reports and the moderator queue', () => {
  let t, conv, msg;
  beforeAll(async () => {
    t = await setup(); conv = await t.dm(U.ana, U.ben);
    msg = (await t.say(U.ana, conv, 'you are useless, go away')).id;
  });
  it('the author cannot report their own message, an outsider cannot report it', async () => {
    await expect(t.q(U.ana, `select public.report_message($1, 'harassment')`, [msg])).rejects.toThrow(/own message/);
    await expect(t.q(U.cai, `select public.report_message($1, 'harassment')`, [msg])).rejects.toThrow(/no such message/);
  });
  it('a report snapshots the message into the queue; only admins read the queue', async () => {
    await t.q(U.ben, `select public.report_message($1, 'harassment', 'rude')`, [msg]);
    const rows = (await t.q(U.eli, 'select snapshot, reasons, status from public.moderation_queue', [], { admin: true })).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].snapshot.body).toBe('you are useless, go away');
    expect((await t.q(U.ben, 'select * from public.moderation_queue')).rows).toHaveLength(0);
    expect((await t.q(U.ben, 'select * from public.chat_reports')).rows).toHaveLength(1);
    expect((await t.q(U.ana, 'select * from public.chat_reports')).rows).toHaveLength(0);
  });
  it('reporting twice by the same person adds nothing; one report does not hide', async () => {
    await t.q(U.ben, `select public.report_message($1, 'spam')`, [msg]);
    expect((await t.one('select count(*)::int as n from public.chat_reports'))[0].n).toBe(1);
    expect((await t.one('select hidden from public.conversation_messages where id = $1', [msg]))[0].hidden).toBe(false);
  });
  it('three independent reporters hide it pending review', async () => {
    // A group of four: ana wrote it, ben, ben2 (dev via invite not needed: add rows directly as the owner).
    const g = 'd0000000-0000-4000-8000-0000000004f1';
    await t.db.exec(`insert into public.conversations (id, kind, name, created_by) values ('${g}', 'group', 'Study', '${U.ana}');
      insert into public.conversation_members (conversation_id, user_id) values ('${g}', '${U.ana}'), ('${g}', '${U.ben}'), ('${g}', '${U.cai}'), ('${g}', '${U.dev}')`);
    const m = await t.say(U.ana, g, 'you are all useless');
    for (const u of [U.ben, U.cai]) await t.q(u, `select public.report_message($1, 'harassment')`, [m.id]);
    expect((await t.one('select hidden from public.conversation_messages where id = $1', [m.id]))[0].hidden).toBe(false);
    await t.q(U.dev, `select public.report_message($1, 'harassment')`, [m.id]);
    expect((await t.one('select hidden from public.conversation_messages where id = $1', [m.id]))[0].hidden).toBe(true);
    expect((await t.q(U.cai, 'select 1 from public.conversation_messages where id = $1', [m.id])).rows).toHaveLength(0);
  });
  it('only an admin resolves; removing the message strikes the author', async () => {
    const item = (await t.one(`select id from public.moderation_queue where message_id = $1`, [msg]))[0].id;
    await expect(t.q(U.ben, `select public.admin_resolve_moderation($1, 'remove')`, [item])).rejects.toThrow(/admin only/);
    await t.q(U.eli, `select public.admin_resolve_moderation($1, 'remove')`, [item], { admin: true });
    expect((await t.one('select state, hidden from public.conversation_messages where id = $1', [msg]))[0]).toEqual({ state: 'blocked', hidden: true });
    expect((await t.one(`select count(*)::int as n from public.chat_strikes where user_id = $1 and reason = 'removed'`, [U.ana]))[0].n).toBe(1);
  });
});

describe('strikes and mutes', () => {
  let t, conv;
  beforeAll(async () => { t = await setup(); conv = await t.dm(U.ana, U.ben); });
  it('contact details never earn a strike, abuse does', async () => {
    await t.say(U.ana, conv, 'call 98765 43210');
    expect((await t.one('select count(*)::int as n from public.chat_strikes'))[0].n).toBe(0);
    expect((await t.say(U.ana, conv, 'you are a bitch')).state).toBe('blocked');
    expect((await t.one('select count(*)::int as n from public.chat_strikes'))[0].n).toBe(1);
  });
  it('flirting and slurs are blocked as their own categories', async () => {
    expect((await t.say(U.ana, conv, 'I love you, be my girlfriend')).category).toBe('romance');
    expect((await t.say(U.ana, conv, 'send nudes')).category).toBe('sexual');
  });
  it('the third strike mutes chat for 24 hours and queues a review', async () => {
    await expect(t.say(U.ana, conv, 'hello again')).rejects.toThrow(/paused/);
    const mute = (await t.q(U.ana, 'select until from public.chat_mutes')).rows;
    expect(mute).toHaveLength(1);
    expect((await t.one(`select count(*)::int as n from public.moderation_queue where source = 'strikes' and author_id = $1`, [U.ana]))[0].n).toBe(1);
    expect((await t.q(U.ben, 'select * from public.chat_mutes')).rows).toHaveLength(0);
  });
  it('the mute ends, and the sender cannot read strikes', async () => {
    await t.db.query(`update public.chat_mutes set until = now() - interval '1 minute'`);
    expect((await t.say(U.ana, conv, 'back to Module 3')).state).toBe('delivered');
    await expect(t.q(U.ana, 'select * from public.chat_strikes')).rejects.toThrow(/permission denied/i);
  });
  it('a muted person cannot send a request either', async () => {
    await t.db.query(`update public.chat_mutes set until = now() + interval '1 hour'`);
    await expect(t.q(U.ana, `select public.send_message_request($1, 'node', 'x', 'x', 'hello there')`, [U.dev])).rejects.toThrow(/paused/);
  });
});

describe('retention', () => {
  it('deletes messages after a year, keeps open-report ones, and keeps decided reports 180 days', async () => {
    const t = await setup(); const conv = await t.dm(U.ana, U.ben);
    const a = await t.say(U.ana, conv, 'old and quiet');
    const b = await t.say(U.ana, conv, 'old but reported');
    const c = await t.say(U.ana, conv, 'recent');
    await t.q(U.ben, `select public.report_message($1, 'spam')`, [b.id]);
    await t.db.query(`update public.conversation_messages set created_at = now() - interval '13 months' where id in ($1, $2)`, [a.id, b.id]);
    await t.db.query('select public.run_maintenance()');
    const left = (await t.one('select id from public.conversation_messages where conversation_id = $1', [conv])).map((r) => r.id).sort();
    expect(left).toEqual([b.id, c.id].sort());
    // Decide the report: the snapshot stays 180 days after the decision.
    const item = (await t.one('select id from public.moderation_queue'))[0].id;
    await t.q(U.eli, `select public.admin_resolve_moderation($1, 'dismiss')`, [item], { admin: true });
    await t.db.query('select public.run_maintenance()');
    expect((await t.one('select 1 from public.moderation_queue'))).toHaveLength(1);
    await t.db.query(`update public.moderation_queue set reviewed_at = now() - interval '181 days'`);
    await t.db.query(`update public.chat_reports set created_at = now() - interval '181 days'`);
    await t.db.query('select public.run_maintenance()');
    expect(await t.one('select 1 from public.moderation_queue')).toHaveLength(0);
  });
});

describe('inbox', () => {
  it('my_chats lists the other person and the last message, and nothing from other people\'s chats', async () => {
    const t = await setup(); const conv = await t.dm(U.ana, U.ben);
    await t.say(U.ana, conv, 'Notes for Module 3?');
    const mine = (await t.q(U.ben, `select * from public.my_chats() where kind = 'dm'`)).rows; // the seed group is ben's too
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ conversation_id: conv, kind: 'dm', last_body: 'Notes for Module 3?' });
    expect(mine[0].peer_name).toBeTruthy();
    expect((await t.q(U.cai, `select * from public.my_chats() where kind = 'dm'`)).rows).toHaveLength(0);
  });
  it('anon cannot call the chat functions', async () => {
    const t = await setup();
    await expect(t.q(null, 'select * from public.my_chats()')).rejects.toThrow(/permission denied/i);
    await expect(t.q(null, `select public.report_message(gen_random_uuid(), 'spam')`)).rejects.toThrow(/permission denied/i);
  });
});

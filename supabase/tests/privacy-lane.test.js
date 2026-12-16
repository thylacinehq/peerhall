// Migration 20261217000400: class_stats consent decides who a class count may include, and held DMs and
// requests reach the moderator queue while the AI check is not deployed.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U, C, migrationFiles } from './setup.js';
import { readFileSync } from 'node:fs';

const key = (a, b) => [a, b].sort().join(':');

async function setup() {
  const db = await makeDb();
  const q = (uid, sql, params = [], opts) => as(db, uid, (d) => d.query(sql, params), opts);
  const adm = (sql, params = []) => q(U.eli, sql, params, { admin: true });
  const one = async (sql, params = []) => (await db.query(sql, params)).rows;
  return { db, q, adm, one };
}

describe('class_stats_members', () => {
  let t;
  beforeAll(async () => { t = await setup(); });
  const count = async (uid, cls) => (await t.q(uid, 'select public.class_stats_members($1) as n', [cls])).rows[0].n;
  const choose = (uid, granted) => t.q(uid, `insert into public.consents (user_id, kind, granted) values ($1, 'class_stats', $2)`, [uid, granted]);

  it('counts nobody until someone says yes', async () => {
    expect(await count(U.ana, C(1))).toBe(0);
  });
  it('counts only the members who said yes, and follows the latest answer', async () => {
    await choose(U.ana, true);
    await choose(U.ben, true);
    expect(await count(U.ana, C(1))).toBe(2);
    await new Promise((r) => setTimeout(r, 5));
    await choose(U.ben, false);
    expect(await count(U.ana, C(1))).toBe(1);
  });
  it('answers only to a member of the class, and never to anon', async () => {
    expect(await count(U.cai, C(1))).toBeNull();
    await expect(t.q(null, 'select public.class_stats_members($1)', [C(1)])).rejects.toThrow(/permission denied/i);
  });
  it('the per-person check is not callable from the client', async () => {
    await expect(t.q(U.ana, 'select private.in_class_stats($1)', [U.ana])).rejects.toThrow(/permission denied/i);
  });
});

describe('held DMs and requests reach the moderator queue', () => {
  let t, conv;
  beforeAll(async () => {
    t = await setup();
    conv = (await t.one(`select id from public.conversations where dm_key = $1`, [key(U.ana, U.ben)]))[0].id;
  });
  const say = async (uid, body) =>
    (await t.q(uid, `insert into public.conversation_messages (conversation_id, author_id, body) values ($1, $2, $3) returning id, state`, [conv, uid, body])).rows[0];
  const queued = (col, id) => t.one(`select source, status, reasons, snapshot ->> 'body' as body from public.moderation_queue where ${col} = $1`, [id]);

  it('a plain message is not queued', async () => {
    const m = await say(U.ana, 'Did you get the Module 3 proof?');
    expect(m.state).toBe('delivered');
    expect(await queued('message_id', m.id)).toHaveLength(0);
  });
  it('a soft-flagged DM is queued as a hold at once', async () => {
    const m = await say(U.ana, 'want to meet up in the library?');
    expect(m.state).toBe('pending');
    expect(await queued('message_id', m.id)).toEqual([{ source: 'hold', status: 'open', reasons: ['borderline'], body: 'want to meet up in the library?' }]);
  });
  it('the AI check allowing it later closes the hold, and a later hold verdict adds no second item', async () => {
    const m = await say(U.ana, 'any chance to meet up for the lab record?');
    await t.db.query(`select public.resolve_pending_message($1, 'allow')`, [m.id]);
    expect((await queued('message_id', m.id)).map((r) => r.status)).toEqual(['restored']);
    const h = await say(U.ana, 'come over and bring the lab record');
    await t.db.query(`select public.resolve_pending_message($1, 'hold', 'borderline')`, [h.id]);
    expect(await queued('message_id', h.id)).toHaveLength(1);
  });
  it('a moderator allowing the held DM delivers it', async () => {
    const m = await say(U.ana, 'meet up after class for the lab?');
    const c = (await t.one('select id from public.moderation_queue where message_id = $1', [m.id]))[0].id;
    await t.adm(`select public.mod_act('chat', $1, 'allow')`, [c]);
    expect((await t.one('select state from public.conversation_messages where id = $1', [m.id]))[0].state).toBe('delivered');
    expect((await queued('message_id', m.id))[0].status).toBe('restored');
  });

  const request = async (body) => {
    await t.q(U.dev, `select public.send_message_request($1, 'node', 'daa-m3', 'Dijkstra', $2)`, [U.ana, body]);
    return (await t.one('select id, first_state from public.message_requests where sender_id = $1 and recipient_id = $2 and status = $3', [U.dev, U.ana, 'pending']))[0];
  };
  const inbox = async () => (await t.q(U.ana, 'select * from public.my_message_requests()')).rows;

  it('a soft-flagged first message of a request is queued, and the recipient does not see it', async () => {
    const r = await request('can we meet up to discuss it');
    expect(r.first_state).toBe('pending');
    expect(await queued('request_id', r.id)).toEqual([
      { source: 'hold', status: 'open', reasons: ['request'], body: 'About: Dijkstra\ncan we meet up to discuss it' },
    ]);
    expect(await inbox()).toHaveLength(0);
  });
  it('it shows in the queue and opens as a case with its text', async () => {
    const r = (await t.one('select id from public.message_requests where sender_id = $1', [U.dev]))[0];
    const c = (await t.one('select id from public.moderation_queue where request_id = $1', [r.id]))[0].id;
    expect((await t.adm('select ref, source from public.mod_queue()')).rows).toContainEqual({ ref: c, source: 'hold' });
    const open = (await t.adm(`select public.mod_open_case('chat', $1) as c`, [c])).rows[0].c;
    expect(open.body).toBe('About: Dijkstra\ncan we meet up to discuss it');
  });
  it('a moderator dismissing the hold delivers the request', async () => {
    const r = (await t.one('select id from public.message_requests where sender_id = $1', [U.dev]))[0];
    const c = (await t.one('select id from public.moderation_queue where request_id = $1', [r.id]))[0].id;
    await t.adm(`select public.mod_act('chat', $1, 'dismiss')`, [c]);
    expect((await t.one('select first_state from public.message_requests where id = $1', [r.id]))[0].first_state).toBe('delivered');
    expect(await inbox()).toHaveLength(1);
  });
  it('a moderator removing a held request blocks it', async () => {
    await t.q(U.ana, `select public.respond_message_request($1, 'decline')`, [(await inbox())[0].id]);
    await t.db.query(`delete from public.message_requests where sender_id = $1`, [U.dev]);
    const r = await request('want to meet up about the proof');
    const c = (await t.one(`select id from public.moderation_queue where request_id = $1 and status = 'open'`, [r.id]))[0].id;
    await t.adm(`select public.admin_resolve_moderation($1, 'remove')`, [c]);
    expect((await t.one('select first_state from public.message_requests where id = $1', [r.id]))[0].first_state).toBe('blocked');
    expect(await inbox()).toHaveLength(0);
  });
  it('the AI check deciding a request closes its hold', async () => {
    await t.db.query(`delete from public.message_requests where sender_id = $1`, [U.dev]);
    const r = await request('can we meet up later about it');
    await t.db.query(`select public.resolve_pending_request($1, 'allow')`, [r.id]);
    expect((await queued('request_id', r.id)).map((x) => x.status)).toEqual(['restored']);
  });
  it('a moderator allowing a held request delivers it (mod_act from migration 500)', async () => {
    await t.db.query(`delete from public.message_requests where sender_id = $1`, [U.dev]);
    const r = await request('can we meet up to go over it');
    const c = (await t.one(`select id from public.moderation_queue where request_id = $1 and status = 'open'`, [r.id]))[0].id;
    await t.adm(`select public.mod_act('chat', $1, 'allow')`, [c]);
    expect((await t.one('select first_state from public.message_requests where id = $1', [r.id]))[0].first_state).toBe('delivered');
    expect((await queued('request_id', r.id)).map((x) => x.status)).toEqual(['restored']);
  });
  it('a clean request is not queued', async () => {
    await t.db.query(`delete from public.message_requests where sender_id = $1`, [U.dev]);
    const r = await request('Is this the latest version of the notes?');
    expect(r.first_state).toBe('delivered');
    expect(await queued('request_id', r.id)).toHaveLength(0);
  });
  it('a student cannot read the queue', async () => {
    expect((await t.q(U.ana, 'select * from public.moderation_queue')).rows).toHaveLength(0);
  });
});

describe('the migration runs twice', () => {
  it('a second run changes nothing and does not fail', async () => {
    const t = await setup();
    await t.q(U.dev, `select public.send_message_request($1, 'node', 'daa-m3', 'Dijkstra', 'can we meet up to discuss it')`, [U.ana]);
    const file = migrationFiles().find((f) => f.name.startsWith('20261217000400'));
    await t.db.exec(readFileSync(file.path, 'utf8'));
    expect((await t.one('select count(*)::int as n from public.moderation_queue where request_id is not null'))[0].n).toBe(1);
  });
});

describe('the data export reads only what a student may read (audit #28)', () => {
  // The list lives in the app (prototype/src/data/api/export-data.ts). Read it from there so the two cannot drift.
  const src = readFileSync(new URL('../../prototype/src/data/api/export-data.ts', import.meta.url), 'utf8');
  const list = src.slice(src.indexOf('EXPORT_TABLES'), src.indexOf('];', src.indexOf('EXPORT_TABLES')));
  const tables = [...list.matchAll(/\['(\w+)', '(\w+)'/g)].map((m) => [m[1], m[2]]);
  const rpcs = [...src.slice(src.indexOf('EXPORT_RPCS')).matchAll(/\['(\w+)', '\w+'\]/g)].map((m) => m[1]);
  let t;
  beforeAll(async () => { t = await setup(); });

  it('found the list', () => {
    expect(tables.length).toBeGreaterThan(30);
    expect(rpcs).toEqual(['my_sent_requests']);
  });
  it('every table and column exists and a signed-in student may read it', async () => {
    for (const [table, col] of tables) {
      await expect(t.q(U.ana, `select * from public.${table} where ${col} = $1`, [U.ana]), `${table}.${col}`).resolves.toBeTruthy();
    }
  });
  it('every function answers a signed-in student', async () => {
    for (const fn of rpcs) await expect(t.q(U.ana, `select * from public.${fn}()`)).resolves.toBeTruthy();
  });
});

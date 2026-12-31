// Migration 20261230000100: class questions, answers, votes, "Asked you", reports and what happens on account deletion.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { makeDb, as, migrationFiles, U, C, F } from './setup.js';

const TERMS = '2026-12-draft-1';
const DAA = '40000000-0000-4000-8000-000000000001';
const ALG = '40000000-0000-4000-8000-000000000002';
const M3 = '50000000-0000-4000-8000-000000000001';
const DIJKSTRA = '70000000-0000-4000-8000-000000000001';
let n = 0;
const uid = () => `a0000000-0000-4000-8000-0000000008${(0x10 + ++n).toString(16)}`;

/** A member of the class behind `code`, past the vote tenure unless `fresh`. */
async function member(db, code, { fresh = false, name = 'Test Person' } = {}) {
  const id = uid();
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [id, `${id}@example.test`, { name }]);
  await db.query(`insert into public.consents (user_id, kind, terms_version) values ($1, 'terms', $2), ($1, 'age_18', null)`, [id, TERMS]);
  await as(db, id, (d) => d.query(`select public.join_class($1)`, [code]));
  if (!fresh) await db.query(`update public.class_members set joined_at = now() - interval '10 days' where user_id = $1`, [id]);
  return id;
}

async function setup() {
  const db = await makeDb();
  const q = (user, sql, params = [], opts) => as(db, user, (d) => d.query(sql, params), opts);
  const val = async (...a) => (await q(...a)).rows[0].v;
  const t = {
    db, q,
    adm: (sql, params = []) => q(U.eli, sql, params, { admin: true }),
    one: async (sql, params = []) => (await db.query(sql, params)).rows,
    ask: (user, title, { cls = C(1), body = null, subject = null, node = null, reach = 'class', pick = null } = {}) =>
      val(user, `select public.ask_question($1, $2, $3, $4, $5, $6, $7) as v`, [cls, title, body, subject, node, reach, pick]),
    answer: (user, id, body = 'Because of the invariant.', file = null, page = null) =>
      val(user, `select public.answer_question($1, $2, $3, $4) as v`, [id, body, file, page]),
    get: (user, id) => val(user, `select public.get_question($1) as v`, [id]),
    list: (user, reach = 'class', cls = C(1), extra = '') => val(user, `select public.list_questions($1, $2${extra}) as v`, [cls, reach]),
    counts: (user, reach = 'class', cls = C(1)) => val(user, `select public.question_counts($1, $2) as v`, [cls, reach]),
    forMe: (user) => val(user, `select public.questions_for_me() as v`),
    same: (user, id, on = true) => q(user, `select public.set_same_doubt($1, $2)`, [id, on]),
    helped: (user, id, on = true) => q(user, `select public.set_answer_helped($1, $2)`, [id, on]),
    check: (user, id, on = true) => q(user, `select public.check_answer($1, $2)`, [id, on]),
    report: (user, { question = null, answer = null }, reason = 'spam') => q(user, `select public.report_question($1, $2, $3)`, [question, answer, reason]),
    age: (id, interval) => db.query(`update public.class_questions set created_at = now() - $2::interval where id = $1`, [id, interval]),
    a1: await member(db, 'LITA0001', { name: 'Asha One' }),
    a2: await member(db, 'LITA0001', { name: 'Anil Two' }),
    a3: await member(db, 'LITA0001', { name: 'Anu Three' }),
    b1: await member(db, 'LITB0002', { name: 'Bina One' }),
    nce: await member(db, 'NCEA0003', { name: 'Nils One' }),
    fresh: await member(db, 'LITA0001', { fresh: true, name: 'Fresh Face' }),
  };
  return t;
}
const has = (rows, id) => rows.some((r) => r.id === id);

describe('who can read a question', () => {
  let t, own, college, syllabus;
  beforeAll(async () => {
    t = await setup();
    own = await t.ask(t.a1, 'Why is Dijkstra greedy?', { node: M3, body: 'It never goes back.' });
    college = await t.ask(t.a1, 'How long is the lab exam?', { reach: 'college' });
    syllabus = await t.ask(t.a1, 'Is the 2024 paper pattern new?', { reach: 'syllabus' });
  });

  it('comes back whole to its asker, with the subject taken from the module', () => {
    expect(own).toMatchObject({ title: 'Why is Dijkstra greedy?', body: 'It never goes back.', node_id: M3, subject_id: DAA, mine: true, reach: 'class', answers: 0, same_doubt: 0, helped: 0, checked: false, held: false });
    expect(own.asked_by).toMatchObject({ id: t.a1, name: 'Asha One' });
    expect(own.why).toBeUndefined();
  });

  it('a class question is for the class only', async () => {
    expect((await t.get(t.a2, own.id)).question.id).toBe(own.id);
    for (const u of [t.b1, t.nce, U.gus]) expect(await t.get(u, own.id)).toBeNull();
    await expect(t.get(null, own.id)).rejects.toThrow(/permission denied/i);
  });

  it('a college question reaches another class there, and no further', async () => {
    expect((await t.get(t.b1, college.id)).question.id).toBe(college.id);
    for (const u of [t.nce, U.gus]) expect(await t.get(u, college.id)).toBeNull();
  });

  it('a syllabus question reaches another college under the university, and no other university', async () => {
    for (const u of [t.b1, t.nce]) expect((await t.get(u, syllabus.id)).question.id).toBe(syllabus.id);
    expect(await t.get(U.gus, syllabus.id)).toBeNull();
  });

  it('names the asker to classmates only', async () => {
    expect((await t.get(t.a2, syllabus.id)).question.asked_by.name).toBe('Asha One');
    const far = await t.get(t.nce, syllabus.id);
    expect(far.question.asked_by).toBeNull();
    expect(JSON.stringify(far)).not.toContain(t.a1);
  });

  it('each list holds its own circle, and counts agree with it', async () => {
    const cls = await t.list(t.a2);
    for (const x of [own, college, syllabus]) expect(has(cls, x.id)).toBe(true);
    const col = await t.list(t.b1, 'college', C(2));
    expect(has(col, own.id)).toBe(false);
    expect(has(col, college.id) && has(col, syllabus.id)).toBe(true);
    const wide = await t.list(t.nce, 'syllabus', C(3));
    expect(wide.map((x) => x.id)).toEqual([syllabus.id]);
    expect(await t.counts(t.nce, 'syllabus', C(3))).toEqual({ all: 1, needs: 1 });
    expect(await t.counts(t.a2)).toEqual({ all: 3, needs: 3 });
  });

  it('nobody lists a class they are not in', async () => {
    await expect(t.list(t.b1, 'class', C(1))).rejects.toThrow(/not a member/);
    await expect(t.counts(t.b1, 'class', C(1))).rejects.toThrow(/not a member/);
    await expect(t.ask(t.b1, 'Can I ask in your class?')).rejects.toThrow(/not a member/);
  });

  it('nobody outside the circle can answer, vote, or report, and the refusal says nothing about the question', async () => {
    const a = await t.answer(t.a2, own.id);
    for (const p of [t.answer(t.b1, own.id), t.same(t.b1, own.id), t.helped(t.b1, a.id), t.report(t.b1, { question: own.id }), t.report(t.b1, { answer: a.id })]) {
      await expect(p).rejects.toThrow(/no such question/);
    }
  });

  it('the tables give a person only their own rows, and take no direct write', async () => {
    expect((await t.q(t.a2, 'select id from public.class_questions')).rows).toEqual([]);
    expect((await t.q(t.a1, 'select id from public.class_questions')).rows).toHaveLength(3);
    for (const sql of [
      `insert into public.class_questions (class_id, college_id, university_id, title) values ('${C(1)}', '${C(1)}', '${C(1)}', 'direct write')`,
      `update public.class_questions set title = 'changed it'`, `delete from public.question_answers`,
      `insert into public.question_helped (answer_id, user_id) values ('${C(1)}', '${t.a1}')`,
      `insert into public.question_checks (answer_id, teacher_id) values ('${C(1)}', '${t.a1}')`,
    ]) await expect(t.q(t.a1, sql)).rejects.toThrow(/permission denied/i);
  });

  it('a suspended person reads and writes nothing', async () => {
    const s = await member(t.db, 'LITA0001');
    await t.db.query(`update public.profiles set status = 'suspended' where id = $1`, [s]);
    expect(await t.get(s, own.id)).toBeNull();
    await expect(t.list(s)).rejects.toThrow(/suspended/);
    await expect(t.answer(s, own.id)).rejects.toThrow(/suspended/);
  });

  it('someone removed from the class stops reading answers to their own question, and can still take it back and export it', async () => {
    const x = await member(t.db, 'LITA0001');
    const mine = await t.ask(x, 'Asked before I left the class');
    const wide = await t.ask(x, 'Asked to the college before I left', { reach: 'college' });
    const wait = await t.ask(x, 'Can we meet up before I leave?');
    expect((await t.get(x, wait.id)).question.held).toBe(true); // their own held post, while in the class
    await t.answer(t.a2, mine.id, 'Written after they left.');
    await t.db.query('delete from public.class_members where user_id = $1', [x]);
    for (const y of [mine, wide, wait]) expect(await t.get(x, y.id), y.title).toBeNull();
    expect((await t.q(x, 'select id from public.class_questions')).rows).toHaveLength(3);
    for (const y of [mine, wide, wait]) await t.q(x, 'select public.remove_question($1)', [y.id]);
    expect(await t.get(t.a2, mine.id)).toBeNull();
  });

  it('the helpers are not callable by clients', async () => {
    for (const sql of [`select private.question_json('${own.id}')`, `select private.is_verified_teacher('${t.a1}')`, `select * from private.circle_questions('${C(1)}', 'class')`]) {
      await expect(t.q(t.a1, sql)).rejects.toThrow(/permission denied/i);
    }
  });
});

describe('filters, order and pages', () => {
  let t, old, mid, top;
  beforeAll(async () => {
    t = await setup();
    old = await t.ask(t.a1, 'Oldest, on a topic', { node: DIJKSTRA });
    mid = await t.ask(t.a1, 'Middle, on nothing');
    top = await t.ask(t.a1, 'Newest, on the module', { node: M3 });
    await t.age(old.id, '3 days');
    await t.age(mid.id, '2 days');
    const a = await t.answer(t.a2, old.id);
    await t.helped(t.a3, a.id);
  });
  const call = async (args) => (await t.q(t.a2, `select public.list_questions(p_class => $1, ${args}) as v`, [C(1)])).rows[0].v.map((x) => x.id);

  it('newest first, a page at a time', async () => {
    expect((await t.list(t.a2)).map((x) => x.id)).toEqual([top.id, mid.id, old.id]);
    const first = (await t.q(t.a2, `select public.list_questions(p_class => $1, p_limit => 2) as v`, [C(1)])).rows[0].v;
    expect(first.map((x) => x.id)).toEqual([top.id, mid.id]);
    expect(await call(`p_limit => 2, p_before => '${first[1].at}'`)).toEqual([old.id]);
  });
  it('most helped first', async () => expect(await call(`p_sort => 'helped'`)).toEqual([old.id, top.id, mid.id]));
  it('only what needs an answer', async () => {
    expect(await call(`p_needs => true`)).toEqual([top.id, mid.id]);
    expect(await t.counts(t.a2)).toEqual({ all: 3, needs: 2 });
  });
  it('by subject, and by module with its topics', async () => {
    expect(await call(`p_subject => '${DAA}'`)).toEqual([top.id, old.id]);
    expect(await call(`p_node => '${M3}'`)).toEqual([top.id, old.id]);
    expect(await call(`p_node => '${DIJKSTRA}'`)).toEqual([old.id]);
  });
});

describe('votes', () => {
  let t, q1, a1, a2;
  beforeAll(async () => {
    t = await setup();
    q1 = await t.ask(t.a1, 'Why does it stop early?');
    a1 = await t.answer(t.a2, q1.id, 'First answer');
    a2 = await t.answer(t.a3, q1.id, 'Second answer');
  });
  const answers = async (u = t.a1) => (await t.get(u, q1.id)).answers;

  it('oldest first while nobody has voted', async () => expect((await answers()).map((a) => a.id)).toEqual([a1.id, a2.id]));

  it('an account under 72 hours is stored and not counted, until it is old enough', async () => {
    await t.helped(t.fresh, a2.id);
    let mine = (await answers(t.fresh)).find((a) => a.id === a2.id);
    expect(mine).toMatchObject({ helped: 0, helped_me: true });
    await t.same(t.fresh, q1.id);
    expect((await t.get(t.fresh, q1.id)).question).toMatchObject({ same_doubt: 0, i_have_it: true });

    await t.db.query(`update public.class_members set joined_at = now() - interval '73 hours' where user_id = $1`, [t.fresh]);
    expect((await answers()).map((a) => [a.id, a.helped])).toEqual([[a2.id, 1], [a1.id, 0]]);
    expect((await t.get(t.a1, q1.id)).question).toMatchObject({ same_doubt: 1, i_have_it: false, helped: 1 });
  });

  it('a class question counts time in that class, a wider one time in any class', async () => {
    const x = await member(t.db, 'LITB0002');
    await as(t.db, x, (d) => d.query(`select public.join_class('LITA0001')`));
    const near = await t.ask(t.a1, 'Only for this class');
    const wide = await t.ask(t.a1, 'For the whole college', { reach: 'college' });
    const count = async (q) => { const r = await t.get(t.a1, q.id); return [r.question.same_doubt, r.answers[0].helped]; };
    for (const q of [near, wide]) {
      const a = await t.answer(t.a2, q.id);
      await t.same(x, q.id);
      await t.helped(x, a.id);
    }
    expect(await count(near)).toEqual([0, 0]);
    expect(await count(wide)).toEqual([1, 1]);
    await t.db.query(`update public.class_members set joined_at = now() - interval '73 hours' where user_id = $1`, [x]);
    expect(await count(near)).toEqual([1, 1]);

    await t.db.query(`update public.profiles set status = 'suspended' where id = $1`, [x]);
    for (const q of [near, wide]) expect(await count(q)).toEqual([0, 0]);
  });

  it('one person is one vote, and can take it back', async () => {
    await t.helped(t.a1, a1.id);
    await t.helped(t.a1, a1.id);
    expect((await answers()).find((a) => a.id === a1.id)).toMatchObject({ helped: 1, helped_me: true });
    await t.helped(t.a1, a1.id, false);
    expect((await answers()).find((a) => a.id === a1.id)).toMatchObject({ helped: 0, helped_me: false });
  });

  it('nobody votes for their own answer or doubts their own question', async () => {
    await expect(t.helped(t.a2, a1.id)).rejects.toMatchObject({ code: 'PH222' });
    await expect(t.same(t.a1, q1.id)).rejects.toMatchObject({ code: 'PH221' });
  });

  it('votes from one person are capped', async () => {
    await t.db.query(`insert into private.rate_events (bucket, key, at) select 'question_vote', $1, now() from generate_series(1, 240)`, [t.b1]);
    const wide = await t.ask(t.a1, 'A question for the college', { reach: 'college' });
    await expect(t.same(t.b1, wide.id)).rejects.toMatchObject({ code: '54000' });
  });
});

describe('teacher checks', () => {
  let t, q1, a1, a2;
  beforeAll(async () => {
    t = await setup();
    q1 = await t.ask(t.a1, 'Which proof is expected?');
    a1 = await t.answer(t.a2, q1.id, 'Most helped');
    a2 = await t.answer(t.a3, q1.id, 'Checked');
    await t.helped(t.a1, a1.id);
  });

  it('refuses everybody today: students, a rep, a faculty member nobody verified, an admin', async () => {
    await t.db.query(`update public.class_members set role = 'faculty' where user_id = $1`, [t.fresh]);
    for (const u of [t.a1, U.ben, t.fresh]) await expect(t.check(u, a2.id)).rejects.toMatchObject({ code: 'PH223' });
    await expect(t.adm(`select public.check_answer($1, true)`, [a2.id])).rejects.toMatchObject({ code: 'PH223' });
    expect((await t.one('select count(*)::int as n from public.question_checks'))[0].n).toBe(0);
  });

  it('once a verified role exists, a checked answer leads and says so; a teacher outside the circle still cannot', async () => {
    await t.db.exec(`create or replace function private.is_verified_teacher(p_user uuid) returns boolean language sql stable security definer set search_path = ''
      as $$ select p_user in ('${t.fresh}', '${t.nce}') $$`);
    await expect(t.check(t.nce, a2.id)).rejects.toThrow(/no such question/);
    await t.check(t.fresh, a2.id);
    const r = await t.get(t.a1, q1.id);
    expect(r.answers.map((a) => a.id)).toEqual([a2.id, a1.id]);
    expect(r.question.checked).toBe(true);
    await t.check(t.fresh, a2.id, false);
    expect((await t.get(t.a1, q1.id)).question.checked).toBe(false);
  });
});

describe('an answer points only at a file its readers can open', () => {
  let t, own, college, syllabus;
  beforeAll(async () => {
    t = await setup();
    own = await t.ask(t.a1, 'Where is this in the notes?');
    college = await t.ask(t.a1, 'Where is this in the notes?', { reach: 'college' });
    syllabus = await t.ask(t.a1, 'Where is this in the notes?', { reach: 'syllabus' });
    await t.db.query(`update public.files set page_count = 12 where id = $1`, [F(1)]);
  });
  // F1 class LIT A, F2 college LIT, F3 syllabus, F4 class in another college, F5 public.
  it('follows the reach of the question', async () => {
    const ok = (id, f) => expect(t.answer(t.a2, id, 'It is here.', F(f)), `F${f}`).resolves.toMatchObject({ file: { id: F(f) } });
    const no = (id, f) => expect(t.answer(t.a2, id, 'It is here.', F(f)), `F${f}`).rejects.toMatchObject({ code: 'PH220' });
    for (const f of [1, 2, 3, 5]) await ok(own.id, f);
    await no(own.id, 4);
    for (const f of [2, 3, 5]) await ok(college.id, f);
    for (const f of [1, 4]) await no(college.id, f);
    for (const f of [3, 5]) await ok(syllabus.id, f);
    for (const f of [1, 2, 4]) await no(syllabus.id, f);
  });
  it('a file that does not exist gives the same refusal', async () => {
    await expect(t.answer(t.a2, own.id, 'It is here.', F(9))).rejects.toMatchObject({ code: 'PH220' });
  });
  it('keeps the page, and refuses one the file does not have', async () => {
    expect((await t.answer(t.a2, own.id, 'Page four.', F(1), 4)).file).toMatchObject({ id: F(1), page: 4, title: 'LIT A greedy notes' });
    await expect(t.answer(t.a2, own.id, 'Page 13.', F(1), 13)).rejects.toThrow(/no such page/);
    await expect(t.answer(t.a2, own.id, 'Page only.', null, 3)).rejects.toThrow(/needs a file/);
  });
  it('stops naming a file that was taken down', async () => {
    const q2 = await t.ask(t.a1, 'One more about the notes');
    await t.answer(t.a2, q2.id, 'Here.', F(3));
    await t.db.query(`update public.files set taken_down_at = now() where id = $1`, [F(3)]);
    expect((await t.get(t.a1, q2.id)).answers[0].file).toBeNull();
    await t.db.query(`update public.files set taken_down_at = null where id = $1`, [F(3)]);
  });
});

describe('Asked you', () => {
  let t;
  beforeAll(async () => {
    t = await setup();
    // Practice state and its consent are there, and must make no difference.
    for (const u of [t.a2, t.a3]) {
      await t.q(u, `insert into public.module_progress (user_id, node_id, state) values ($1, $2, 'solid')`, [u, M3]);
      await t.q(u, `insert into public.consents (user_id, kind, granted) values ($1, 'personalise', true)`, [u]);
    }
  });
  const mine = async (u) => (await t.forMe(u)).map((x) => [x.id, x.why]);

  it('a pick by name reaches that person only, and leaves when an answer helps', async () => {
    const x = await t.ask(t.a1, 'Can you explain the proof?', { pick: t.a3 });
    expect(await mine(t.a3)).toEqual([[x.id, 'asked']]);
    for (const u of [t.a1, t.a2, U.ana]) expect(await mine(u)).toEqual([]);
    // Nothing anyone else reads says that a3 was picked.
    expect(JSON.stringify([await t.get(t.a2, x.id), await t.list(t.a2)])).not.toContain(t.a3);
    expect((await t.q(t.a2, 'select * from public.question_picks')).rows).toEqual([]);

    const a = await t.answer(t.a2, x.id, 'I can try.');
    expect(await mine(t.a3)).toEqual([[x.id, 'asked']]); // answered, but it has not helped anyone yet
    await t.helped(t.a1, a.id);
    expect(await mine(t.a3)).toEqual([]);
  });

  it('leaves the list of the person who answered it', async () => {
    const x = await t.ask(t.a1, 'And the second proof?', { pick: t.a3 });
    await t.answer(t.a3, x.id, 'Like this.');
    expect(await mine(t.a3)).toEqual([]);
    await t.answer(t.a2, x.id, 'Or like this.');
  });

  it('nobody outside the class can be picked, nor yourself', async () => {
    for (const pick of [t.b1, t.a1, uid()]) await expect(t.ask(t.a1, 'Can you explain this?', { pick })).rejects.toThrow(/in your class by name/);
  });

  it('someone who blocked the asker is quietly not asked, and the asker cannot tell', async () => {
    const seen = async (pick) => {
      const x = await t.ask(t.a1, 'Will you answer me?', { pick });
      const picks = (await t.q(t.a1, 'select user_id, asked_by from public.question_picks where question_id = $1', [x.id])).rows;
      return { x, view: { ...x, id: 0, at: 0 }, picks };
    };
    const open = await seen(t.a2);
    await t.q(t.a3, `insert into public.chat_blocks (blocker_id, blocked_id) values ($1, $2)`, [t.a3, t.a1]);
    const { x, view, picks } = await seen(t.a3);
    expect(await mine(t.a3)).toEqual([]);
    expect(view).toEqual(open.view);
    expect(open.picks).toEqual([{ user_id: t.a2, asked_by: t.a1 }]);
    expect(picks).toEqual([{ user_id: t.a3, asked_by: t.a1 }]);
    await t.q(t.a1, 'select public.remove_question($1)', [open.x.id]);
    await t.q(t.a3, `delete from public.chat_blocks where blocker_id = $1`, [t.a3]);
    expect(await mine(t.a3)).toEqual([[x.id, 'asked']]); // the block is over: the request is there
    await t.q(t.a1, 'select public.remove_question($1)', [x.id]);
  });

  it('after 24 hours with no answer, a question reaches someone whose answer helped in the same module, topics included', async () => {
    const x = await t.ask(t.a1, 'Why is the heap needed?', { node: DIJKSTRA });
    await t.age(x.id, '25 hours');
    for (const u of [t.a2, t.a3]) expect(await mine(u)).toEqual([]); // solid in it by practice: not used

    const other = await t.ask(t.a1, 'What is the greedy choice?', { node: M3 });
    const a = await t.answer(t.a2, other.id, 'The closest one.');
    expect(await mine(t.a2)).toEqual([]); // it has not helped anyone
    await t.helped(t.fresh, a.id);
    expect(await mine(t.a2)).toEqual([]); // a vote that does not count yet
    await t.helped(t.a1, a.id);
    expect(await mine(t.a2)).toEqual([[x.id, 'answered']]);
    expect(await mine(t.a3)).toEqual([]);

    await t.age(x.id, '23 hours');
    expect(await mine(t.a2)).toEqual([]);
    await t.age(x.id, '25 hours');
    // Written nowhere, and told to nobody else.
    expect((await t.one('select count(*)::int as n from public.question_picks where question_id = $1', [x.id]))[0].n).toBe(0);
    for (const u of [t.a1, t.a3]) expect(JSON.stringify([await t.get(u, x.id), await t.list(u)])).not.toMatch(/"why"/);

    // Another module, or none, is not the same module.
    const none = await t.ask(t.a1, 'Not about any module');
    await t.age(none.id, '3 days');
    expect(await mine(t.a2)).toEqual([[x.id, 'answered']]);
    // Taking the helpful answer back ends it; so does an answer from someone else.
    const b = await t.answer(t.a3, other.id, 'It never looks back.');
    await t.helped(t.a1, b.id);
    expect(await mine(t.a3)).toEqual([[x.id, 'answered']]);
    await t.q(t.a2, 'select public.remove_answer($1)', [a.id]);
    expect(await mine(t.a2)).toEqual([]);
    await t.answer(t.a2, x.id, 'To find the closest one fast.');
    expect(await mine(t.a3)).toEqual([]);
  });

  it('is for the person\'s own class, however far the question reaches', async () => {
    const x = await t.ask(t.b1, 'Asked in the other class', { cls: C(2), node: M3, reach: 'syllabus' });
    await t.age(x.id, '3 days');
    for (const u of [t.a2, t.a3]) expect(await mine(u)).toEqual([]);
  });
});

describe('moderation', () => {
  let t;
  beforeAll(async () => { t = await setup(); });
  const strikes = async (u) => (await t.one('select count(*)::int as n from public.chat_strikes where user_id = $1', [u]))[0].n;
  const total = async () => (await t.one('select (select count(*) from public.class_questions)::int + (select count(*) from public.question_answers)::int as n'))[0].n;

  it('a clear hit is not posted; abuse is a strike, a link or a contact detail is not', async () => {
    const x = await t.ask(t.a1, 'What is a spanning tree?');
    const before = await total();
    expect(await t.ask(t.a2, 'Call me on 98470 12345 please')).toEqual({ blocked: 'contact' });
    expect(await t.ask(t.a2, 'Notes here', { body: 'see example.com/notes' })).toEqual({ blocked: 'link' });
    expect(await strikes(t.a2)).toBe(0);
    expect(await t.answer(t.a2, x.id, 'you idiot')).toEqual({ blocked: 'abuse' });
    expect(await strikes(t.a2)).toBe(1);
    expect(await total()).toBe(before);
  });

  it('coursework is not taken for a contact detail or a link: the table the browser check shares', async () => {
    const cases = JSON.parse(readFileSync(new URL('./question-screen-cases.json', import.meta.url), 'utf8'));
    const got = [];
    for (const c of cases) {
      const v = (await t.one('select private.screen_question($1, $2) as v', [c.text, c.codes ?? []]))[0].v;
      got.push({ text: c.text, expect: v === 'ok' ? 'ok' : v.startsWith('soft|') ? 'hold' : v.split('|')[1] });
    }
    expect(got).toEqual(cases.map(({ text, expect: e }) => ({ text, expect: e })));
  });

  it('posts an address, holds a doubtful one, knows the class\'s codes, and leaves chat as it was', async () => {
    expect(await t.ask(t.a3, 'Which subnet holds 192.168.100.130?')).toMatchObject({ held: false });
    const doubt = await t.ask(t.a3, 'Is this 98470 1.23.4.5?');
    expect(doubt.held).toBe(true);
    await t.q(t.a3, 'select public.remove_question($1)', [doubt.id]);
    expect(await t.ask(t.a3, 'What does KYS cover?')).toEqual({ blocked: 'abuse' });
    await t.db.query(`update public.courses set short_code = 'KYS' where id = $1`, [DAA]);
    expect(await t.ask(t.a3, 'What does KYS cover?')).toMatchObject({ held: false });
    await t.db.query(`update public.courses set short_code = 'DAA' where id = $1`, [DAA]);
    await t.db.query(`delete from public.chat_strikes where user_id = $1`, [t.a3]);
    expect((await t.one(`select private.chat_screen('Which subnet holds 192.168.100.130?', false) as a, private.chat_screen('socket.io', false) as b`))[0]).toEqual({ a: 'blocked|contact', b: 'blocked|link' });
  });

  it('three strikes mute posting here as they do in chat', async () => {
    const x = await t.ask(t.a1, 'What is a minimum cut?');
    for (let i = 0; i < 3; i++) await t.answer(t.nce, x.id, 'idiot').catch(() => {});
    expect(await strikes(t.nce)).toBe(0); // outside the class: refused before the text is looked at
    for (let i = 0; i < 2; i++) await t.answer(t.a2, x.id, 'idiot');
    await expect(t.answer(t.a2, x.id, 'A max flow equals it.')).rejects.toMatchObject({ code: 'PH203' });
    await expect(t.ask(t.a2, 'Can I still ask this?')).rejects.toMatchObject({ code: 'PH203' });
  });

  it('a borderline text waits for a moderator, seen by its author only', async () => {
    const x = await t.ask(t.a1, 'Can we meet up to solve this?', { pick: t.a3 });
    expect(x.held).toBe(true);
    expect((await t.get(t.a1, x.id)).question.held).toBe(true);
    expect(await t.get(t.a3, x.id)).toBeNull();
    expect(has(await t.list(t.a3), x.id)).toBe(false);
    expect(await t.forMe(t.a3)).toEqual([]);
    await expect(t.answer(t.a3, x.id)).rejects.toThrow(/no such question/);

    const row = (await t.adm(`select ref, kind, source, label, reasons from public.mod_queue() where label = 'A class question'`)).rows[0];
    expect(row).toMatchObject({ kind: 'chat', source: 'hold', reasons: ['borderline'] });
    const c = (await t.adm(`select public.mod_open_case('chat', $1) as v`, [row.ref])).rows[0].v;
    expect(c).toMatchObject({ title: 'A class question', body: 'Can we meet up to solve this?', state: 'pending', report_count: 0 });
    await t.adm(`select public.mod_act('chat', $1, 'allow')`, [row.ref]);
    expect((await t.get(t.a3, x.id)).question.held).toBe(false);
    expect((await t.forMe(t.a3)).map((y) => y.id)).toEqual([x.id]);
  });

  it('a held answer can be refused, with a strike', async () => {
    const x = await t.ask(t.a1, 'What does the lemma say?');
    const a = await t.answer(t.a3, x.id, 'Come over and I will show you.');
    expect(a.held).toBe(true);
    expect((await t.get(t.a1, x.id)).answers).toEqual([]);
    expect((await t.get(t.a1, x.id)).question.answers).toBe(0);
    const [{ id }] = await t.one(`select id from public.moderation_queue where answer_id = $1`, [a.id]);
    const c = (await t.adm(`select public.mod_open_case('chat', $1) as v`, [id])).rows[0].v;
    expect(c.title).toBe('An answer to: What does the lemma say?');
    await t.adm(`select public.mod_act('chat', $1, 'remove_strike')`, [id]);
    expect((await t.get(t.a3, x.id)).answers).toEqual([]);
    expect(await strikes(t.a3)).toBe(1);
  });

  it('a report reaches the console once per person, and never names who sent it', async () => {
    const x = await t.ask(t.a1, 'Buy my notes for this module', { reach: 'college' });
    await t.report(t.a3, { question: x.id }, 'spam');
    await t.report(t.a3, { question: x.id }, 'hate');
    await t.report(t.b1, { question: x.id }, 'They are selling something');
    const rows = await t.one(`select id, reasons from public.moderation_queue where question_id = $1`, [x.id]);
    expect(rows).toHaveLength(1);
    expect([...rows[0].reasons].sort()).toEqual(['other', 'spam']);
    const row = (await t.adm(`select report_count, source from public.mod_queue() where ref = $1`, [rows[0].id])).rows[0];
    expect(row).toEqual({ report_count: 2, source: 'report' });
    const c = (await t.adm(`select public.mod_open_case('chat', $1) as v`, [rows[0].id])).rows[0].v;
    expect(c.reports).toEqual([{ reason: 'spam', details: null }, { reason: 'other', details: 'They are selling something' }]);
    expect(JSON.stringify(c)).not.toContain(t.b1);
    expect(await t.get(t.a3, x.id)).not.toBeNull(); // two reports do not hide it
    await expect(t.report(t.a1, { question: x.id })).rejects.toThrow(/your own post/);
  });

  it('three established reporters hide it; new accounts do not; a dismissal brings it back and starts the count again', async () => {
    const x = await t.ask(t.a1, 'Is this one a problem?', { reach: 'college' });
    const more = [await member(t.db, 'LITB0002'), await member(t.db, 'LITB0002')];
    await t.report(t.a3, { question: x.id });
    await t.report(t.b1, { question: x.id });
    await t.report(t.fresh, { question: x.id });
    expect(await t.get(more[0], x.id)).not.toBeNull();
    await t.report(more[0], { question: x.id });
    expect(await t.get(more[1], x.id)).toBeNull();
    expect(has(await t.list(t.a3), x.id)).toBe(false);

    const [{ id }] = await t.one(`select id from public.moderation_queue where question_id = $1 and status = 'open'`, [x.id]);
    await t.adm(`select public.mod_act('chat', $1, 'dismiss')`, [id]);
    expect(await t.get(more[1], x.id)).not.toBeNull();
    await t.report(more[1], { question: x.id });
    expect(await t.get(t.a3, x.id)).not.toBeNull();
  });

  it('reports from suspended people, or from people new to the class, do not help hide a class post', async () => {
    const x = await t.ask(t.a1, 'Is this one a problem too?');
    const wide = await t.ask(t.a1, 'And this one, for the college?', { reach: 'college' });
    const off = await member(t.db, 'LITA0001');
    const moved = await member(t.db, 'LITB0002');
    await as(t.db, moved, (d) => d.query(`select public.join_class('LITA0001')`));
    const two = [t.a3, await member(t.db, 'LITA0001')];
    for (const q of [x, wide]) await t.report(off, { question: q.id });
    await t.db.query(`update public.profiles set status = 'suspended' where id = $1`, [off]);
    await t.report(moved, { question: x.id });
    for (const q of [x, wide]) for (const u of two) await t.report(u, { question: q.id });
    for (const q of [x, wide]) expect(await t.get(t.a1, q.id).then((r) => r && (r.question.id)), q.title).toBe(q.id);
    const hidden = async (q) => (await t.one('select hidden_at is not null as h from public.class_questions where id = $1', [q.id]))[0].h;
    expect([await hidden(x), await hidden(wide)]).toEqual([false, false]);
    const third = await member(t.db, 'LITA0001');
    for (const q of [x, wide]) await t.report(third, { question: q.id });
    expect([await hidden(x), await hidden(wide)]).toEqual([true, true]);
  });

  it('two first reports at once keep both reasons', async () => {
    const x = await t.ask(t.a1, 'Two people report this at once');
    // One connection cannot race: the other person's case is put in just before this one's.
    await t.db.exec(`create function private.test_race() returns trigger language plpgsql as $$ begin
        if pg_trigger_depth() = 1 then insert into public.moderation_queue (question_id, source, reasons) values (new.question_id, 'report', '{spam}'); end if;
        return new; end $$;
      create trigger test_race before insert on public.moderation_queue for each row execute function private.test_race();`);
    await t.report(t.a3, { question: x.id }, 'sexual');
    await t.db.exec('drop trigger test_race on public.moderation_queue; drop function private.test_race()');
    const rows = await t.one(`select reasons from public.moderation_queue where question_id = $1`, [x.id]);
    expect(rows.map((r) => [...r.reasons].sort())).toEqual([['sexual', 'spam']]);
    expect((await t.adm(`select severity from public.mod_queue() where 'sexual' = any(reasons)`)).rows).toEqual([{ severity: 3 }]);
  });

  it('a moderator can take down a reported answer', async () => {
    const x = await t.ask(t.a1, 'How is the bound found?');
    const a = await t.answer(t.fresh, x.id, 'Just copy it.');
    await t.report(t.a1, { answer: a.id }, 'off_topic');
    const [{ id }] = await t.one(`select id from public.moderation_queue where answer_id = $1`, [a.id]);
    await t.adm(`select public.mod_act('chat', $1, 'remove')`, [id]);
    expect((await t.get(t.a1, x.id)).answers).toEqual([]);
    expect((await t.one(`select action, target_user from public.mod_audit where case_ref = $1 and action <> 'view'`, [id]))[0]).toEqual({ action: 'remove', target_user: t.fresh });
  });

  it('a student cannot use the console, and a strikes case still refuses "remove"', async () => {
    await expect(t.q(t.a1, 'select * from public.mod_queue()')).rejects.toThrow(/admin only/);
    const [{ id }] = await t.one(`select id from public.moderation_queue where author_id = $1 and source = 'strikes' and status = 'open'`, [t.a2]);
    await expect(t.adm(`select public.mod_act('chat', $1, 'remove')`, [id])).rejects.toThrow(/about an account/);
  });
});

describe('limits and taking back', () => {
  let t;
  beforeAll(async () => { t = await setup(); });

  it('bounds the text', async () => {
    const x = await t.ask(t.a1, 'x'.repeat(200).replace(/x{5}/g, 'word '));
    await expect(t.ask(t.a1, 'Why?')).rejects.toThrow(/5 to 200/);
    await expect(t.ask(t.a1, 'a '.repeat(101) + 'b')).rejects.toThrow(/5 to 200/);
    await expect(t.ask(t.a1, 'A long one', { body: 'a '.repeat(2001) + 'b' })).rejects.toThrow(/4000/);
    await expect(t.answer(t.a2, x.id, '   ')).rejects.toThrow(/1 to 4000/);
    await expect(t.answer(t.a2, x.id, 'a '.repeat(2001) + 'b')).rejects.toThrow(/4000/);
  });
  it('refuses a module that is not there, or not in the subject', async () => {
    await expect(t.ask(t.a1, 'About nothing at all', { node: DAA })).rejects.toThrow(/no such module/);
    await expect(t.ask(t.a1, 'About two things', { node: M3, subject: ALG })).rejects.toThrow(/not in that subject/);
    await expect(t.ask(t.a1, 'About no subject', { subject: M3 })).rejects.toThrow(/no such subject/);
    await expect(t.ask(t.a1, 'For the whole world', { reach: 'world' })).rejects.toThrow(/unknown reach/);
  });
  it('15 questions an hour, 10 picks a day, 40 answers an hour', async () => {
    const x = await t.ask(t.a1, 'Something to answer');
    for (let i = 0; i < 15; i++) await t.ask(t.a2, `Question number ${i}`, i < 10 ? { pick: t.a3 } : {});
    await expect(t.ask(t.a2, 'One too many')).rejects.toMatchObject({ code: '54000' });
    await t.db.query(`delete from private.rate_events where bucket = 'question_ask'`);
    await expect(t.ask(t.a2, 'Pick number eleven', { pick: t.a3 })).rejects.toMatchObject({ code: '54000' });
    for (let i = 0; i < 40; i++) await t.answer(t.a3, x.id, `Answer ${i}`);
    await expect(t.answer(t.a3, x.id, 'One too many')).rejects.toMatchObject({ code: '54000' });
  });
  it('only the author takes a post back, and it leaves every screen', async () => {
    const x = await t.ask(t.a1, 'I will take this back');
    const a = await t.answer(t.b1, (await t.ask(t.a1, 'Open to the college', { reach: 'college' })).id, 'Mine to remove');
    await expect(t.q(t.a2, 'select public.remove_question($1)', [x.id])).rejects.toThrow(/no such question/);
    await expect(t.q(t.a1, 'select public.remove_answer($1)', [a.id])).rejects.toThrow(/no such answer/);
    await t.q(t.a1, 'select public.remove_question($1)', [x.id]);
    await t.q(t.b1, 'select public.remove_answer($1)', [a.id]);
    expect(await t.get(t.a1, x.id)).toBeNull();
    expect(has(await t.list(t.a1), x.id)).toBe(false);
  });
  it('taking back a held post closes its case', async () => {
    const x = await t.ask(t.a1, 'Shall we meet up for this?');
    await t.q(t.a1, 'select public.remove_question($1)', [x.id]);
    expect((await t.one(`select status from public.moderation_queue where question_id = $1`, [x.id]))[0].status).toBe('dismissed');
    expect(await t.get(t.a2, x.id)).toBeNull();
  });
});

describe('deleting an account, exporting, and running the migration again', () => {
  let t;
  beforeAll(async () => { t = await setup(); });

  it('posted text stays without a name; held and removed text, votes, picks and reports go', async () => {
    const x = await t.ask(t.a1, 'This one stays posted', { pick: t.a2 });
    const held = await t.ask(t.a1, 'Can we meet up for this?');
    const gone = await t.ask(t.a1, 'I took this one back');
    await t.q(t.a1, 'select public.remove_question($1)', [gone.id]);
    const other = await t.ask(t.a2, 'Asked by someone else');
    const a = await t.answer(t.a1, other.id, 'This answer stays');
    const b = await t.answer(t.a3, other.id, 'Someone else wrote this');
    await t.same(t.a1, other.id);
    await t.helped(t.a1, b.id);
    await t.report(t.a1, { answer: b.id });

    await t.db.query(`select public.erase_account_data($1, false)`, [t.a1]);
    for (const [table, col] of [['class_questions', 'author_id'], ['question_answers', 'author_id'], ['question_same_doubt', 'user_id'], ['question_helped', 'user_id'], ['question_picks', 'asked_by'], ['question_reports', 'reporter_id']]) {
      expect((await t.one(`select count(*)::int as n from public.${table} where ${col} = $1`, [t.a1]))[0].n, table).toBe(0);
    }
    const left = await t.get(t.a2, x.id);
    expect(left.question).toMatchObject({ title: 'This one stays posted', asked_by: null, mine: false });
    expect((await t.get(t.a2, other.id)).answers.find((y) => y.id === a.id)).toMatchObject({ body: 'This answer stays', by: null });
    expect(await t.one(`select id from public.class_questions where id = any($1)`, [[held.id, gone.id]])).toEqual([]);
    await t.db.query(`delete from auth.users where id = $1`, [t.a1]); // nothing of theirs stands in the way
    expect((await t.get(t.a2, x.id)).question.title).toBe('This one stays posted');
  });

  it('leaves nothing of theirs in the moderator queue, and no case that cannot be closed', async () => {
    const d = await setup();
    const cases = () => d.one(`select source, status, author_id, question_id, answer_id, snapshot from public.moderation_queue order by created_at, id`);
    const asker = d.a1;
    const other = await d.ask(d.a2, 'Asked by someone who stays');
    const heldQ = await d.ask(asker, 'Can we meet up for the lab?');
    const heldA = await d.answer(asker, other.id, 'Come over and I will show you.');
    const passed = await d.ask(asker, 'Can we meet up at the library?'); // held, then let out
    await d.adm(`select public.mod_act('chat', (select id from public.moderation_queue where question_id = $1), 'allow')`, [passed.id]);
    const kept = await d.ask(asker, 'Reported, and still posted');
    await d.report(d.a3, { question: kept.id });
    // Their question, taken back, with other people's answers under it: one reported, one held, one reported and closed.
    const back = await d.ask(asker, 'I will take this one back');
    const [a1, a2] = [await d.answer(d.a2, back.id, 'Reported answer'), await d.answer(d.a2, back.id, 'Meet up and I will explain.')];
    const a3 = await d.answer(d.a2, back.id, 'Reported and closed');
    await d.report(d.a3, { answer: a1.id });
    await d.report(d.a3, { answer: a3.id });
    await d.adm(`select public.mod_act('chat', (select id from public.moderation_queue where answer_id = $1), 'dismiss')`, [a3.id]);
    await d.report(d.a3, { question: back.id });
    await d.q(asker, 'select public.remove_question($1)', [back.id]);
    expect(await cases()).toHaveLength(8);

    await d.db.query(`select public.erase_account_data($1, false)`, [asker]);
    const left = await cases();
    expect(JSON.stringify(left)).not.toContain(asker);
    expect(JSON.stringify(left)).not.toMatch(/meet up|come over/i);
    // Open: only what is still posted. The rest is closed, not deleted: a report stays on record for its 180 days.
    expect(left.filter((c) => c.status === 'open').map((c) => c.question_id)).toEqual([kept.id]);
    expect(left.filter((c) => c.status !== 'open').map((c) => [c.source, c.status, c.snapshot.author_id])).toEqual(Array(3).fill(['report', 'dismissed', undefined]));
    expect(await d.one('select id from public.class_questions where id = $1', [heldQ.id])).toEqual([]);
    expect(await d.one('select id from public.question_answers where id = any($1)', [[heldA.id, a1.id, a2.id, a3.id]])).toEqual([]);
    expect((await d.get(d.a2, passed.id)).question.asked_by).toBeNull();

    // The one that is left can be opened and closed.
    const [{ ref }] = (await d.adm(`select ref from public.mod_queue() where kind = 'chat'`)).rows;
    await d.adm(`select public.mod_open_case('chat', $1)`, [ref]);
    await d.adm(`select public.mod_act('chat', $1, 'remove_strike')`, [ref]);
    expect(await d.get(d.a2, kept.id)).toBeNull();
    await d.db.query('delete from auth.users where id = $1', [asker]);
  });

  it('a class that is deleted takes its questions\' cases off the queue', async () => {
    const d = await setup();
    const x = await d.ask(d.a1, 'Reported in a class that goes');
    await d.report(d.a3, { question: x.id });
    await d.ask(d.a1, 'Can we meet up in that class?');
    await d.db.query('delete from public.class_questions where class_id = $1', [C(1)]);
    expect((await d.adm(`select ref from public.mod_queue() where kind = 'chat'`)).rows).toEqual([]);
  });

  it('the export reads the person\'s own rows from every question table', async () => {
    const x = await t.ask(t.a2, 'Mine to export', { pick: t.a3 });
    const mine = (u, table, col) => t.q(u, `select * from public.${table} where ${col} = $1`, [u]).then((r) => r.rows);
    expect((await mine(t.a2, 'class_questions', 'author_id')).map((r) => r.id)).toContain(x.id);
    expect(await mine(t.a2, 'question_picks', 'asked_by')).toHaveLength(1);
    expect(await mine(t.a3, 'question_picks', 'user_id')).toHaveLength(1);
  });

  it('old reports are cleared, and running it a second time changes nothing', async () => {
    const x = await t.ask(t.a2, 'Reported long ago');
    await t.report(t.a3, { question: x.id });
    await t.db.query(`update public.question_reports set created_at = now() - interval '200 days' where question_id = $1`, [x.id]);
    const left = async () => (await t.one(`select count(*)::int as n from public.question_reports where question_id = $1`, [x.id]))[0].n;
    await t.db.query('select private.chat_retention()');
    expect(await left()).toBe(1); // its case is still open
    await t.db.query(`update public.moderation_queue set status = 'dismissed', reviewed_at = now() where question_id = $1`, [x.id]);
    await t.db.query('select private.chat_retention()');
    expect(await left()).toBe(0);

    const m = migrationFiles().find((f) => f.name.endsWith('_class_questions.sql'));
    const sql = readFileSync(m.path, 'utf8');
    const wait = async () => (await t.one('show lock_timeout'))[0].lock_timeout;
    const usual = await wait();
    await t.db.exec(sql.replace(/^reset lock_timeout;$/m, ''));
    expect(await wait()).toBe('3s'); // it never queues for long in front of live writes
    await t.db.exec(sql);
    expect(await wait()).toBe(usual);
    expect((await t.get(t.a3, x.id)).question.title).toBe('Reported long ago');
  });
});

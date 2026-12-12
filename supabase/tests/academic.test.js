import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U } from './setup.js';

const KTU = '10000000-0000-4000-8000-000000000001';
const MITS = '20000000-0000-4000-8000-0000000000b1';
const DAA = '40000000-0000-4000-8000-000000000001';
const GREEDY = '50000000-0000-4000-8000-000000000001';
const DIJKSTRA = '70000000-0000-4000-8000-000000000001';
const DENIED = /permission denied/i;
const RLS = /row-level security|violates row-level/i;

let db;
beforeAll(async () => { db = await makeDb(); });
const q = (uid, sql, params = [], opts) => as(db, uid, (d) => d.query(sql, params), opts);
const NEW_TABLES = ['orgs', 'curricula', 'courses', 'requirement_groups', 'curriculum_courses', 'concepts',
  'concept_edges', 'syllabus_nodes', 'enrolments', 'proposals'];

describe('RLS on the new tables', () => {
  it('every new table has RLS on', async () => {
    const r = await db.query(`select relname from pg_class where relname = any($1) and relrowsecurity`, [NEW_TABLES]);
    expect(r.rows.length).toBe(NEW_TABLES.length);
  });

  const REFERENCE = ['orgs', 'curricula', 'courses', 'requirement_groups', 'curriculum_courses', 'concepts', 'concept_edges', 'syllabus_nodes'];
  it.each(REFERENCE)('%s is readable signed out and signed in', async (t) => {
    expect((await q(null, `select count(*)::int n from public.${t}`)).rows[0].n).toBeGreaterThanOrEqual(0);
    expect((await q(U.ana, `select count(*)::int n from public.${t}`)).rows[0].n).toBeGreaterThanOrEqual(0);
  });
  it.each(REFERENCE)('%s cannot be written by a signed-in user or anon', async (t) => {
    for (const uid of [U.ana, null]) {
      await expect(q(uid, `insert into public.${t} select * from public.${t} limit 1`)).rejects.toThrow(DENIED);
      await expect(q(uid, `delete from public.${t}`)).rejects.toThrow(DENIED);
    }
  });
  it('even an admin JWT cannot write reference data (service role only)', async () => {
    await expect(q(U.eli, `update public.orgs set name = 'x'`, [], { admin: true })).rejects.toThrow(DENIED);
  });
  it('draft curricula are hidden from users and visible to admins', async () => {
    const v = (await db.query(`select public.new_curriculum_version((select id from public.curricula where name = 'KTU B.Tech 2024'), '2025 draft') id`)).rows[0].id;
    expect((await q(U.ana, `select 1 from public.curricula where id = $1`, [v])).rows).toEqual([]);
    expect((await q(null, `select 1 from public.curricula where id = $1`, [v])).rows).toEqual([]);
    expect((await q(U.eli, `select 1 from public.curricula where id = $1`, [v], { admin: true })).rows.length).toBe(1);
  });
  it('the versioning helpers are not callable by users', async () => {
    await expect(q(U.ana, `select public.new_course_version($1)`, [DAA])).rejects.toThrow(DENIED);
  });
});

describe('backfill of the legacy KTU seed', () => {
  it('maps KTU and its colleges to orgs with the same ids', async () => {
    const r = await db.query(`select id, kind, parent_id from public.orgs where id in (select id from public.universities union select id from public.colleges)`);
    expect(r.rows.length).toBe(5);
    const lit = (await db.query(`select kind, parent_id from public.orgs where short = 'LIT'`)).rows[0];
    expect(lit).toEqual({ kind: 'college', parent_id: KTU });
  });
  it('creates the curriculum "KTU B.Tech 2024" with the 2024 scheme and label pack', async () => {
    const c = (await db.query(`select name, version_label, credit_scheme, status, label_pack, authority_org_id from public.curricula where name = 'KTU B.Tech 2024' and based_on_id is null`)).rows[0];
    expect(c).toMatchObject({ version_label: '2024 scheme', credit_scheme: 'ktu', status: 'published', authority_org_id: KTU });
    expect(c.label_pack.stage).toBe('Semester');
  });
  it('keeps the S5 CSE tree intact: course, placement, modules, topics, concept links', async () => {
    const course = (await db.query(`select code, short_code, title, credits from public.courses where id = $1`, [DAA])).rows[0];
    expect(course).toMatchObject({ code: 'PCCST502', short_code: 'DAA', title: 'Design and Analysis of Algorithms' });
    expect(Number(course.credits)).toBe(4);
    const place = (await db.query(`select stage from public.curriculum_courses cc join public.curricula c on c.id = cc.curriculum_id
      where c.name = 'KTU B.Tech 2024' and c.based_on_id is null and cc.course_id = $1`, [DAA])).rows;
    expect(place).toEqual([{ stage: 5 }]);
    const tree = (await db.query(`select id, parent_id, key, kind, title, concept_id from public.syllabus_nodes where course_id = $1 order by key`, [DAA])).rows;
    expect(tree.map((n) => n.key)).toEqual(['m3', 'm3/0-1-knapsack', 'm3/dijkstra']);
    expect(tree.find((n) => n.key === 'm3').id).toBe(GREEDY);
    const dij = tree.find((n) => n.id === DIJKSTRA);
    expect(dij).toMatchObject({ parent_id: GREEDY, kind: 'topic', title: 'Dijkstra', concept_id: '60000000-0000-4000-8000-000000000001' });
  });
  it('every legacy module and topic has a node with the same id (nothing lost)', async () => {
    const miss = await db.query(`select id from public.modules union all select id from public.topics except select id from public.syllabus_nodes`);
    expect(miss.rows).toEqual([]);
    const c = await db.query(`select (select count(*)::int from public.topic_keys) a, (select count(*)::int from public.concepts) b`);
    expect(c.rows[0].a).toBe(c.rows[0].b);
  });
  it('is idempotent', async () => {
    const before = (await db.query(`select count(*)::int n from public.syllabus_nodes`)).rows[0].n;
    await db.query(`select private.sync_legacy_to_academic()`);
    expect((await db.query(`select count(*)::int n from public.syllabus_nodes`)).rows[0].n).toBe(before);
  });
  it('MITS is a KTU college org, unconfirmed, with aliases, and has no class', async () => {
    const o = (await db.query(`select kind, parent_id, trust, aliases from public.orgs where id = $1`, [MITS])).rows[0];
    expect(o).toMatchObject({ kind: 'college', parent_id: KTU, trust: 'unconfirmed' });
    expect(o.aliases).toEqual(expect.arrayContaining(['MITS', 'MITS Puthencruz', 'Muthoot Institute of Technology and Science']));
    expect((await db.query(`select 1 from public.classes where college_id = $1`, [MITS])).rows).toEqual([]);
    expect((await db.query(`select 1 from public.colleges where short = 'MITS'`)).rows).toEqual([]);
  });
  it('legacy tables still answer as before', async () => {
    expect((await q(U.ana, `select count(*)::int n from public.subjects`)).rows[0].n).toBe(2);
  });
});

describe('versioning keeps syllabus_node keys', () => {
  it('a new course version copies the same keys with new ids and a predecessor', async () => {
    const v = (await db.query(`select public.new_course_version($1) id`, [DAA])).rows[0].id;
    const a = (await db.query(`select key, parent_id is null as root from public.syllabus_nodes where course_id = $1 order by key`, [DAA])).rows;
    const b = (await db.query(`select n.id, n.key, p.key as parent_key from public.syllabus_nodes n left join public.syllabus_nodes p on p.id = n.parent_id
      where n.course_id = $1 order by n.key`, [v])).rows;
    expect(b.map((n) => n.key)).toEqual(a.map((n) => n.key));
    expect(b.find((n) => n.key === 'm3/dijkstra').parent_key).toBe('m3');
    expect((await db.query(`select id from public.syllabus_nodes where course_id = $1 and id = $2`, [v, DIJKSTRA])).rows).toEqual([]);
    expect((await db.query(`select predecessor_id from public.courses where id = $1`, [v])).rows[0].predecessor_id).toBe(DAA);
  });
  it('a new curriculum version points at the old one, starts as draft, and keeps courses and groups', async () => {
    const old = (await db.query(`select id from public.curricula where name = 'KTU B.Tech 2024' and based_on_id is null`)).rows[0].id;
    const g = (await db.query(`insert into public.requirement_groups (curriculum_id, stage, name, rule, n) values ($1, 5, 'PE-2', 'pick_n', 1) returning id`, [old])).rows[0].id;
    await db.query(`update public.curriculum_courses set group_id = $1 where curriculum_id = $2 and course_id = $3`, [g, old, DAA]);
    const v = (await db.query(`select public.new_curriculum_version($1, '2026 revision') id`, [old])).rows[0].id;
    const c = (await db.query(`select based_on_id, status, version_label from public.curricula where id = $1`, [v])).rows[0];
    expect(c).toEqual({ based_on_id: old, status: 'draft', version_label: '2026 revision' });
    const cc = (await db.query(`select cc.course_id, cc.stage, rg.name, rg.id <> $2 as fresh from public.curriculum_courses cc
      left join public.requirement_groups rg on rg.id = cc.group_id where cc.curriculum_id = $1`, [v, g])).rows;
    expect(cc).toEqual([{ course_id: DAA, stage: 5, name: 'PE-2', fresh: true }]);
  });
  it('a node cannot take a parent from another course', async () => {
    await expect(db.query(`insert into public.syllabus_nodes (course_id, parent_id, key, title)
      values ('40000000-0000-4000-8000-000000000002', $1, 'x', 'x')`, [GREEDY])).rejects.toThrow(/foreign key/i);
  });
});

describe('trust ladder', () => {
  it('crowd trust needs two distinct confirmers', async () => {
    await expect(db.query(`insert into public.orgs (kind, name, trust, confirmed_by) values ('college', 'X', 'crowd', 1)`)).rejects.toThrow(/check/i);
    await db.query(`insert into public.orgs (kind, name, trust, confirmed_by) values ('college', 'X', 'crowd', 2)`);
  });
});

describe('enrolments', () => {
  it('a self-study enrolment with no org is valid', async () => {
    await q(U.ana, `insert into public.enrolments (user_id, course_id, role) values ($1, $2, 'self')`, [U.ana, DAA]);
    const r = await q(U.ana, `select org_id, role from public.enrolments where user_id = $1`, [U.ana]);
    expect(r.rows).toEqual([{ org_id: null, role: 'self' }]);
  });
  it('one learner can hold two curricula (major + minor) at the same org', async () => {
    const major = (await db.query(`select id from public.curricula where name = 'KTU B.Tech 2024' and based_on_id is null`)).rows[0].id;
    const minor = (await db.query(`insert into public.curricula (name, authority_org_id, status) values ('KTU Minor in Maths', $1, 'published') returning id`, [KTU])).rows[0].id;
    await q(U.ben, `insert into public.enrolments (user_id, org_id, curriculum_id, role) values ($1, $2, $3, 'primary')`, [U.ben, MITS, major]);
    await q(U.ben, `insert into public.enrolments (user_id, org_id, curriculum_id, role) values ($1, $2, $3, 'minor')`, [U.ben, MITS, minor]);
    const r = await q(U.ben, `select role from public.enrolments where user_id = $1 order by role`, [U.ben]);
    expect(r.rows.map((x) => x.role)).toEqual(['minor', 'primary']);
  });
  it('an empty enrolment (no org, curriculum or course) is rejected, and duplicates too', async () => {
    await expect(q(U.cai, `insert into public.enrolments (user_id, role) values ($1, 'self')`, [U.cai])).rejects.toThrow(/check/i);
    await q(U.cai, `insert into public.enrolments (user_id, course_id, role) values ($1, $2, 'self')`, [U.cai, DAA]);
    await expect(q(U.cai, `insert into public.enrolments (user_id, course_id, role) values ($1, $2, 'self')`, [U.cai, DAA])).rejects.toThrow(/duplicate|unique/i);
  });
  it('users see and touch only their own enrolments', async () => {
    expect((await q(U.dev, `select * from public.enrolments`)).rows).toEqual([]);
    await expect(q(U.dev, `insert into public.enrolments (user_id, course_id) values ($1, $2)`, [U.ana, DAA])).rejects.toThrow(RLS);
    const del = await q(U.dev, `delete from public.enrolments where user_id = $1 returning id`, [U.ana]);
    expect(del.rows).toEqual([]);
    expect((await q(null, `select 1 from public.enrolments`).catch((e) => e)).message).toMatch(DENIED);
  });
  it('is capped per user', async () => {
    for (let i = 0; i < 30; i++) {
      await db.query(`insert into public.enrolments (user_id, course_id, role) select $1, id, 'prep' from public.courses limit 0`, [U.gus]);
    }
    const mk = (n) => db.query(`insert into public.courses (title) values ('c' || $1) returning id`, [n]).then((r) => r.rows[0].id);
    let err;
    for (let i = 0; i < 31; i++) {
      const c = await mk(i);
      try { await q(U.gus, `insert into public.enrolments (user_id, course_id, role) values ($1, $2, 'self')`, [U.gus, c]); }
      catch (e) { err = e; break; }
    }
    expect(err?.message).toMatch(/too many enrolments/);
  });
});

describe('proposals', () => {
  const ins = (uid, kind = 'institution', payload = { name: 'Some College' }) =>
    q(uid, `insert into public.proposals (proposer_id, kind, payload) values ($1, $2, $3)`, [uid, kind, JSON.stringify(payload)]);

  it('a signed-in user proposes, reads only their own; status cannot be forged', async () => {
    await ins(U.ana);
    expect((await q(U.ana, `select status from public.proposals`)).rows).toEqual([{ status: 'pending' }]);
    expect((await q(U.dev, `select * from public.proposals`)).rows).toEqual([]);
    expect((await q(U.eli, `select * from public.proposals`, [], { admin: true })).rows.length).toBe(1);
    await expect(q(U.ana, `insert into public.proposals (proposer_id, kind, payload, status) values ($1, 'course', '{}', 'accepted')`, [U.ana])).rejects.toThrow(DENIED);
    // The column is grantable but the policy is admin-only: a user's own update touches zero rows.
    expect((await q(U.ana, `update public.proposals set status = 'accepted' returning id`)).rows).toEqual([]);
    expect((await q(U.ana, `select status from public.proposals`)).rows).toEqual([{ status: 'pending' }]);
  });
  it('cannot propose as someone else, and anon cannot propose', async () => {
    await expect(q(U.dev, `insert into public.proposals (proposer_id, kind, payload) values ($1, 'topic', '{}')`, [U.ana])).rejects.toThrow(RLS);
    await expect(q(null, `insert into public.proposals (proposer_id, kind, payload) values ($1, 'topic', '{}')`, [U.ana])).rejects.toThrow(DENIED);
  });
  it('an admin can resolve a proposal', async () => {
    const r = await q(U.eli, `update public.proposals set status = 'rejected' where proposer_id = $1 returning status`, [U.ana], { admin: true });
    expect(r.rows).toEqual([{ status: 'rejected' }]);
  });
  it('is rate limited to 10 per 24 hours', async () => {
    for (let i = 0; i < 10; i++) await ins(U.gus, 'course', { title: `c${i}` });
    await expect(ins(U.gus, 'course', { title: 'one too many' })).rejects.toThrow(/too many proposals/);
    await ins(U.dev); // another user is unaffected
  });
  it('rejects oversized and non-object payloads', async () => {
    await expect(ins(U.cai, 'topic', { big: 'x'.repeat(9000) })).rejects.toThrow(/check/i);
    await expect(q(U.cai, `insert into public.proposals (proposer_id, kind, payload) values ($1, 'topic', '[1]')`, [U.cai])).rejects.toThrow(/check/i);
  });
});

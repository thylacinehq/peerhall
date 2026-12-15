// Migration 20261215000030: KTU B.Tech 2024 CSE, semesters 1 to 8, generated from supabase/reference/ktu-cse-2024.
// Every expected number below is read from the term files, so the data and this test cannot drift apart.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { makeDb, as, U } from './setup.js';

const here = dirname(fileURLToPath(import.meta.url));
const ref = join(here, '..', 'reference', 'ktu-cse-2024');
const terms = Array.from({ length: 8 }, (_, i) => JSON.parse(readFileSync(join(ref, `s${i + 1}.json`), 'utf8')));
const n = async (db, sql, args) => (await db.query(`select count(*)::int as n from ${sql}`, args)).rows[0].n;
const CUR = `(select c.id from public.curricula c join public.programs p on p.id = c.program_id where p.code = 'CSE')`;

describe('KTU CSE S1 to S8 (production migration, no seed)', () => {
  let db;
  beforeAll(async () => { db = await makeDb({ seed: false }); });

  it('the migration on disk is the one the term files make', () => {
    const r = spawnSync(process.execPath, [join(ref, 'build-migration.mjs'), '--check'], { encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
  });

  it('places every course of every semester, with its modules and topics', async () => {
    for (const t of terms) {
      expect(await n(db, `public.curriculum_courses where curriculum_id = ${CUR} and stage = $1`, [t.stage]), `S${t.stage}`).toBe(t.courses.length);
      for (const c of t.courses) {
        const row = (await db.query(
          `select c.code, c.short_code, c.category, c.trust,
                  (select count(*)::int from public.syllabus_nodes m where m.course_id = c.id and m.parent_id is null) as modules,
                  (select count(*)::int from public.syllabus_nodes x where x.course_id = c.id and x.parent_id is not null) as topics
             from public.courses c join public.curriculum_courses cc on cc.course_id = c.id
            where cc.curriculum_id = ${CUR} and c.short_code = $1`, [c.short])).rows[0];
        expect(row, c.short).toMatchObject({ code: c.code, category: c.category, modules: c.modules.length, trust: c.unverified ? 'unconfirmed' : 'official' });
        expect(row.topics, c.short).toBe(c.modules.reduce((a, m) => a + m.topics.length, 0));
      }
    }
  });

  it('S6, the pilot term: four cores, a lab, a project and the ten-course PE-3 basket', async () => {
    const rows = (await db.query(
      `select c.short_code, cc.required, rg.name as grp, rg.n from public.curriculum_courses cc
         join public.courses c on c.id = cc.course_id left join public.requirement_groups rg on rg.id = cc.group_id
        where cc.curriculum_id = ${CUR} and cc.stage = 6 order by c.short_code`)).rows;
    expect(rows.filter((r) => r.required).map((r) => r.short_code)).toEqual(['ACS', 'CD', 'DTPD', 'FCS', 'MP', 'SL']);
    const pe3 = rows.filter((r) => r.grp === 'PE-3');
    expect(pe3).toHaveLength(10);
    expect(pe3.every((r) => !r.required && r.n === 1)).toBe(true);
  });

  it('electives are grouped, never required, and a group never spans two semesters', async () => {
    const groups = terms.flatMap((t) => t.groups.map((g) => ({ ...g, stage: t.stage })));
    expect(await n(db, `public.requirement_groups where curriculum_id = ${CUR}`)).toBe(groups.length);
    for (const g of groups) {
      const opts = terms[g.stage - 1].courses.filter((c) => c.group === g.name).length;
      expect(await n(db, `public.curriculum_courses cc join public.requirement_groups rg on rg.id = cc.group_id
        where rg.curriculum_id = ${CUR} and rg.stage = $1 and rg.name = $2 and cc.stage = $1 and not cc.required`, [g.stage, g.name]), `${g.stage} ${g.name}`).toBe(opts);
    }
    expect(await n(db, `public.curriculum_courses cc join public.requirement_groups rg on rg.id = cc.group_id where cc.stage <> rg.stage`)).toBe(0);
  });

  it('S5 keeps its five courses; Artificial Intelligence is now one PE-2 option', async () => {
    const ai = (await db.query(`select cc.required, rg.name from public.curriculum_courses cc join public.courses c on c.id = cc.course_id
      join public.requirement_groups rg on rg.id = cc.group_id where c.short_code = 'AI'`)).rows;
    expect(ai).toEqual([{ required: false, name: 'PE-2' }]);
    const core = (await db.query(`select c.short_code from public.curriculum_courses cc join public.courses c on c.id = cc.course_id
      where cc.stage = 5 and cc.required and c.category = 'core' order by 1`)).rows.map((r) => r.short_code);
    expect(core).toEqual(['CN', 'DAA', 'MC', 'ML']);
  });

  it('a student can record and change their own pick, and nobody else can read it', async () => {
    await db.query(`insert into auth.users (id) values ($1), ($2) on conflict do nothing`, [U.ana, U.cai]);
    const dl = (await db.query(`select id from public.courses where short_code = 'DL'`)).rows[0].id;
    const cur = (await db.query(`select ${CUR} as id`)).rows[0].id;
    await as(db, U.ana, (d) => d.query(`insert into public.enrolments (user_id, curriculum_id, course_id, stage) values ($1, $2, $3, 6)`, [U.ana, cur, dl]));
    expect((await as(db, U.ana, (d) => d.query(`select course_id from public.enrolments`))).rows).toEqual([{ course_id: dl }]);
    expect((await as(db, U.cai, (d) => d.query(`select course_id from public.enrolments`))).rows).toEqual([]);
    await as(db, U.ana, (d) => d.query(`delete from public.enrolments where course_id = $1`, [dl]));
    expect((await as(db, U.ana, (d) => d.query(`select course_id from public.enrolments`))).rows).toEqual([]);
  });

  it('is idempotent: running it again changes nothing', async () => {
    const sql = readFileSync(join(here, '..', 'migrations', '20261215000030_ktu_cse_2024_s1_to_s8.sql'), 'utf8');
    const count = async () => [await n(db, 'public.subjects'), await n(db, 'public.topics'), await n(db, 'public.syllabus_nodes'), await n(db, 'public.requirement_groups'), await n(db, 'public.curriculum_courses where not required')];
    const before = await count();
    await db.exec(sql);
    expect(await count()).toEqual(before);
  });
});

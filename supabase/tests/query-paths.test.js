import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb } from './setup.js';

let db;
beforeAll(async () => { db = await makeDb({ seed: false }); });

describe('query paths', () => {
  it('every foreign key in public has an index that starts with its columns', async () => {
    const r = await db.query(`
      select c.conrelid::regclass::text as tbl, c.conname
      from pg_constraint c
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace
        and not exists (
          select 1 from pg_index i
          where i.indrelid = c.conrelid and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] = c.conkey)`);
    expect(r.rows).toEqual([]);
  });

  it('no policy calls auth.uid(), auth.jwt() or auth.role() outside a (select ...)', async () => {
    const r = await db.query(`select tablename, policyname, qual, with_check from pg_policies where schemaname in ('public', 'storage')`);
    const bare = r.rows.filter((p) =>
      /auth\.(uid|jwt|role)\(\)/.test(`${p.qual} ${p.with_check}`.replace(/\(\s*select\s+auth\.(uid|jwt|role)\(\)( as \w+)?\s*\)/gi, '')));
    expect(bare.map((p) => `${p.tablename}.${p.policyname}`)).toEqual([]);
  });

  it('the syllabus loader has a partial index shaped like its query', async () => {
    const idx = await db.query(`select indexdef from pg_indexes where indexname = 'curricula_program_published_idx'`);
    expect(idx.rows[0].indexdef).toMatch(/\(program_id, effective_from DESC NULLS LAST\)/);
    expect(idx.rows[0].indexdef).toMatch(/WHERE \(status = 'published'::text\)/);
  });

  it('the library, circle and heatmap indexes exist', async () => {
    const r = await db.query(`select indexname from pg_indexes where schemaname = 'public' and indexname = any($1)`, [
      ['files_class_recent_idx', 'files_college_recent_idx', 'study_sessions_user_created_idx'],
    ]);
    expect(r.rows).toHaveLength(3);
  });
});

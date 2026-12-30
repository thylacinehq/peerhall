// Migration 20261217000300: update_file_tags, the uploader changing a file's kind after sending it.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U, C } from './setup.js';

describe('update_file_tags', () => {
  let db;
  const q = (user, sql, params = []) => as(db, user, (d) => d.query(sql, params));
  const tags = (user, file, form, role, language = null, scheme = null) =>
    q(user, `select public.update_file_tags($1, $2, $3, $4, $5)`, [file, form, role, language, scheme]);
  const row = async (file) => (await db.query(`select kind, form, role, language, scheme from public.files where id = $1`, [file])).rows[0];
  let f;

  beforeAll(async () => {
    db = await makeDb();
    await db.exec(`insert into public.class_members (class_id, user_id, role) values ('${C(1)}', '${U.ana}', 'student') on conflict do nothing`);
    f = (await q(U.ana, `insert into public.files (uploader_id, class_id, title, kind, form, role, language)
        values ($1, $2, 'DAA notes', 'notes', 'typed', 'notes', 'en') returning id`, [U.ana, C(1)])).rows[0].id;
  });

  it('the uploader changes the kind; kind follows the role and form, and the log records it', async () => {
    await tags(U.ana, f, null, 'paper');
    expect(await row(f)).toMatchObject({ kind: 'question_paper', form: 'typed', role: 'paper', language: 'en' });
    await tags(U.ana, f, 'slides', 'notes');
    expect(await row(f)).toMatchObject({ kind: 'slides', form: 'slides', role: 'notes' });
    await tags(U.ana, f, 'handwritten', 'lab');
    expect((await row(f)).kind).toBe('lab_manual');
    const ev = await q(U.ana, `select axis, old_value, new_value, source from public.tag_events where file_id = $1 and axis = 'role' order by created_at, id`, [f]);
    expect(ev.rows.map((x) => `${x.old_value}>${x.new_value}:${x.source}`)).toEqual(['null>notes:uploader', 'notes>paper:uploader', 'paper>notes:uploader', 'notes>lab:uploader']);
  });

  it('null leaves an axis as it is', async () => {
    await tags(U.ana, f, null, null, 'ml');
    expect(await row(f)).toMatchObject({ form: 'handwritten', role: 'lab', language: 'ml' });
  });

  it('refuses a value outside the lists', async () => {
    await expect(tags(U.ana, f, null, 'memes')).rejects.toThrow(/not a known tag value/);
    await expect(tags(U.ana, f, null, null, null, ' 2024')).rejects.toThrow(/not a known tag value/);
  });

  it('only the uploader, and only while a member of the class', async () => {
    await expect(tags(U.ben, f, null, 'notes')).rejects.toThrow(/not yours/);
    await expect(tags(U.gus, f, null, 'notes')).rejects.toThrow(/not yours/);
    await expect(q(null, `select public.update_file_tags($1, null, 'notes')`, [f])).rejects.toThrow(/permission denied/);
    await db.query(`delete from public.class_members where class_id = $1 and user_id = $2`, [C(1), U.ana]);
    await expect(tags(U.ana, f, null, 'notes')).rejects.toThrow(/not a member/);
    await db.query(`insert into public.class_members (class_id, user_id, role) values ($1, $2, 'student')`, [C(1), U.ana]);
  });

  it('is security definer with an empty search_path', async () => {
    const r = await db.query(`select prosecdef, proconfig from pg_proc where proname = 'update_file_tags'`);
    expect(r.rows[0].prosecdef).toBe(true);
    expect(r.rows[0].proconfig).toContain('search_path=""');
  });

  it('applies twice without error', async () => {
    const { readFileSync } = await import('node:fs');
    const { fileURLToPath } = await import('node:url');
    const sql = readFileSync(fileURLToPath(new URL('../migrations/20261217000300_update_file_tags.sql', import.meta.url)), 'utf8');
    await db.exec(sql);
    await tags(U.ana, f, null, 'notes');
    expect((await row(f)).role).toBe('notes');
  });
});

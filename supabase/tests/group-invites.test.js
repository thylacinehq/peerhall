// my_group_invites(): the invite card's data. Only the invitee sees it; it names the group and the inviter, never ids.
import { describe, it, expect, beforeAll } from 'vitest';
import { makeDb, as, U } from './setup.js';

const G = 'd0000000-0000-4000-8000-0000000000e1';

describe('my_group_invites', () => {
  let db;
  const q = (user, sql, params = []) => as(db, user, (d) => d.query(sql, params));
  beforeAll(async () => {
    db = await makeDb();
    await db.exec(`insert into public.conversations (id, kind, name, created_by) values ('${G}', 'group', 'Exam week', '${U.ana}');
      insert into public.conversation_members (conversation_id, user_id) values ('${G}', '${U.ana}')`);
    await q(U.ana, `select public.add_to_group($1, $2)`, [G, U.dev]);
  });
  it('the invitee sees the group name and who invited, without ids', async () => {
    const rows = (await q(U.dev, `select * from public.my_group_invites()`)).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].group_name).toBe('Exam week');
    expect(rows[0].conversation_id).toBe(G);
    expect(Object.keys(rows[0])).toEqual(['conversation_id', 'group_name', 'invited_by_name', 'created_at']);
    expect(rows[0].invited_by_name).toBeTruthy();
  });
  it('nobody else sees it, and it empties once accepted', async () => {
    expect((await q(U.gus, `select * from public.my_group_invites()`)).rows).toEqual([]);
    expect((await q(U.ana, `select * from public.my_group_invites()`)).rows).toEqual([]);
    await q(U.dev, `select public.accept_group_invite($1)`, [G]);
    expect((await q(U.dev, `select * from public.my_group_invites()`)).rows).toEqual([]);
  });
  it('anon cannot call it', async () => {
    await expect(q(null, `select * from public.my_group_invites()`)).rejects.toThrow(/permission denied/i);
  });
});

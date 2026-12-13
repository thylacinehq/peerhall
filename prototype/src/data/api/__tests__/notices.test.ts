import { describe, expect, it } from 'vitest';
import { createAuthApi } from '../auth';
import { createNoticesApi, postArgs, toItem } from '../notices';
import { noticeToCard } from '../../../ingest/notice';
import { IST_CTX } from '../../../ingest/dates';
import { fakeClient } from './fake-client';

const row = { id: 'i1', class_id: 'c1', kind: 'assignment', title: 'T', subject_id: null, due: '2026-12-20T00:00:00+05:30', all_day: true, date_state: 'inferred', seen_via: 2, flag_count: 0, created_at: 'x' };

describe('class notices over rpc', () => {
  it('maps a parsed card to post_or_merge arguments; an unconfirmed date is not checked', () => {
    const card = noticeToCard('Assignment 2 is due on 20 Dec 2026, submit in the lab.', '2026-12-10T09:00:00+05:30', { subjects: [], dates: IST_CTX });
    const a = postArgs('c1', card, 'chat');
    expect(a).toMatchObject({ p_class: 'c1', p_kind: 'assignment', p_source_kind: 'chat', p_due_checked: false, p_subject: null });
    expect(a.p_due).toBe(card.due!.start);
    expect(postArgs('c1', { ...card, dueConfirmed: true }).p_due_checked).toBe(true);
  });
  it('posts, and returns a card-shaped item with seenVia and dateState', async () => {
    const { client, rpcCalls } = fakeClient({}, { rpc: () => ({ data: row, error: null }) });
    const card = noticeToCard('Assignment 2 is due on 20 Dec 2026, submit in the lab.', '2026-12-10T09:00:00+05:30', { subjects: [], dates: IST_CTX });
    const item = await createNoticesApi(client).postOrMerge('c1', card);
    expect(rpcCalls[0].fn).toBe('post_or_merge');
    expect(item).toMatchObject({ id: 'i1', seenVia: 2, dateState: 'inferred', due: { allDay: true } });
    expect(toItem({ ...row, due: null } as never).due).toBeUndefined();
  });
  it('turns a rate limit into a sentence', async () => {
    const { client } = fakeClient({}, { rpc: () => ({ data: null, error: { message: 'raw', code: '54000' } }) });
    await expect(createNoticesApi(client).confirm('i1')).rejects.toThrow(/Too many tries/);
  });
});

describe('invites over rpc', () => {
  it('peekClass maps the one row, and a miss is null', async () => {
    const hit = fakeClient({}, { rpc: () => ({ data: [{ institution: 'PCE', programme: 'CSE', term_label: 'S5', group_name: 'B', member_count: '12' }], error: null }) });
    expect(await createAuthApi(hit.client).peekClass(' abc ')).toEqual({ institution: 'PCE', programme: 'CSE', termLabel: 'S5', group: 'B', members: 12 });
    expect(hit.rpcCalls).toEqual([{ fn: 'peek_class', args: { p_code: 'abc' } }]);
    const miss = fakeClient({}, { rpc: () => ({ data: [], error: null }) });
    expect(await createAuthApi(miss.client).peekClass('x')).toBeNull();
  });
  it('joinClass treats a null result as a wrong code, and explains the consent and suspension errors', async () => {
    const wrong = fakeClient({}, { rpc: () => ({ data: null, error: null }) });
    await expect(createAuthApi(wrong.client).joinClass('x')).rejects.toThrow(/does not match a class/);
    for (const [code, text] of [['PH001', /18 or older/], ['PH002', /suspended/]] as const) {
      const f = fakeClient({}, { rpc: () => ({ data: null, error: { message: 'raw', code } }) });
      await expect(createAuthApi(f.client).joinClass('x')).rejects.toThrow(text);
    }
  });
  it('createClass and rotateInviteCode call their rpcs', async () => {
    const f = fakeClient({}, { rpc: () => ({ data: 'new-id', error: null }) });
    const api = createAuthApi(f.client);
    expect(await api.createClass({ collegeId: 'col', programId: 'p', semester: 3, division: 'B' })).toBe('new-id');
    expect(await api.rotateInviteCode('c1')).toBe('new-id');
    expect(f.rpcCalls.map((c) => c.fn)).toEqual(['create_class', 'rotate_invite_code']);
  });
});

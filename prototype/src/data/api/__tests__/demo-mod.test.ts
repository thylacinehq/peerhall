import { beforeEach, describe, expect, it } from 'vitest';
import { demoAudit, demoMod, resetDemoMod } from '../demo-mod';
import { dueState, sortCases } from '../../../features/mod/queue-order';
import { createDemoAuth } from '../demo-auth';

const auth = createDemoAuth();

beforeEach(resetDemoMod);

describe('demo moderator console', () => {
  it('queues the seed cases without any message text, overdue takedown first', async () => {
    const q = sortCases(await demoMod.queue());
    expect(q.length).toBeGreaterThanOrEqual(6);
    expect(q[0]).toMatchObject({ kind: 'takedown', ref: 'td-1' });
    expect(new Date(q[0].dueAt!).getTime()).toBeLessThan(Date.now());
    expect(JSON.stringify(q)).not.toMatch(/useless idiot/);
  });
  it('opening a case shows its snapshot and logs the view', async () => {
    const d = await demoMod.open('chat', 'ch-1');
    expect(d.body).toMatch(/useless idiot/);
    expect(d.context).toHaveLength(3);
    expect(d.reportCount).toBe(3);
    expect(demoAudit()).toMatchObject([{ action: 'view', kind: 'chat', ref: 'ch-1' }]);
  });
  it('an action closes the case and is audited; a second action on it fails', async () => {
    await demoMod.act('chat', 'ch-2', 'allow');
    expect((await demoMod.queue()).some((c) => c.ref === 'ch-2')).toBe(false);
    expect(demoAudit().at(-1)).toMatchObject({ action: 'allow', ref: 'ch-2' });
    await expect(demoMod.act('chat', 'ch-2', 'remove')).rejects.toThrow(/no open case/);
  });
  it('suspend needs a note, and nothing changes without one', async () => {
    await expect(demoMod.act('chat', 'ch-1', 'suspend', '  ')).rejects.toThrow(/note is required/);
    expect((await demoMod.queue()).some((c) => c.ref === 'ch-1')).toBe(true);
    await demoMod.act('chat', 'ch-1', 'suspend', 'repeat harassment');
    expect(demoAudit().at(-1)).toMatchObject({ action: 'suspend', note: 'repeat harassment' });
  });
  it('hiding a takedown keeps it open, now hidden; a takedown refuses chat strikes', async () => {
    await demoMod.act('takedown', 'td-2', 'hide');
    const td = (await demoMod.queue()).find((c) => c.ref === 'td-2');
    expect(td?.hiddenAt).toBeTruthy();
    await expect(demoMod.act('takedown', 'td-2', 'remove_strike')).rejects.toThrow(/chat strikes/);
    expect(demoAudit().at(-1)).toMatchObject({ action: 'hide', kind: 'takedown', ref: 'td-2' });
  });
  it('keep down is only for an objection and needs a note', async () => {
    const ob = (await demoMod.queue()).find((c) => c.kind === 'objection');
    await expect(demoMod.act('objection', ob!.ref, 'keep_down', '  ')).rejects.toThrow(/note is required/);
    await expect(demoMod.act('takedown', 'td-2', 'keep_down', 'court order')).rejects.toThrow(/not for this case/);
    expect((await demoMod.queue()).some((c) => c.ref === ob!.ref)).toBe(true);
  });
  it('an objection past its wait can be restored, and then leaves the queue', async () => {
    const ob = (await demoMod.queue()).find((c) => c.kind === 'objection');
    expect(ob).toBeDefined();
    await demoMod.act('objection', ob!.ref, 'restore');
    expect((await demoMod.queue()).some((c) => c.kind === 'objection')).toBe(false);
  });
});

describe('demo grievances in the console', () => {
  it('queue the seed grievances without their text, the late one right after the longer-overdue takedown', async () => {
    const q = sortCases(await demoMod.queue());
    const g = q.filter((c) => c.kind === 'grievance');
    expect(g).toHaveLength(2);
    expect(JSON.stringify(g)).not.toMatch(/phone number/);
    // 30 hours old and unacknowledged: due at acknowledge-by, six hours ago, so overdue and first in the queue.
    const late = g.find((c) => !c.acknowledgedAt)!;
    expect(late.dueAt).toBe(late.ackDueAt);
    expect(dueState(late.dueAt!).state).toBe('overdue');
    // td-1 is 27 hours overdue, this one 6: soonest deadline first, so it comes second, ahead of every undated case.
    expect(q.map((c) => c.ref).slice(0, 2)).toEqual(['td-1', late.ref]);
    // The acknowledged one is due at resolve-by instead.
    const acked = g.find((c) => c.acknowledgedAt)!;
    expect(acked.dueAt).toBe(acked.resolveDueAt);
  });
  it('round trip: file from Help, open (audited), acknowledge, reply, resolve; the sender reads the reply', async () => {
    const id = (await auth.fileGrievance({ category: 'content', body: 'Someone posted my exam answers as theirs.' }))!;
    expect((await auth.myGrievances()).map((g) => g.id)).toEqual([id]);

    const d = await demoMod.open('grievance', id);
    expect(d).toMatchObject({ kind: 'grievance', category: 'content', body: 'Someone posted my exam answers as theirs.' });
    expect(demoAudit().at(-1)).toMatchObject({ action: 'view', kind: 'grievance', ref: id });

    await demoMod.act('grievance', id, 'acknowledge');
    let row = (await demoMod.queue()).find((c) => c.ref === id)!;
    expect(row.acknowledgedAt).toBeTruthy();
    expect(row.dueAt).toBe(row.resolveDueAt);
    expect((await auth.myGrievances())[0].status).toBe('acknowledged');

    await expect(demoMod.act('grievance', id, 'reply', '  ')).rejects.toThrow(/reply is required/);
    await expect(demoMod.act('grievance', id, 'resolve')).rejects.toThrow(/reply is required/);
    await expect(demoMod.act('grievance', id, 'remove')).rejects.toThrow(/not for this case/);
    await demoMod.act('grievance', id, 'reply', 'We are checking the page.');
    row = (await demoMod.queue()).find((c) => c.ref === id)!;
    expect(row.hasReply).toBe(true);

    await demoMod.act('grievance', id, 'resolve', 'Removed, and the file is credited to you.');
    expect((await demoMod.queue()).some((c) => c.ref === id)).toBe(false);
    await expect(demoMod.open('grievance', id)).rejects.toThrow(/no open case/);
    const mine = (await auth.myGrievances())[0];
    expect(mine).toMatchObject({ status: 'resolved', response: 'Removed, and the file is credited to you.' });
    expect(mine.resolvedAt).toBeTruthy();
    expect(demoAudit().filter((a) => a.ref === id).map((a) => a.action)).toEqual(['view', 'acknowledge', 'reply', 'resolve']);
  });
  it('the seeds are someone else\'s: My reports never shows them', async () => {
    expect(await auth.myGrievances()).toEqual([]);
  });
});

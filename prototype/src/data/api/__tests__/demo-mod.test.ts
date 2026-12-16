import { beforeEach, describe, expect, it } from 'vitest';
import { demoAudit, demoMod, resetDemoMod } from '../demo-mod';
import { sortCases } from '../../../features/mod/queue-order';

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

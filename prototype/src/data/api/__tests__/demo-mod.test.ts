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
});

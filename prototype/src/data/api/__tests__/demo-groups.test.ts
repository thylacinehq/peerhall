import { describe, expect, it } from 'vitest';
import { demoApi } from '../demo';
import { confirmersOf, createDemoGroups } from '../demo-groups';
import type { NoticeCard } from '../../../ingest/notice';

const card = (o: Partial<NoticeCard>) => ({ id: 'c1', seenVia: 1, ...o }) as NoticeCard;

describe('demo confirmers', () => {
  it('names the people behind a card and fills the rest as "A classmate"', () => {
    const r = confirmersOf(card({ seenVia: 3, seenBy: ['anu menon', 'ravi'] }));
    expect(r.map((p) => p.name)).toEqual(['Anu Menon', 'Ravi', 'A classmate']);
    expect(r.every((p) => p.counts && !p.newMember)).toBe(true);
  });
  it('fills unnamed viewers from the class, skipping names already shown', () => {
    const r = confirmersOf(card({ seenVia: 3, seenBy: ['fathima rasheed'] }), ['Fathima Rasheed', 'Arjun Das', 'Sneha Pillai']);
    expect(r.map((p) => p.name)).toEqual(['Fathima Rasheed', 'Arjun Das', 'Sneha Pillai']);
  });
  it('is empty for an unknown card, and the api reads the store', async () => {
    expect(confirmersOf(undefined)).toEqual([]);
    expect(await demoApi.notices.confirmers('nope')).toEqual([]);
  });
});

describe('demo groups', () => {
  const make = () => createDemoGroups([{ id: 'a', name: 'Anu' }, { id: 'b', name: 'Ben' }], [{ id: 'g1', groupName: 'G', invitedBy: 'Anu', at: 't' }, { id: 'g2', groupName: 'H', invitedBy: 'Ben', at: 't' }]).groups;
  it('accept and decline remove the invite', async () => {
    const g = make();
    expect(await g.invites()).toHaveLength(2);
    await g.accept('g1');
    await g.decline('g2');
    expect(await g.invites()).toEqual([]);
  });
  it('adds a classmate straight in and stops offering them for that group', async () => {
    const g = make();
    expect(await g.add('g1', 'a')).toBe('added');
    expect((await g.classmates('g1')).map((c) => c.id)).toEqual(['b']);
    expect((await g.classmates('g2')).map((c) => c.id)).toEqual(['a', 'b']);
    await expect(g.add('g1', 'zzz')).rejects.toThrow();
  });
  it('the demo api starts with one invite', async () => {
    expect((await demoApi.groups.invites()).length).toBeGreaterThan(0);
  });
});

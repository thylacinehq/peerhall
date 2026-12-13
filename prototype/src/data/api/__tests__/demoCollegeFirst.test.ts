import { describe, expect, it } from 'vitest';
import { createDemoClasses } from '../demo-classes';

const make = (email?: string) => createDemoClasses(null, () => {}, () => email);

describe('demo college-first search', () => {
  it('finds a college by its short name and says which university it reports to', async () => {
    const hits = await make().searchColleges('mits');
    expect(hits).toHaveLength(1);
    expect(hits[0].university.short).toBe('KTU');
  });
  it('needs two letters', async () => {
    expect(await make().searchColleges('m')).toEqual([]);
  });
  it('guesses the college from the sign-in email domain, subdomains included', async () => {
    expect((await make('a@mgits.ac.in').collegeForMyEmail())?.name).toMatch(/^Muthoot/);
    expect((await make('a@cs.mgits.ac.in').collegeForMyEmail())?.name).toMatch(/^Muthoot/);
  });
  it('no guess for ordinary mail, look-alikes or nobody', async () => {
    for (const e of ['a@example.com', 'a@notmgits.ac.in', undefined]) expect(await make(e).collegeForMyEmail()).toBeNull();
  });
});

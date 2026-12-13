import { describe, expect, it } from 'vitest';
import { createDemoClasses } from '../demo-classes';
import type { StorageLike } from '../../../features/auth/onboarding';

const mem = (): StorageLike => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

describe('demo classes', () => {
  it('lists KTU first with its real name and real programmes, and a fictional board that says Term', async () => {
    const c = createDemoClasses(mem(), () => {});
    const u = await c.universities('');
    expect(u[0].short).toBe('KTU');
    expect(u[0].name).toBe('APJ Abdul Kalam Technological University');
    expect((await c.universities('kerala')).map((x) => x.short)).toEqual(['KTU']);
    const progs = await c.programmes(u[0].id);
    expect(progs.map((p) => p.name)).toContain('B.Tech Computer Science and Engineering');
    expect((await c.stageInfo(progs[0].id)).label).toBe('Semester');
    const other = u.find((x) => x.short !== 'KTU')!;
    expect((await c.stageInfo((await c.programmes(other.id))[0].id)).label).toBe('Term');
  });
  it('offers MITS marked unconfirmed and the Periyar demo college, with KTU region defaults', async () => {
    const c = createDemoClasses(mem(), () => {});
    const ktu = (await c.universities('KTU'))[0];
    const cols = await c.colleges(ktu.id, '');
    expect(cols.find((x) => /Muthoot/.test(x.name))).toMatchObject({ confirmed: false, timezone: 'Asia/Kolkata', dateOrder: 'dmy' });
    expect(cols.find((x) => /Periyar/.test(x.name))?.confirmed).toBe(true);
  });
  it('a proposed college works at once, unconfirmed, and is not duplicated', async () => {
    const st = mem();
    const c = createDemoClasses(st, () => {});
    const ktu = (await c.universities('KTU'))[0];
    const a = await c.proposeCollege({ universityId: ktu.id, name: '  New  Hills College ', city: 'Hilltown' });
    expect(a).toMatchObject({ name: 'New Hills College', confirmed: false });
    expect((await c.proposeCollege({ universityId: ktu.id, name: 'new hills college' })).id).toBe(a.id);
    expect((await c.colleges(ktu.id, 'hills')).map((x) => x.id)).toEqual([a.id]);
  });
  it('detects a duplicate, creates once, hands back a code, and reveals nothing on a repeat', async () => {
    let joined = 0;
    const c = createDemoClasses(mem(), () => joined++);
    const ktu = (await c.universities('KTU'))[0];
    const programId = (await c.programmes(ktu.id))[0].id;
    const mits = (await c.colleges(ktu.id, 'muthoot'))[0].id;
    const a = { collegeId: mits, programId, stage: 3, division: 'A' };
    expect(await c.classExists(a)).toBe(false);
    const made = await c.createClass(a);
    expect(made.code).toMatch(/^[0-9a-f]{10}$/);
    expect(joined).toBe(1);
    expect(await c.classExists(a)).toBe(true);
    await expect(c.createClass(a)).rejects.toThrow(/already exists/);
    expect(c.peek(made.code.toUpperCase())).toMatchObject({ termLabel: 'Semester 3', groupName: 'Division A' });
    expect(c.classIdForCode(made.code)).toBe(made.classId);
    expect(c.peek('nope')).toBeNull();
  });
  it('the demo class exists already, so asking to join it works, and a miss returns null', async () => {
    const c = createDemoClasses(mem(), () => {});
    const ktu = (await c.universities('KTU'))[0];
    const periyar = (await c.colleges(ktu.id, 'periyar'))[0].id;
    const cse = (await c.programmes(ktu.id))[0].id;
    const dup = { collegeId: periyar, programId: cse, stage: 5, division: 'B' };
    expect(await c.classExists(dup)).toBe(true);
    expect(await c.requestToJoin({ ...dup, stage: 6 })).toBeNull();
    const id = await c.requestToJoin(dup);
    expect(id).toBeTruthy();
    expect(await c.requestToJoin(dup)).toBe(id);
    expect(await c.myRequestStatus()).toBe('pending');
  });
});

// Decision 2026-12-14 (upload sharing defaults and notice-and-takedown): the pure rules, the demo store, the copy, and
// that the app's numbers are the ones the migration enforces.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  COPYRIGHT_HIDE_HOURS, HOUR_MS, ORIGINS, REPEAT_INFRINGER_LIMIT, RESTORE_WAIT_DAYS, canUpload, canWiden, ccByAllowed, copyrightStrikes, defaultShare,
  dueDates, isBlockedHash, laneOf, nextDue, removalState, restoreFrom, sanitizeLegal, shareFor, statusOf, type Removal, type Takedown,
} from '../legal-rules';
import { useLegal } from '../legal';
import { removalWords } from '../../features/legal/removal-copy';
import { originNote, reachLine, sentLine, stageLine, topicCount, wideLabel } from '../../features/legal/share-copy';

const SHA = 'ab'.repeat(32);
const at = (d: number, h = 9) => new Date(2026, 11, d, h, 0).toISOString();

describe('who made this: defaults', () => {
  it('has the four answers, in the order of the mock', () => {
    expect(ORIGINS.map((o) => o.id)).toEqual(['own', 'teacher', 'past_paper', 'book']);
  });
  it('own notes, teacher slides and past papers start syllabus-wide', () => {
    for (const o of ['own', 'teacher', 'past_paper'] as const) {
      expect(defaultShare(o)).toBe('ktu');
      expect(canWiden(o)).toBe(true);
      expect(shareFor(o, 'class')).toBe('class');
      expect(shareFor(o, 'ktu')).toBe('ktu');
    }
  });
  it('a book or website starts in the class and cannot be widened', () => {
    expect(defaultShare('book')).toBe('class');
    expect(canWiden('book')).toBe(false);
    expect(shareFor('book', 'ktu')).toBe('class');
  });
  it('only own notes can carry CC BY', () => {
    expect(ORIGINS.filter((o) => ccByAllowed(o.id)).map((o) => o.id)).toEqual(['own']);
    expect(ccByAllowed(null)).toBe(false);
  });
});

describe('the step copy', () => {
  const reach = { classMembers: 61, syllabusStudents: 312, label: 'KTU' };
  it('names the syllabus from the data and counts when it can', () => {
    expect(wideLabel(reach)).toBe('Everyone on KTU');
    expect(reachLine('ktu', reach)).toBe(`${(312).toLocaleString()} students on KTU can find this.`);
    expect(reachLine('class', reach)).toBe('Only your class can find this: 61 people.');
  });
  it('falls back to plain words when nothing is known, and never names a university itself', () => {
    expect(wideLabel(null)).toBe('Everyone on your syllabus');
    expect(reachLine('ktu', null)).toBe('Everyone on your syllabus who signs in can find this.');
    expect(reachLine('ktu', { classMembers: null, syllabusStudents: null, label: 'ESU' })).toBe('Everyone on ESU who signs in can find this.');
    expect(reachLine('class', null)).toBe('Only your class can find this.');
    for (const line of [wideLabel(null), reachLine('ktu', null), reachLine('class', null), originNote('teacher'), originNote('book')]) {
      expect(line).not.toMatch(/KTU|semester/i);
    }
  });
  it('credits the teacher and explains the book rule', () => {
    expect(originNote('teacher')).toMatch(/teacher gets the credit.*can ask us to remove it/);
    expect(originNote('book')).toMatch(/stay in your class/);
    expect(originNote('own')).toBeNull();
    expect(originNote('past_paper')).toBeNull();
  });
  it('counts distinct topics, not pages', () => {
    expect(topicCount([{ module: 'M1', topic: 'a' }, { module: 'M1', topic: 'a' }, { module: 'M2', topic: 'a' }, { module: null, topic: null }])).toBe(2);
  });
  it('the done line follows the circle', () => {
    expect(sentLine('ktu', reach, true)).toMatch(/^Everyone on KTU can find it now/);
    expect(sentLine('class', reach, true)).toMatch(/^Your class can see it now/);
    expect(sentLine('ktu', reach, false)).toBe('');
  });
});

describe('the 36-hour copyright lane', () => {
  const copyright: Takedown = { id: 'TD', target: 'DAA notes', link: '/notes/up-1', reason: 'copyright', details: '', contact: 'a@b.in', receivedAt: at(10) };

  it('a copyright report naming a file is in the lane; without a file, or for another reason, it is not', () => {
    expect(laneOf(copyright)).toBe('copyright');
    expect(laneOf({ ...copyright, link: undefined })).toBe('general');
    expect(laneOf({ ...copyright, reason: 'offensive' })).toBe('general');
  });

  it('hide by is 36 hours after receipt; general reports have no hide date', () => {
    expect(COPYRIGHT_HIDE_HOURS).toBe(36);
    const d = dueDates(copyright.receivedAt, 'copyright');
    expect(new Date(d.hideBy!).getTime() - new Date(copyright.receivedAt).getTime()).toBe(36 * HOUR_MS);
    expect(dueDates(copyright.receivedAt).hideBy).toBeUndefined();
  });

  it('the open step is hide until hidden, then resolve; late once 36 hours pass', () => {
    expect(nextDue(copyright, new Date(2026, 11, 11, 20, 59))).toMatchObject({ step: 'hide', overdue: false });
    expect(nextDue(copyright, new Date(2026, 11, 11, 21, 1))).toMatchObject({ step: 'hide', overdue: true });
    const hidden = { ...copyright, hiddenAt: at(11), acknowledgedAt: at(11) };
    expect(statusOf(hidden)).toBe('hidden');
    expect(nextDue(hidden, new Date(2026, 11, 12))).toMatchObject({ step: 'resolve', overdue: false });
    expect(nextDue({ ...hidden, resolvedAt: at(12) })).toBeNull();
  });

  it('general reports keep 24 hours to acknowledge and 7 days to resolve', () => {
    const g = { ...copyright, reason: 'offensive' as const };
    expect(nextDue(g, new Date(2026, 11, 11, 8))).toMatchObject({ step: 'acknowledge', overdue: false });
    expect(nextDue(g, new Date(2026, 11, 11, 10))).toMatchObject({ step: 'acknowledge', overdue: true });
  });
});

describe('removals: hash block, strikes, objection, restore', () => {
  const r = (extra: Partial<Removal> = {}): Removal => ({ id: 'r', title: 't', lane: 'copyright', removedAt: at(1), sha256: SHA, ...extra });

  it('a removed hash is blocked until the removal is restored', () => {
    expect(isBlockedHash(SHA, [r()])).toBe(true);
    expect(isBlockedHash(SHA, [r({ restoredAt: at(30) })])).toBe(false);
    expect(isBlockedHash('cd'.repeat(32), [r()])).toBe(false);
    expect(isBlockedHash(undefined, [r({ sha256: undefined })])).toBe(false);
  });

  it(`${REPEAT_INFRINGER_LIMIT} standing copyright removals turn uploads off; general and restored ones do not count`, () => {
    expect(REPEAT_INFRINGER_LIMIT).toBe(3);
    const two = [r(), r(), r({ lane: 'general' }), r({ restoredAt: at(5) })];
    expect(copyrightStrikes(two)).toBe(2);
    expect(canUpload(copyrightStrikes(two))).toBe(true);
    expect(canUpload(copyrightStrikes([...two, r()]))).toBe(false);
  });

  it('restore opens 21 days after the objection', () => {
    expect(RESTORE_WAIT_DAYS).toBe(21);
    expect(removalState(r())).toBe('removed');
    expect(restoreFrom(r())).toBeNull();
    const o = r({ objectedAt: at(2), objection: 'mine' });
    expect(new Date(restoreFrom(o)!)).toEqual(new Date(2026, 11, 23, 9, 0));
    expect(removalState(o, new Date(2026, 11, 23, 8))).toBe('objected');
    expect(removalState(o, new Date(2026, 11, 23, 9))).toBe('restorable');
    expect(removalState({ ...o, restoredAt: at(24) })).toBe('restored');
  });

  it('a file a moderator kept down is closed: never objected or restorable, still blocked and still a strike', () => {
    const k = r({ objectedAt: at(2), objection: 'mine', keptDownAt: at(5) });
    expect(removalState(k, new Date(2026, 11, 3))).toBe('kept_down');
    expect(removalState(k, new Date(2027, 1, 1))).toBe('kept_down');
    expect(isBlockedHash(SHA, [k])).toBe(true);
    expect(copyrightStrikes([k])).toBe(1);
    expect(sanitizeLegal({ removals: [k] }).removals[0].keptDownAt).toBe(at(5));
    expect(sanitizeLegal({ removals: [{ ...k, keptDownAt: 'junk' }] }).removals[0].keptDownAt).toBeUndefined();
    const words = removalWords[removalState(k, new Date(2027, 1, 1))](k);
    expect(words).toContain('keep the file down');
    expect(words).not.toMatch(/comes back|put the file back|court order/);
  });

  it('survives a round trip through localStorage, dropping junk', () => {
    const good = r({ objectedAt: at(2), objection: 'mine', fileId: 'up-1' });
    const out = sanitizeLegal({ removals: [good, { id: 'x' }, { id: 'y', removedAt: at(1), sha256: 'nothex' }, null] }).removals;
    expect(out).toEqual([good, { id: 'y', title: '', lane: 'general', removedAt: at(1) }]);
  });
});

describe('the demo store plays the grievance officer', () => {
  beforeEach(() => useLegal.getState().wipe());

  it('a copyright report about a file is hidden first, then upheld with the hash recorded', () => {
    const id = useLegal.getState().fileTakedown({ target: 'Scan', link: '/notes/up-7', reason: 'copyright', details: '', contact: 'a@b.in' });
    useLegal.getState().advance(id, { sha256: SHA, title: 'scan.pdf' });
    expect(useLegal.getState().takedowns[0].hiddenAt).toBeTruthy();
    expect(useLegal.getState().removals).toHaveLength(0);
    useLegal.getState().advance(id, { sha256: SHA, title: 'scan.pdf' });
    const [rm] = useLegal.getState().removals;
    expect(rm).toMatchObject({ fileId: 'up-7', title: 'scan.pdf', lane: 'copyright', sha256: SHA });
    expect(isBlockedHash(SHA, useLegal.getState().removals)).toBe(true);
  });

  it('objection once, then restore lifts the block', () => {
    const id = useLegal.getState().fileTakedown({ target: 'Scan', link: '/notes/up-7', reason: 'copyright', details: '', contact: 'a@b.in' });
    for (let i = 0; i < 2; i++) useLegal.getState().advance(id, { sha256: SHA });
    const rid = useLegal.getState().removals[0].id;
    useLegal.getState().restore(rid);
    expect(useLegal.getState().removals[0].restoredAt).toBeUndefined();
    useLegal.getState().object(rid, 'I wrote these myself');
    useLegal.getState().object(rid, 'second try');
    expect(useLegal.getState().removals[0].objection).toBe('I wrote these myself');
    useLegal.getState().restore(rid);
    expect(isBlockedHash(SHA, useLegal.getState().removals)).toBe(false);
  });

  it('a general report about no file records no removal', () => {
    const id = useLegal.getState().fileTakedown({ target: 'Something', reason: 'other', details: '', contact: 'a@b.in' });
    for (let i = 0; i < 3; i++) useLegal.getState().advance(id);
    expect(useLegal.getState().takedowns[0].resolvedAt).toBeTruthy();
    expect(useLegal.getState().removals).toHaveLength(0);
  });

  it('the upload log keeps the answer and the tick', () => {
    useLegal.getState().logShare('n.pdf', false, { fileId: 'up-1', origin: 'teacher', share: 'ktu', attested: true });
    expect(sanitizeLegal({ shares: useLegal.getState().shares }).shares[0]).toMatchObject({ origin: 'teacher', share: 'ktu', attested: true, fileId: 'up-1' });
  });
});

// A variable module name keeps tsc from needing Node typings (as in src/__tests__/reduced-motion.test.ts).
const fsName = 'node:fs';
async function migration() {
  const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (u: URL, e: string) => string };
  return fs.readFileSync(new URL('../../../../supabase/migrations/20261214001200_upload_origin_and_copyright_lane.sql', import.meta.url), 'utf8');
}

describe('the app and the migration agree', () => {
  it('36 hours, 21 days, 3 strikes, and the four origins', async () => {
    const sql = await migration();
    expect(sql).toContain(`interval '${COPYRIGHT_HIDE_HOURS} hours'`);
    expect(sql).toContain(`select interval '${RESTORE_WAIT_DAYS} days'`);
    expect(sql).toMatch(new RegExp(`repeat_infringer_limit\\(\\) returns int\\s+language sql immutable set search_path = '' as \\$\\$ select ${REPEAT_INFRINGER_LIMIT} \\$\\$`));
    expect(sql).toContain(`origin in (${ORIGINS.map((o) => `'${o.id}'`).join(', ')})`);
  });
});

describe('stageLine: a file that looks like another stage', () => {
  it('names the stage and the subject in one line', () => {
    expect(stageLine('Machine Learning')).toBe('This looks like Machine Learning, from another term. Keep it?');
  });
});

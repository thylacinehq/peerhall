// The who-sees-what audit (2026-12-14): takedown lanes, who shared a file, the removed-file notice, the grievance
// officer constant, and the numbers the app and migration 20261214001310 must agree on.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ACT_HOURS, COPYRIGHT_HIDE_HOURS, GOVERNMENT_ACT_HOURS, HOUR_MS, REASONS, URGENT_HIDE_HOURS, URGENT_REASONS, dueDates, hidesAtOnce, laneOf, nextDue,
  sanitizeLegal, type Takedown,
} from '../legal-rules';
import { useLegal } from '../legal';
import { A_CLASSMATE, demoOrigin, demoUploaderShown, uploaderShown } from '../uploader';
import { GRIEVANCE, GRIEVANCE_PENDING } from '../grievance';
import { FACTS, LEGAL_COMPLETE } from '../../features/legal/LegalDoc';
import { demoApi } from '../api/demo';
import { peopleById } from '../store';
import { ME } from '../seed';
import { files as seedFiles } from '../seed-notes';

const at = '2026-12-14T10:00:00.000Z';
const base: Takedown = { id: 'TD-1', target: 'x', reason: 'other', details: '', contact: 'a@b.co', receivedAt: at };

describe('takedown lanes', () => {
  it('urgent for intimate images, impersonation and "about me"; government for orders; copyright only with a file', () => {
    expect([...URGENT_REASONS]).toEqual(['intimate', 'impersonation', 'personal']);
    for (const reason of URGENT_REASONS) {
      expect(laneOf({ reason, link: '/notes/f' })).toBe('urgent');
      expect(laneOf({ reason })).toBe('urgent');
    }
    expect(laneOf({ reason: 'government' })).toBe('government');
    expect(laneOf({ reason: 'copyright', link: '/notes/f' })).toBe('copyright');
    expect(laneOf({ reason: 'copyright' })).toBe('general');
    expect(laneOf({ reason: 'offensive', link: '/notes/f' })).toBe('general');
  });

  it('every reason the form offers has a lane', () => {
    for (const r of REASONS) expect(['general', 'copyright', 'urgent', 'government']).toContain(laneOf({ reason: r.id, link: '/notes/f' }));
  });

  it('act-by: 2 hours urgent, 3 government, 36 copyright, none for general', () => {
    expect(ACT_HOURS).toEqual({ copyright: 36, urgent: 2, government: 3 });
    for (const lane of ['urgent', 'government', 'copyright'] as const) {
      const d = dueDates(at, lane);
      expect(new Date(d.hideBy!).getTime() - new Date(at).getTime()).toBe(ACT_HOURS[lane] * HOUR_MS);
    }
    expect(dueDates(at, 'general').hideBy).toBeUndefined();
  });

  it('only a signed-in urgent report that names a file hides it at once; copyright and signed-out reports never do', () => {
    expect(hidesAtOnce({ reason: 'intimate', link: '/notes/f' }, true)).toBe(true);
    expect(hidesAtOnce({ reason: 'intimate', link: '/notes/f' }, false)).toBe(false);
    expect(hidesAtOnce({ reason: 'intimate' }, true)).toBe(false);
    expect(hidesAtOnce({ reason: 'copyright', link: '/notes/f' }, true)).toBe(false);
    expect(hidesAtOnce({ reason: 'government', link: '/notes/f' }, true)).toBe(false);
  });

  it('the open step: hide when a file is named, act when none is, late after the act-by time', () => {
    const urgent = { ...base, reason: 'impersonation' as const, link: '/notes/f' };
    expect(nextDue(urgent, new Date(at))?.step).toBe('hide');
    expect(nextDue({ ...urgent, link: undefined }, new Date(at))?.step).toBe('act');
    expect(nextDue({ ...base, reason: 'government' }, new Date(Date.parse(at) + 4 * HOUR_MS))).toMatchObject({ step: 'act', overdue: true });
    expect(nextDue({ ...urgent, hiddenAt: at }, new Date(at))?.step).toBe('resolve');
  });

  it('a stored removal keeps its lane', () => {
    const removals = sanitizeLegal({ removals: [{ id: 'r', title: 't', lane: 'urgent', removedAt: at }, { id: 's', title: 't', lane: 'bogus', removedAt: at }] }).removals;
    expect(removals.map((r) => r.lane)).toEqual(['urgent', 'general']);
  });
});

describe('the demo report log behaves like the server', () => {
  beforeEach(() => useLegal.setState({ takedowns: [], removals: [] }));

  it('a signed-in urgent report about a file is hidden as it is filed; the same report signed out is not', () => {
    const t = { target: 'x', link: '/notes/r-cn-m3', reason: 'personal' as const, details: '', contact: 'a@b.co' };
    useLegal.getState().fileTakedown(t);
    useLegal.getState().fileTakedown(t, { signedIn: false });
    const [out, inn] = useLegal.getState().takedowns;
    expect(inn.hiddenAt).toBeDefined();
    expect(out.hiddenAt).toBeUndefined();
  });

  it('a copyright report is hidden only by the next step, never by filing', () => {
    useLegal.getState().fileTakedown({ target: 'x', link: '/notes/r-cn-m3', reason: 'copyright', details: '', contact: 'a@b.co' });
    expect(useLegal.getState().takedowns[0].hiddenAt).toBeUndefined();
  });

  it('a hidden or removed file is gone from the library and its link says it was removed', async () => {
    expect(await demoApi.notes.removed('r-cn-m3')).toBe(false);
    useLegal.getState().fileTakedown({ target: 'x', link: '/notes/r-cn-m3', reason: 'intimate', details: '', contact: 'a@b.co' });
    expect(await demoApi.notes.removed('r-cn-m3')).toBe(true);
    expect(await demoApi.notes.get('r-cn-m3')).toBeUndefined();
    expect((await demoApi.notes.list('ktu')).files.some((f) => f.file.id === 'r-cn-m3')).toBe(false);
  });

  it('filePublic lands in the log with the email as the contact, and hides nothing', async () => {
    await demoApi.takedowns.filePublic({ name: 'N', email: 'n@x.co', target: 't', link: '/notes/r-cn-m3', reason: 'intimate', details: '' });
    expect(useLegal.getState().takedowns[0]).toMatchObject({ contact: 'n@x.co', reason: 'intimate' });
    expect(useLegal.getState().takedowns[0].hiddenAt).toBeUndefined();
  });
});

describe('who shared a file', () => {
  it('the uploader and admins always; others only for their own class, never for a teacher\'s file or a past paper', () => {
    expect(uploaderShown({ origin: 'teacher', sameClass: false, mine: true })).toBe(true);
    expect(uploaderShown({ origin: 'past_paper', sameClass: false, mine: false, admin: true })).toBe(true);
    expect(uploaderShown({ origin: 'own', sameClass: true, mine: false })).toBe(true);
    expect(uploaderShown({ origin: null, sameClass: true, mine: false })).toBe(true);
    expect(uploaderShown({ origin: 'book', sameClass: true, mine: false })).toBe(true);
    expect(uploaderShown({ origin: 'teacher', sameClass: true, mine: false })).toBe(false);
    expect(uploaderShown({ origin: 'past_paper', sameClass: true, mine: false })).toBe(false);
    expect(uploaderShown({ origin: 'own', sameClass: false, mine: false })).toBe(false);
  });

  it('the demo reads faculty uploads as a teacher\'s and question papers as past papers', () => {
    expect(demoOrigin({ kind: 'question-paper' }, { role: 'student' })).toBe('past_paper');
    expect(demoOrigin({ kind: 'slides' }, { role: 'faculty' })).toBe('teacher');
    expect(demoOrigin({ kind: 'notes' }, { role: 'student' })).toBe('own');
  });

  it('demo: a classmate\'s notes name them; a teacher\'s slides and another college\'s notes do not', async () => {
    const me = peopleById.get(ME);
    const byId = (id: string) => seedFiles.find((f) => f.id === id)!;
    expect(demoUploaderShown(byId('r-daa-greedy'), peopleById.get('u-fathima'), me)).toBe(true);
    expect(demoUploaderShown(byId('r-cn-m3'), peopleById.get('u-meera'), me)).toBe(false);
    expect(demoUploaderShown(byId('r-ml-svm'), peopleById.get('u-sanjay'), me)).toBe(false);
    expect((await demoApi.notes.get('r-daa-greedy'))?.uploader).toBe('Fathima Rasheed');
    const teacher = await demoApi.notes.get('r-cn-m3');
    expect(teacher?.uploader).toBeUndefined();
    expect(teacher?.data.file.uploaderId).toBe('');
    const list = await demoApi.notes.list('ktu');
    expect(Object.values(list.people)).not.toContain('Prof. Meera Krishnan');
    expect(Object.values(list.people)).toContain('Fathima Rasheed');
    expect(A_CLASSMATE).toBe('a classmate');
  });
});

describe('the grievance officer', () => {
  it('is one constant, still unnamed, the legal facts read it, and the pages stay Draft', () => {
    expect(GRIEVANCE).toEqual({ name: null, email: null });
    expect(FACTS.officerName).toBe(GRIEVANCE.name);
    expect(FACTS.officerEmail).toBe(GRIEVANCE.email);
    expect(LEGAL_COMPLETE).toBe(false);
    expect(GRIEVANCE_PENDING).toBe('being appointed');
  });
  it('only GrievanceContact shows the officer, and no page renders an officer Fact', async () => {
    const fs = (await import(/* @vite-ignore */ 'node:' + 'fs')) as { readFileSync: (u: URL, e: string) => string };
    const read = (f: string) => fs.readFileSync(new URL(`../../features/${f}`, import.meta.url), 'utf8');
    for (const f of ['legal/LegalDoc.tsx', 'legal/HelpPage.tsx', 'legal/TakedownPage.tsx', 'legal/PrivacyPage.tsx', 'legal/TermsPage.tsx', 'me/MePage.tsx', 'me/MeScreens.tsx']) {
      expect(read(f)).not.toMatch(/<Fact of="officer/);
    }
    for (const f of ['legal/HelpPage.tsx', 'legal/TakedownPage.tsx', 'me/MeScreens.tsx']) expect(read(f)).toContain('<GrievanceContact');
  });
});

// A variable module name keeps tsc from needing Node typings (as in upload-takedown.test.ts).
const fsName = 'node:fs';
async function sql(name: string) {
  const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (u: URL, e: string) => string };
  return fs.readFileSync(new URL(`../../../../supabase/migrations/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
}

describe('the app and migration 20261214001310 agree', () => {
  it('2 hours urgent, 3 hours government, 36 hours copyright, and the same urgent reasons', async () => {
    const s = await sql('20261214001310_takedown_lanes_and_public_reports.sql');
    expect(s).toContain(`urgent_hide_hours() returns interval\nlanguage sql immutable set search_path = '' as $$ select interval '${URGENT_HIDE_HOURS} hours' $$`);
    expect(s).toContain(`government_act_hours() returns interval\nlanguage sql immutable set search_path = '' as $$ select interval '${GOVERNMENT_ACT_HOURS} hours' $$`);
    expect(s).toContain(`interval '${COPYRIGHT_HIDE_HOURS} hours'`);
    expect(s).toContain(`v_head in (${URGENT_REASONS.map((r) => `'${r}'`).join(', ')})`);
  });

  it('the report-public function accepts exactly the reasons the form offers', async () => {
    const fn = await sql('../functions/report-public/logic.ts');
    expect(fn).toContain(`REASON_IDS = [${REASONS.map((r) => `'${r.id}'`).join(', ')}] as const`);
  });
});

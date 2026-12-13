import { describe, expect, it } from 'vitest';
import {
  DRAFT_KEY, classLabel, clearDraft, codeFromMessage, draftSummary, foundInMessage, groupCode, isNightHour, lastChecked, loadDraft, progressFor, requestedBody, saveDraft, slipLine, slipRows,
  type StartDraft, type WizardStep,
} from '../joinSteps';
import type { StorageLike } from '../onboarding';

const mem = (): StorageLike & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

describe('codeFromMessage', () => {
  it.each([
    ['join our class on peerhall https://peerhall.app/j/a1b2c3d4 pls', 'a1b2c3d4'],
    ['https://x.github.io/peerhall/j/DEMO1234?utm=wa', 'DEMO1234'],
    ['DEMO1234', 'DEMO1234'],
    ['  demo1234  ', 'demo1234'],
    ['the code is 4f9a2b7c1d, see you at 9pm', '4f9a2b7c1d'],
    ['Code: AB12-CD34.', 'AB12-CD34'],
    ['A1B2 C3D4', 'A1B2C3D4'],
  ])('%s -> %s', (text, code) => expect(codeFromMessage(text)).toBe(code));

  it('returns nothing when no word looks like a code', () => {
    expect(codeFromMessage('hey can someone send the link')).toBe('');
    expect(codeFromMessage('')).toBe('');
  });

  it('knows when the paste held more than the code', () => {
    expect(foundInMessage('join https://p/j/a1b2c3d4', 'a1b2c3d4')).toBe(true);
    expect(foundInMessage('a1b2c3d4', 'a1b2c3d4')).toBe(false);
    expect(foundInMessage('nothing', '')).toBe(false);
  });

  it('reads a code back in groups of four', () => {
    expect(groupCode('a1b2c3d4')).toBe('A1B2 C3D4');
    expect(groupCode('4f9a2b7c1d')).toBe('4F9A 2B7C 1D');
    expect(groupCode('ab12')).toBe('AB12');
  });
});

describe('progressFor', () => {
  it('keeps the strip on detours with a sub-label', () => {
    expect(progressFor('college')).toEqual({ at: 1, note: '' });
    for (const s of ['univ', 'addcollege', 'proposed'] as WizardStep[]) expect(progressFor(s)).toEqual({ at: 1, note: 'Adding your college' });
    expect(progressFor('prog', true)).toEqual({ at: 2, note: 'Adding your programme' });
    expect(progressFor('nosyllabus').at).toBe(3);
    expect(progressFor('division').at).toBe(4);
    expect(progressFor('review')).toEqual({ at: 5, note: '' });
    expect(progressFor('dup')).toEqual({ at: 5, note: 'Your class may exist' });
    expect(progressFor('requested')).toEqual({ at: 5, note: 'Your class may exist' });
  });
});

describe('the class slip', () => {
  it('fills in as answers arrive and uses the curriculum word', () => {
    const empty = slipRows({ college: null, prog: null, info: null, stage: 0, division: '' });
    expect(empty.map((r) => r.k)).toEqual(['College', 'Programme', 'Year or term', 'Division']);
    expect(empty.every((r) => r.v === null)).toBe(true);
    const full = slipRows({ college: { name: 'Periyar College' }, prog: { name: 'B.Tech CSE' }, info: { label: 'Term' }, stage: 5, division: 'B' });
    expect(full[2]).toEqual({ k: 'Term', v: 'Term 5', step: 'stage' });
    expect(slipLine(full)).toBe('Periyar College · B.Tech CSE · Term 5 · B');
    expect(slipLine(slipRows({ college: { name: 'Periyar College' }, prog: null, info: { label: 'Term' }, stage: 0, division: '' }))).toBe('Periyar College');
  });
});

describe('the start draft', () => {
  const college = { id: 'c1', name: 'Periyar College', confirmed: true };
  const univ = { id: 'u1', name: 'Uni', short: 'U' };
  const prog = { id: 'p1', name: 'B.Tech CSE', code: 'CSE' };
  const info = { label: 'Semester', count: 8 };
  const full: StartDraft = { step: 'division', univ, college, prog, info, stage: 5, division: 'b' };

  it('round-trips through session storage', () => {
    const st = mem();
    saveDraft(full, st);
    expect(loadDraft(st)).toEqual(full);
    clearDraft(st);
    expect(loadDraft(st)).toBeNull();
  });

  it('saves nothing before a college is picked', () => {
    const st = mem();
    saveDraft({ ...full, college: null }, st);
    expect(st.m.has(DRAFT_KEY)).toBe(false);
  });

  it('never reopens past what was answered, and sends detours home', () => {
    const st = mem();
    saveDraft({ ...full, step: 'review', prog: null }, st);
    expect(loadDraft(st)?.step).toBe('prog');
    saveDraft({ ...full, step: 'review' }, st);
    expect(loadDraft(st)?.step).toBe('review');
    saveDraft({ ...full, step: 'dup' }, st);
    expect(loadDraft(st)?.step).toBe('division');
    saveDraft({ ...full, step: 'division', stage: 99 }, st);
    expect(loadDraft(st)).toMatchObject({ step: 'stage', stage: 0 });
  });

  it('drops a broken draft', () => {
    const st = mem();
    st.setItem(DRAFT_KEY, '{nope');
    expect(loadDraft(st)).toBeNull();
    st.setItem(DRAFT_KEY, JSON.stringify({ step: 'prog' }));
    expect(loadDraft(st)).toBeNull();
    expect(loadDraft(null)).toBeNull();
  });

  it('sums up for the pick-up banner', () => {
    expect(draftSummary(full)).toBe('Periyar College, B.Tech CSE');
    expect(draftSummary({ college, prog: null })).toBe('Periyar College');
  });
});

describe('the waiting room', () => {
  it('knows the night on the device clock', () => {
    const at = (h: number) => new Date(2026, 11, 14, h, 30);
    expect([22, 23, 0, 4, 5, 6, 12].map((h) => isNightHour(at(h)))).toEqual([false, true, true, true, false, false, false]);
    expect(requestedBody(true)).toMatch(/morning/);
    expect(requestedBody(false)).not.toMatch(/morning/);
  });

  it('says when it last checked', () => {
    const now = 1_000_000;
    expect(lastChecked(now - 2000, now, 'en')).toBe('Last checked just now');
    expect(lastChecked(now - 8000, now, 'en')).toBe('Last checked 8 seconds ago');
    expect(lastChecked(now - 125_000, now, 'en')).toBe('Last checked 2 minutes ago');
  });
});

describe('classLabel', () => {
  it('names the class for Home without the college', () => {
    const rows = slipRows({ college: { name: 'Muthoot Institute' }, prog: { name: 'B.Tech CSE' }, info: { label: 'Semester' }, stage: 3, division: 'A' });
    expect(classLabel(rows)).toBe('B.Tech CSE, Semester 3, Division A');
    expect(classLabel(slipRows({ college: { name: 'X' }, prog: null, info: null, stage: 0, division: '' }))).toBe('');
  });
});

import { describe, expect, it } from 'vitest';
import {
  ageDays, dailySuggestion, freshRecord, loadRecord, markDid, markSeen, parseRecord, reconcile, restart, revealKey,
  saveRecord, setShowAll, suggestionModules, unseen, visible, visibleIds, type Content,
} from '../reveal';

const T0 = new Date('2026-12-14T09:00:00Z');
const at = (days: number) => new Date(T0.getTime() + days * 86400000);
const full: Content = {
  files: 3, notices: 4, deadlines: 3, exam: true, timetable: true, askedYou: 2, circleLive: 2,
  noteModule: { id: 'daa-m3', label: 'DAA Module 3' }, practiceModule: { id: 'daa-m3', label: 'DAA Module 3' },
};
const empty: Content = { files: 0, notices: 0, deadlines: 0, exam: false, timetable: false, askedYou: 0, circleLive: 0 };

describe('visible', () => {
  it('day one of a full class: three tabs, subjects and what is coming up, nothing that needs practice', () => {
    const v = visible(freshRecord(T0, T0.toISOString()), { ...full, askedYou: 0, circleLive: 0 }, T0);
    expect(Object.entries(v.tabs).filter(([, on]) => on).map(([k]) => k)).toEqual(['today', 'notes', 'classroom']);
    expect(v.tiles.subjects && v.tiles.comingUp).toBe(true);
    expect([v.tiles.ready, v.tiles.guide, v.tiles.focus, v.tiles.goal, v.tiles.statReady, v.tiles.statStudied, v.tiles.circle, v.tiles.asked]).toEqual(Array(8).fill(false));
  });
  it('an empty class shows only Home and Class, the way to the subjects', () => {
    const v = visible(freshRecord(T0), empty, T0);
    expect(Object.entries(v.tabs).filter(([, on]) => on).map(([id]) => id).sort()).toEqual(['classroom', 'today']);
    expect(v.tiles.comingUp || v.tiles.today || v.tiles.statExam).toBe(false);
  });
  it('tiles follow content: asked you, timetable, exam', () => {
    const v = visible(freshRecord(T0), { ...empty, askedYou: 1, timetable: true, exam: true }, T0);
    expect([v.tiles.asked, v.tiles.today, v.tiles.statExam]).toEqual([true, true, true]);
  });
  it('first practice opens readiness, guide, focus, goal, Review-side numbers and the Notebook tab', () => {
    const r = markDid(freshRecord(T0), 'practiced', T0);
    const v = visible(r, full, T0);
    expect([v.tiles.ready, v.tiles.guide, v.tiles.focus, v.tiles.goal, v.tiles.statReady, v.tabs.me, v.tiles.subjects]).toEqual([true, true, true, true, true, true, false]);
  });
  it('once the Notebook (or Messages, or Help) has been opened, its tab stays before day 4', () => {
    const r = markDid(freshRecord(T0), 'openedNotebook', T0);
    expect(visible(freshRecord(T0), full, at(1)).tabs.me).toBe(false);
    expect(visible(r, full, at(1)).tabs.me).toBe(true);
  });
  it('time opens Search on day 3 and Notebook on day 4', () => {
    const r = freshRecord(T0);
    expect(visible(r, full, at(1)).tabs.search).toBe(false);
    expect(visible(r, full, at(2)).tabs.search).toBe(true);
    expect(visible(r, full, at(2)).tabs.me).toBe(false);
    expect(visible(r, full, at(3)).tabs.me).toBe(true);
  });
  it('the tab you are on never hides', () => {
    expect(visible(freshRecord(T0), empty, T0, 'me').tabs.me).toBe(true);
  });
  it('show everything and older accounts see it all', () => {
    for (const r of [setShowAll(freshRecord(T0), true), freshRecord(T0, '2026-01-01T00:00:00Z')]) {
      const v = visible(r, empty, T0);
      expect(v.calm).toBe(false);
      expect(Object.values(v.tabs).every(Boolean) && Object.entries(v.tiles).every(([k, on]) => on || k === 'subjects')).toBe(true);
    }
  });
  it('restart is calm again', () => {
    expect(visible(restart(at(30)), full, at(30)).calm).toBe(true);
  });
});

describe('new notes', () => {
  it('day one has none; a later reveal has one until seen', () => {
    let r = freshRecord(T0);
    r = reconcile(r, visibleIds(visible(r, full, T0)));
    expect(unseen(r, visibleIds(visible(r, full, T0)))).toEqual([]);
    r = markDid(r, 'practiced', T0);
    const ids = visibleIds(visible(r, full, T0));
    r = reconcile(r, ids);
    expect(unseen(r, ids)).toContain('tile:ready');
    expect(unseen(r, ids)).toContain('tab:me');
    r = markSeen(r, 'tile:ready');
    expect(unseen(r, ids)).not.toContain('tile:ready');
    expect(reconcile(r, ids)).toBe(r);
  });
  it('none when everything is shown', () => {
    const r = setShowAll(reconcile(freshRecord(T0), ['tab:today']), true);
    expect(unseen(r, ['tab:notes'])).toEqual([]);
  });
});

describe('daily suggestion', () => {
  it('day 1 opens the notes, day 2 the exam, and it holds still for the day', () => {
    const a = dailySuggestion(freshRecord(T0), full, T0);
    expect(a.suggestion?.title).toBe('Open DAA Module 3 notes');
    const b = dailySuggestion(markDid(a.rec, 'openedNotes', T0), full, T0);
    expect(b.suggestion?.id).toBe('openNotes');
    expect(b.done).toBe(true);
    expect(dailySuggestion(a.rec, full, at(1)).suggestion?.title).toMatch(/exam date/);
  });
  it('skips what cannot apply and what is done', () => {
    const r = dailySuggestion(freshRecord(T0), { ...full, exam: false, files: 0 }, at(1));
    expect(r.suggestion?.id).toBe('practice');
  });
  it('nothing after the first week or with show everything', () => {
    expect(dailySuggestion(freshRecord(T0), full, at(7)).suggestion).toBeNull();
    expect(dailySuggestion(setShowAll(freshRecord(T0), true), full, T0).suggestion).toBeNull();
  });
});

describe('storage', () => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  it('round-trips per account', () => {
    const st = mem();
    saveRecord(st, 'u1', markDid(freshRecord(T0), 'practiced', T0));
    expect(loadRecord(st, 'u1', T0).did.practiced).toBeTruthy();
    expect(loadRecord(st, 'u2', T0).did.practiced).toBeUndefined();
    expect(revealKey('u1')).toMatch(/^peerhall-/);
  });
  it('junk becomes a fresh record', () => {
    expect(parseRecord('{"v":2}')).toBeNull();
    expect(parseRecord('not json')).toBeNull();
    const st = mem();
    st.setItem(revealKey('u'), '[1]');
    expect(loadRecord(st, 'u', T0).legacy).toBe(false);
  });
  it('age counts whole days', () => {
    expect(ageDays(freshRecord(T0), new Date(T0.getTime() + 36 * 3600000))).toBe(1);
  });
});

describe('suggestion modules', () => {
  const label = (id: string) => `L ${id}`;
  it('signed in: notes for the exam portion, never practice (#37)', () => {
    const m = suggestionModules(true, ['m1', 'm2'], label);
    expect(m).toEqual({ noteModule: { id: 'm1', label: 'L m1' } });
    const day = (d: number) => dailySuggestion(freshRecord(T0, T0.toISOString()), { ...full, ...m, practiceModule: m.practiceModule }, at(d)).suggestion;
    for (let d = 0; d < 7; d++) expect(day(d)?.to ?? '').not.toMatch(/^\/practice/);
  });
  it('no portion: no module at all', () => {
    expect(suggestionModules(true, [], label)).toEqual({});
    expect(suggestionModules(false, [], label)).toEqual({});
  });
  it('the demo keeps both', () => {
    expect(suggestionModules(false, ['daa-m3'], label).practiceModule).toEqual({ id: 'daa-m3', label: 'L daa-m3' });
  });
});

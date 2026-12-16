import { afterEach, describe, expect, it } from 'vitest';
import { likelyEnded, monthsPerStage, nextStage, showStagePrompt, snooze, snoozed, SNOOZE_DAYS } from '../stage-prompt';
import type { ClassStage } from '../../../data/api/types';

const at = (iso: string) => new Date(iso);
const cls = (over: Partial<ClassStage> = {}): ClassStage => ({ classId: 'c1', stage: 5, count: 8, word: 'Semester', since: '2026-07-01T00:00:00Z', ...over });

afterEach(() => localStorage.clear());

describe('nextStage', () => {
  it("labels the next stage with the scheme's own word", () => {
    expect(nextStage(cls())).toEqual({ n: 6, label: 'Semester 6' });
    expect(nextStage(cls({ word: 'Year', stage: 2, count: 4 }))?.label).toBe('Year 3');
  });
  it('has none at the last stage the scheme places courses in, or at the cap', () => {
    expect(nextStage(cls({ stage: 8 }))).toBeNull();
    expect(nextStage(cls({ stage: 6, count: 6 }))).toBeNull();
    expect(nextStage(cls({ stage: 8, count: undefined }))).toBeNull();
    expect(nextStage(cls({ stage: 3, count: undefined }))?.n).toBe(4);
  });
});

describe('likelyEnded', () => {
  it('waits about half a year from the last move', () => {
    expect(monthsPerStage('Semester')).toBe(6);
    expect(likelyEnded(cls(), at('2026-12-31T23:59:00Z'))).toBe(false);
    expect(likelyEnded(cls(), at('2027-01-01T00:00:00Z'))).toBe(true);
  });
  it('a scheme counted in years waits a year', () => {
    expect(likelyEnded(cls({ word: 'Year', stage: 1, count: 4 }), at('2027-03-01T00:00:00Z'))).toBe(false);
    expect(likelyEnded(cls({ word: 'Year', stage: 1, count: 4 }), at('2027-07-01T00:00:00Z'))).toBe(true);
  });
  it('never at the last stage, and never on a date it cannot read', () => {
    expect(likelyEnded(cls({ stage: 8 }), at('2030-01-01T00:00:00Z'))).toBe(false);
    expect(likelyEnded(cls({ since: 'not a date' }), at('2030-01-01T00:00:00Z'))).toBe(false);
  });
});

describe('Not yet', () => {
  const late = at('2027-02-01T00:00:00Z');
  it(`hides the card on this device for ${SNOOZE_DAYS} days, for this class and stage only`, () => {
    expect(showStagePrompt(cls(), late)).toBe(true);
    snooze(cls(), late);
    expect(snoozed(cls(), late)).toBe(true);
    expect(showStagePrompt(cls(), at('2027-02-14T23:00:00Z'))).toBe(false);
    expect(showStagePrompt(cls(), at('2027-02-15T00:00:01Z'))).toBe(true);
    expect(showStagePrompt(cls({ classId: 'c2' }), late)).toBe(true);
    expect(showStagePrompt(cls({ stage: 6, since: '2026-01-01T00:00:00Z' }), late)).toBe(true);
  });
  it('shows nothing without a stage', () => {
    expect(showStagePrompt(null, late)).toBe(false);
  });
  it('survives junk in storage', () => {
    localStorage.setItem('peerhall-stage-snooze', '{oops');
    expect(snoozed(cls(), late)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { buildPeriods, emptyWeek, slotChangeLine } from '../week-setup';

const base = { count: 4, start: '09:00', length: 50, breaks: [] as { after: number; minutes: number }[] };
const times = (r: ReturnType<typeof buildPeriods>) => ('periods' in r ? r.periods.map((p) => `${p.start}-${p.end}`) : r.error);

describe('set up the week', () => {
  it('lays the periods end to end from the first start, as typed', () => {
    expect(times(buildPeriods(base))).toEqual(['09:00-09:50', '09:50-10:40', '10:40-11:30', '11:30-12:20']);
  });
  it('puts each break after its period, and adds two breaks at the same place', () => {
    expect(times(buildPeriods({ ...base, breaks: [{ after: 2, minutes: 15 }] }))).toEqual(['09:00-09:50', '09:50-10:40', '10:55-11:45', '11:45-12:35']);
    expect(times(buildPeriods({ ...base, count: 3, breaks: [{ after: 1, minutes: 5 }, { after: 1, minutes: 5 }] }))).toEqual(['09:00-09:50', '10:00-10:50', '10:50-11:40']);
  });
  it('an evening class keeps its times; past midnight is refused', () => {
    expect(times(buildPeriods({ ...base, count: 2, start: '18:30', length: 60 }))).toEqual(['18:30-19:30', '19:30-20:30']);
    expect(times(buildPeriods({ ...base, count: 3, start: '22:00', length: 60 }))).toMatch(/after midnight/);
  });
  it('says what to fix in plain words', () => {
    expect(times(buildPeriods({ ...base, start: '' }))).toMatch(/first period starts/);
    expect(times(buildPeriods({ ...base, count: 0 }))).toMatch(/between 1 and 12 periods/);
    expect(times(buildPeriods({ ...base, count: NaN }))).toMatch(/between 1 and 12 periods/);
    expect(times(buildPeriods({ ...base, length: 2 }))).toMatch(/between 5 and 240 minutes/);
    expect(times(buildPeriods({ ...base, breaks: [{ after: 4, minutes: 10 }] }))).toMatch(/between two periods/);
    expect(times(buildPeriods({ ...base, breaks: [{ after: 1, minutes: 0 }] }))).toMatch(/break lasts/);
  });
  it('an empty week: sorted days, every period free', () => {
    const w = emptyWeek([3, 1, 3], [{ start: '09:00', end: '10:00' }]);
    expect(w).toEqual({ days: [1, 3], periods: [{ start: '09:00', end: '10:00' }], grid: { 1: [null], 3: [null] } });
  });
  it('the undo line names the period and what it holds now', () => {
    expect(slotChangeLine('Tue', '2 pm', 'CN')).toBe('Tue 2 pm is now CN for the class');
    expect(slotChangeLine('Tue', '2 pm', undefined)).toBe('Tue 2 pm is now free for the class');
  });
});

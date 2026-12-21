import { describe, expect, it } from 'vitest';
import { shortDate, tryExamples } from '../try-examples';
import { noticeToCard, type NoticeCtx, type NoticeSubject } from '../../../ingest/notice';
import { dayOfIso } from '../../home/calendar-logic';
import { localDay } from '../../../ui/intl';

const mods = (id: string) => [1, 2, 3, 4].map((n) => ({ id: `${id}-m${n}`, number: n }));
const subs: NoticeSubject[] = [
  { id: 'os', code: 'OS', name: 'Operating Systems', modules: mods('os') },
  { id: 'dbms', code: 'DBMS', name: 'Database Management', modules: mods('dbms') },
];
const NOW = new Date(2027, 2, 27, 10, 0); // 27 March: +5 and +9 cross into April

describe('try examples', () => {
  it("name the class's own subjects, not a fixed one", () => {
    const ex = tryExamples(subs, NOW, { locale: 'en-GB' });
    expect(ex[0]).toContain('OS');
    expect(ex[1]).toContain('DBMS');
    expect(ex.join(' ')).not.toMatch(/DAA|CN\b|FN\b/);
  });

  it('are dated a few days ahead, in the locale order', () => {
    expect(tryExamples(subs, NOW, { locale: 'en-GB' })).toEqual([
      'Series test for OS on 30/3, portions module 1 and 2',
      'Submit the DBMS assignment by 1/4',
      'Holiday on 5/4',
    ]);
    expect(tryExamples(subs, NOW, { locale: 'en-US' })[2]).toBe('Holiday on 4/5');
    expect(shortDate(new Date(2027, 3, 5), 'de-DE')).toBe('5.4');
  });

  it('read back to the future day they were written for, with the subject found', () => {
    for (const [locale, dayFirst] of [['en-GB', true], ['en-US', false]] as const) {
      const ctx: NoticeCtx = { subjects: subs, dates: { timeZone: 'UTC', dayFirst } };
      const ex = tryExamples(subs, NOW, { locale, dayFirst });
      const want = [3, 5, 9].map((n) => localDay(new Date(2027, 2, 27 + n)));
      ex.forEach((text, i) => {
        const card = noticeToCard(text, NOW, ctx);
        expect(card.due && dayOfIso(card.due.start), `${locale}: ${text}`).toBe(want[i]);
        expect(want[i] > localDay(NOW)).toBe(true);
      });
      expect(noticeToCard(ex[0], NOW, ctx).subjectId).toBe('os');
      expect(noticeToCard(ex[1], NOW, ctx).kind).toBe('assignment');
      expect(noticeToCard(ex[2], NOW, ctx).kind).toBe('holiday');
    }
  });

  it("the class's date order wins over the locale's, so a date never lands on another day", () => {
    expect(shortDate(new Date(2027, 3, 5), 'en-US', true)).toBe('5/4');
  });

  it('without subjects name none', () => {
    const ex = tryExamples([], NOW, { locale: 'en-GB' });
    expect(ex[0]).toBe('Series test on 30/3, portions module 1 and 2');
    expect(ex[1]).toBe('Submit the assignment by 1/4');
  });
});

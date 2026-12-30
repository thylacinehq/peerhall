import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type { NoticeCard } from '../../../ingest/notice';

// The composer is its own feature (and is being reworked); Home only has to mount it in the right place.
vi.mock('../../classroom/PasteNotice', () => ({ PasteNotice: () => <div data-testid="paste-notice" /> }));
const { NoticesLead, CalendarTile } = await import('../HomeCalendar');
const { calendarItems } = await import('../calendar-logic');

const card = (id: string, start: string): NoticeCard => ({
  id,
  kind: 'holiday',
  title: `Holiday ${id}`,
  subjectIds: [],
  due: { start, allDay: true, phrase: '', ambiguous: null, basis: 'explicit', pos: 0 },
  dateCandidates: [],
  confidence: 'sure',
  reasons: [],
  doubts: [],
  sourceText: '',
  receivedAt: start,
  seenVia: 1,
  manyDates: false,
});
const html = (el: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{el}</MemoryRouter>);

describe('Home notices block', () => {
  it('a class with no notices: the add bar is lit and says notices fill the calendar', () => {
    const out = html(<NoticesLead count={0} items={[]} />);
    expect(out).toMatch(/<button[^>]*data-primary="true"/);
    expect(out).toMatch(/fill the calendar/);
    expect(out).not.toContain('data-testid="home-calendar"');
  });

  it('once the class has a notice: a quiet add bar, then the calendar', () => {
    const cards = [card('a', '2026-12-25T00:00:00+05:30')];
    const out = html(<NoticesLead count={cards.length} items={calendarItems(cards, [], () => undefined)} />);
    expect(out).not.toContain('data-testid="paste-notice"');
    expect(out).not.toContain('data-primary');
    const entry = out.indexOf('data-testid="paste-entry"');
    expect(entry).toBeGreaterThanOrEqual(0);
    expect(entry).toBeLessThan(out.indexOf('data-testid="home-calendar"'));
  });
});

describe('calendar tile', () => {
  const now = new Date(2026, 11, 21, 10);
  const items = [
    { id: 'x', day: '2026-12-25', at: '2026-12-25T00:00:00+05:30', title: 'Holiday x', kind: 'other' as const, label: 'Holiday' },
    { id: 'y', day: '2026-12-23', at: '2026-12-23T09:30:00+05:30', title: 'Series test DAA', kind: 'exam' as const, label: 'Series test', subject: 'DAA' },
  ];

  it('marks the days that have something; every day is a button named by its full date', () => {
    const out = html(<CalendarTile items={items} now={now} locale="en-US" />);
    expect(out).toMatch(/aria-label="Friday, December 25, 2026, 1 other"[^>]*>.*?data-k="other"/);
    expect(out).toMatch(/aria-label="Wednesday, December 23, 2026, 1 exam"[^>]*>.*?data-k="exam"/);
    expect(out).toMatch(/aria-label="Thursday, December 24, 2026"/);
    expect(out).toMatch(/aria-current="date"[^>]*data-day|data-day="2026-12-21"[^>]*aria-current="date"/);
    expect(out.match(/<button[^>]*data-day=/g)).toHaveLength(31);
    expect(out).toContain('aria-label="Previous month"');
    expect(out).toContain('aria-label="Next month"');
  });

  it('the next 14 days list the soonest first', () => {
    const out = html(<CalendarTile items={items} now={now} locale="en-US" />);
    expect(out.indexOf('Series test DAA')).toBeLessThan(out.indexOf('Holiday x'));
  });

  it('only things to hand in get a box to tick; two days or less is marked as near', () => {
    const due = { id: 'z', day: '2026-12-22', at: '2026-12-22T09:00:00+05:30', title: 'CN record', kind: 'due' as const, label: 'Lab record' };
    const out = html(<CalendarTile items={[...items, due]} now={now} locale="en-US" />);
    expect(out).toContain('aria-label="Mark CN record done"');
    expect(out).not.toContain('Mark Series test DAA done');
    expect(out).not.toContain('Mark Holiday x done');
    expect(out.match(/data-soon="true"/g)).toHaveLength(2);
  });

  it('the week starts where the locale says: Sunday in en-US, Monday in en-GB', () => {
    const first = (locale: string) => /<abbr title="([^"]+)"/.exec(html(<CalendarTile items={[]} now={now} locale={locale} />))?.[1];
    expect(first('en-US')).toBe('Sunday');
    expect(first('en-GB')).toBe('Monday');
  });
});

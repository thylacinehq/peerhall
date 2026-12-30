import { useMemo, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { useSessions } from '../../data/api/hooks';
import { daysUntil, examCountdown, nextExam } from '../../data/store';
import { pastExams } from '../../data/seed-student';
import type { StudySession } from '../../data/types';
import { heat, heatInsight, step } from '../../data/week';
import { plural } from '../../ui/plural';
import { QueryView } from '../../ui/QueryView';
import { Tile } from '../../ui/Tile';
import { studyWeeks, weekOf } from './study-days';

const LETTERS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];
// Made once, on first use: this file also loads for a real class, which does not show the card.
let made: Record<'short' | 'long' | 'day', Intl.DateTimeFormat> | undefined;
const formats = () =>
  (made ??= {
    short: new Intl.DateTimeFormat(undefined, { month: 'short' }),
    long: new Intl.DateTimeFormat(undefined, { month: 'long' }),
    day: new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
  });
const month = (d: Date, long = false) => formats()[long ? 'long' : 'short'].format(d);
const dayName = (d: Date) => formats().day.format(d);

/** Half a year of study, one square a day. No streaks and no "you missed": an empty day is just an empty day. */
export function StudyDays() {
  const q = useSessions();
  return (
    <Tile id="activity" title="Your study days" action={<Legend />}>
      {q.status === 'ready' ? <Days sessions={q.data} /> : <QueryView q={q} what="Your study time" loading="Reading your study time">{() => null}</QueryView>}
    </Tile>
  );
}

function Legend() {
  return (
    <span className="flex items-center gap-1.5 text-[12px] text-ink-3" aria-hidden="true">
      Less
      {[0, 1, 2, 3, 4].map((k) => <span key={k} className="you-day w-3.5" data-k={k} />)}
      More
    </span>
  );
}

function Days({ sessions }: { sessions: StudySession[] }) {
  const now = useMemo(() => new Date(), []);
  const cols = useMemo(() => studyWeeks(sessions, now), [sessions, now]);
  const days = cols.flat();
  const todayAt = days.filter((d) => !d.future).length - 1;
  const [hover, setHover] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const max = Math.max(...days.map((d) => d.minutes));
  const total = days.reduce((a, d) => a + d.minutes, 0);
  const active = days.filter((d) => d.minutes > 0).length;
  const insight = heatInsight(heat(sessions, now, 'month'));
  const at = hover ?? picked;
  const seen = at === null ? undefined : days[at];
  const exam = nextExam();
  const soon = exam && daysUntil(exam.starts) <= 14 ? examCountdown(exam) : undefined;

  const onKey = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    setPicked(Math.min(todayAt, Math.max(0, (picked ?? todayAt) + (picked === null ? 0 : by))));
  };

  return (
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-x-9 gap-y-5 lg:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="min-w-0">
        <div className="flex gap-3">
          <div aria-hidden="true" className="you-week shrink-0 text-[12px] text-ink-3" style={{ gridTemplateRows: '20px repeat(7, 1fr) 24px', gap: 'clamp(2px, 0.28vw, 5px)', alignContent: 'stretch' }}>
            <span />
            {LETTERS.map((l, i) => <span key={i} className="flex items-center leading-none">{l}</span>)}
          </div>
          <div
            role="group"
            tabIndex={0}
            aria-label={`Study days since ${month(days[0].date, true)}. Arrow keys move from day to day.`}
            onKeyDown={onKey}
            onFocus={(e) => { if (e.target.matches(':focus-visible') && picked === null) setPicked(todayAt); }}
            onPointerLeave={() => setHover(null)}
            className="you-days min-w-0 flex-1 rounded-[8px]"
          >
            {cols.map((week, w) => {
              const m = week[0].date.getMonth();
              const names = m !== cols[w - 1]?.[0].date.getMonth() && !(w === 0 && cols[2][0].date.getMonth() !== m);
              const past = pastExams.find((x) => weekOf(cols, new Date(x.starts)) === w);
              return (
                <div key={w} className="you-week">
                  <span aria-hidden="true" className="w-0 whitespace-nowrap text-[12px] leading-4 text-ink-3">{names ? month(week[0].date) : ''}</span>
                  {week.map((d, i) => {
                    const n = w * 7 + i;
                    return (
                      <span
                        key={i}
                        aria-hidden="true"
                        className="you-day"
                        data-k={step(d.minutes, max)}
                        data-later={d.future || undefined}
                        data-on={at === n || undefined}
                        onPointerEnter={(e) => { if (e.pointerType === 'mouse' && !d.future) setHover(n); }}
                        onClick={() => { if (!d.future) setPicked(n); }}
                      />
                    );
                  })}
                  <span className="flex h-6 w-0 items-end whitespace-nowrap text-[12px] leading-none text-ink-2">
                    {w === cols.length - 1 && soon ? <span className="-translate-x-full pl-6 font-semibold text-ink"><span className="inline-block translate-x-5">{soon}</span></span> : past?.name}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="flex min-w-0 flex-col lg:border-l lg:border-rule lg:pl-7">
        {total ? (
          <>
            <p className="text-[30px] font-semibold leading-none tracking-[-0.02em]">{Math.max(1, Math.round(total / 60))} h</p>
            <p className="mt-1.5 text-[13px] text-ink-2">on {plural(active, 'day')} since {month(days[0].date, true)}</p>
            {insight && <p className="mt-4 text-[14px] leading-snug text-ink">{insight}</p>}
          </>
        ) : (
          <p className="text-[14px] leading-snug text-ink-2">Nothing yet. Minutes you read or practise show up here.</p>
        )}
        <p className="mt-4 min-h-[2.6em] text-[13px] leading-snug text-ink-2" aria-live="polite">
          {seen ? `${dayName(seen.date)}: ${seen.minutes ? `${seen.minutes} min over ${plural(seen.sessions, 'session')}` : 'no study'}.` : 'Pick a day to see its minutes.'}
        </p>
        <Link to="/classroom/timetable" className="hit mt-3 self-start text-[13px] font-semibold text-ink hoverable:underline">Plan study blocks</Link>
      </div>
    </div>
  );
}

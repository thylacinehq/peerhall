import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router';
import clsx from 'clsx';
import { ANSWER_DRAFTS_KEY } from '../../data/signout-clear';
import { askedYou } from '../../data/seed-student';
import { isLab, nextPortion, nodesById, peopleById, slotInfo, subjectOf, useApp } from '../../data/store';
import type { StudyBlock, Weekday } from '../../data/types';
import { blocksOn, dayPlan, endOf, nextClassDay, toMin } from '../../data/week';
import { useQuery } from '../../data/api/hooks';
import { api } from '../../data/api';
import { REAL } from '../../data/mode';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { StateView } from '../../ui/StateView';
import { Tile } from '../../ui/Tile';
import { formatClock, formatDate } from '../../ui/intl';
import { NewNote } from '../reveal/Reveal';
import { answerHint, periodProgress } from './home-logic';
import './home.css';

/*
 * What sits beside Home on a laptop: today's classes, then questions classmates asked you. A phone has no sidebar, so
 * HomePage shows the same two as tiles. Only one of the two is mounted at a time (useWide).
 */

const WIDE = '(min-width: 1024px)';
/** The width where the shell's rail and sidebar appear (Tailwind's lg). */
export function useWide() {
  return useSyncExternalStore(
    (on) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener('change', on);
      return () => m.removeEventListener('change', on);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

const linkCls = 'hit text-[13px] font-semibold text-ink-2 hoverable:text-ink';

export function HomeSidebar({ today, asked }: { today: boolean; asked: boolean }) {
  if (!useWide()) return null;
  return (
    <aside aria-label="Today" className="home-side">
      {today && <NowThen />}
      {asked && (
        <section aria-labelledby="asked-h" className="home-side-card home-side-ask">
          <AskedList bare />
        </section>
      )}
    </aside>
  );
}

// ---------- today's classes ----------

/** Ticks once a minute, so "now" and its progress line follow the clock while the page is open. */
function useMinute() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

const NO_BLOCKS: StudyBlock[] = [];

/** Today from the class timetable: its rows, and one line that says how much is left. */
function useDay() {
  const tt = useApp((s) => s.timetable);
  const now = useMinute();
  const rows = dayPlan(tt, now.getDay() as Weekday, now, isLab);
  const left = rows.filter((r) => r.slot && r.state !== 'past').length;
  return { tt, now, rows, line: !rows.length ? '' : left ? `${left} class${left === 1 ? '' : 'es'} left` : 'Classes are over' };
}

/** The laptop sidebar's day: one bright card for the class that is on (or next), then what is left after it. */
function NowThen() {
  const day = useDay();
  const { tt, now, rows } = day;
  const weakest = useWeakest();
  // No classes today, or no timetable yet: the same words as the phone's tile, in one card.
  if (!rows.some((r) => r.slot)) {
    return (
      <section aria-labelledby="today-h" className="home-side-card">
        <h2 id="today-h" className="text-[18px] font-bold leading-tight tracking-[-0.01em]">Today</h2>
        <p className="mt-1 text-[13px] text-ink-2">{formatDate(now)}</p>
        <NewNote id="tile:today" />
        <DayList day={day} />
        <Link to="/classroom/timetable" className={clsx(linkCls, 'mt-3 inline-block')}>Full timetable</Link>
      </section>
    );
  }
  // A free period after the last class is just the end of the day.
  const last = rows.reduce((at, r, i) => (r.slot ? i : at), 0);
  const left = rows.slice(0, last + 1).filter((r) => r.state !== 'past');
  const [top, ...then] = left;
  const info = top && slotInfo(top.slot);
  const on = top?.state === 'now';
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return (
    <section aria-labelledby="today-h">
      <div className="now-card">
        <h2 id="today-h" className="sr-only">Today</h2>
        <p className="flex justify-between gap-3 text-[13px] font-semibold">
          <span>{on ? 'Now' : top ? 'Next' : 'Today'}</span>
          {top && <span>{on ? `${toMin(top.end) - nowMin} min left` : formatClock(top.start)}</span>}
        </p>
        <p className="now-code">{top ? (info?.code ?? 'Free') : 'Done'}</p>
        <p className="text-[14.5px] leading-snug">
          {!top ? 'Classes are over.' : info ? `${info.name}, until ${formatClock(top.end)}` : weakest ? (
            <Link to={`/practice/${weakest.id}`} state={{ from: '/today' }} className="hit font-semibold underline">Revise {weakest.code}</Link>
          ) : `Until ${formatClock(top.end)}`}
        </p>
        {on && (
          <div aria-hidden="true" className="now-track">
            <i className="now-line" style={{ width: `${periodProgress(top.start, top.end, nowMin) * 100}%` }} />
          </div>
        )}
      </div>
      <div className="home-side-card">
        <NewNote id="tile:today" />
        {then.length > 0 && (
          <>
            <h3 className="text-[13px] text-ink-2">Then</h3>
            <ol className="mt-1">
              {then.map((r) => {
                const it = slotInfo(r.slot);
                return (
                  <li key={r.index} className="flex min-h-[34px] items-center gap-3 text-[14px]">
                    <span className="w-[4.25rem] shrink-0 whitespace-nowrap font-mono text-[12px] text-ink-2">{formatClock(r.start)}</span>
                    {it ? (
                      <span className="min-w-0 flex-1 truncate"><span className="font-bold">{it.code}</span> <span className="text-ink-2">{it.name}</span></span>
                    ) : weakest ? (
                      <Link to={`/practice/${weakest.id}`} state={{ from: '/today' }} className="hit min-w-0 flex-1 truncate font-semibold hoverable:underline">Free · revise {weakest.code}</Link>
                    ) : (
                      <span className="flex-1">Free</span>
                    )}
                  </li>
                );
              })}
            </ol>
          </>
        )}
        {!top && <NextDay tt={tt} now={now} />}
        <MyPlan now={now} />
        <Link to="/classroom/timetable" className={clsx(linkCls, (then.length > 0 || !top) && 'mt-3', 'inline-block')}>Full timetable</Link>
      </div>
    </section>
  );
}

export function TodayTile({ className }: { className?: string }) {
  const day = useDay();
  return (
    <Tile className={className} reveal="tile:today" title="Today" action={<Link to="/classroom/timetable" className={linkCls}>Full timetable</Link>}>
      {day.line && <p className="text-[13px] text-ink-2">{day.line}</p>}
      <DayList day={day} />
    </Tile>
  );
}

/** Today's classes, the free periods, and the student's own blocks. */
function DayList({ day: { tt, now, rows } }: { day: ReturnType<typeof useDay> }) {
  const weakest = useWeakest();
  const hasWeek = Object.values(tt.grid).some((row) => row?.some(Boolean));
  const nowMin = now.getHours() * 60 + now.getMinutes();

  return (
    <>
      {rows.length ? (
        <ol className="-mx-2 mt-3 space-y-0.5">
          {rows.map((r) => {
            const info = slotInfo(r.slot);
            const isNow = r.state === 'now';
            const past = r.state === 'past';
            return (
              <li
                key={r.index}
                aria-current={isNow ? 'time' : undefined}
                className={clsx('relative flex min-h-[34px] items-center gap-3 overflow-hidden rounded-[10px] px-2 text-[14px] transition-colors duration-[var(--dur-slow)]', isNow ? 'bg-ink font-semibold text-paper' : past ? 'text-ink-3' : 'text-ink')}
              >
                <span className="w-[4.25rem] shrink-0 whitespace-nowrap font-mono text-[12px]">{formatClock(r.start)}</span>
                {info ? (
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-bold">{info.code}</span> <span className={clsx(!isNow && !past && 'text-ink-2')}>{info.lab ? `until ${formatClock(r.end)}` : info.name}</span>
                  </span>
                ) : past || !weakest ? (
                  <span className="flex-1">Free</span>
                ) : (
                  <Link to={`/practice/${weakest.id}`} state={{ from: '/today' }} className="hit min-w-0 flex-1 truncate font-semibold hoverable:underline">
                    Free · revise {weakest.code}
                  </Link>
                )}
                {isNow && <span className="font-mono text-[12px]">now</span>}
                {isNow && <span aria-hidden="true" className="now-line absolute bottom-0 left-0 h-[2px] bg-paper/60" style={{ width: `${periodProgress(r.start, r.end, nowMin) * 100}%` }} />}
              </li>
            );
          })}
        </ol>
      ) : !hasWeek ? (
        <StateView kind="empty" compact title="No timetable yet" body="Anyone in your class can set the week. It shows here once it is in." secondary={{ label: 'Set the timetable', to: '/classroom/timetable' }} />
      ) : (
        <p className="mt-2 text-[14px] leading-snug">
          No classes today.
          {' '}
          <NextDay tt={tt} now={now} />
        </p>
      )}
      <MyPlan now={now} />
    </>
  );
}

/** The module a free period suggests. In the demo only: signed in there is no practice yet (#37), so it just says Free. */
function useWeakest() {
  const progress = useApp((s) => s.progress);
  const portion = REAL ? [] : nextPortion();
  const id = portion.find((m) => progress[m]?.state === 'shaky') ?? portion[0];
  return id ? { id, code: `${subjectOf(id)?.code} ${nodesById.get(id)?.code}` } : undefined;
}

/** "Tomorrow starts with CN at 9:00 AM." Nothing when no other day has classes. */
function NextDay({ tt, now }: Pick<ReturnType<typeof useDay>, 'tt' | 'now'>) {
  const next = nextClassDay(tt, now);
  const first = next ? dayPlan(tt, next.day, undefined, isLab).find((r) => r.slot) : undefined;
  if (!next || !first) return null;
  const name = formatDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + next.inDays), { weekday: 'long' });
  return (
    <span className="text-[14px] text-ink-2">
      {next.inDays === 1 ? 'Tomorrow' : name} starts with {slotInfo(first.slot)?.code} at {formatClock(first.start)}.
    </span>
  );
}

/** The student's own study blocks for today. */
function MyPlan({ now }: { now: Date }) {
  // The same read as the Timetable page, so a block added there shows here at once (and after a reload when signed in).
  const bq = useQuery(() => api.studyBlocks.list(), [], ['blocks']);
  const mine = blocksOn(bq.status === 'ready' ? bq.data : NO_BLOCKS, now.getDay() as Weekday);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (!mine.length) return null;
  return (
    <div className="mt-3 border-t border-rule pt-3">
      <p className="text-[12px] text-ink-3">Your plan</p>
      {mine.map((b) => (
        <p key={b.id} className={clsx('mt-1 text-[13.5px]', toMin(endOf(b)) <= nowMin && 'text-ink-3')}>
          <span className="font-mono text-[12px] text-ink-3">{formatClock(b.start)}</span> {b.nodeId ? `${subjectOf(b.nodeId)?.code} ${nodesById.get(b.nodeId)?.code}` : 'Study'}, {b.minutes} min
          <span className="text-ink-3"> until {formatClock(endOf(b))}</span>
        </p>
      ))}
    </div>
  );
}

// ---------- asked you ----------

// Session only, and cleared on sign-out so the next person in this tab never sees it.
const DRAFT_KEY = ANSWER_DRAFTS_KEY;
const readDrafts = (): Record<string, string> => {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
};
const writeDrafts = (d: Record<string, string>) => {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  } catch {
    /* private mode: the draft lives only while the composer is open */
  }
};

export function AskedTile({ className }: { className?: string }) {
  return (
    <section aria-labelledby="asked-h" className={clsx('rounded-tile border border-rule bg-sheet p-5', className)}>
      <AskedList />
    </section>
  );
}

/** Questions classmates asked this student, answered in place. `bare` is the sidebar, which shows one at a time. */
function AskedList({ bare }: { bare?: boolean }) {
  const [open, setOpen] = useState<string | undefined>();
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState(readDrafts);
  const [hint, setHint] = useState<string | undefined>();
  const [at, setAt] = useState(0);
  const shown = bare ? askedYou.slice(at, at + 1) : askedYou;
  const waiting = askedYou.filter((a) => !sent[a.id]).length;
  const setDraft = (id: string, text: string) => {
    const next = { ...drafts, [id]: text };
    if (!text) delete next[id];
    setDrafts(next);
    writeDrafts(next);
  };
  return (
    <>
      <h2 id="asked-h" className="text-[18px] font-bold leading-tight tracking-[-0.01em]">
        Asked you {waiting > 0 && <span className="text-[13px] font-semibold text-ink-2">{waiting}</span>}
      </h2>
      <NewNote id="tile:asked" />
      {waiting === 0 && Object.keys(sent).length === 0 ? (
        <p className="mt-2 text-[13.5px] text-ink-2">Nobody is waiting on you.</p>
      ) : (
        <ul className={clsx('mt-3', !bare && 'grid gap-3 sm:grid-cols-2')}>
          {shown.map((a) => {
            const fromName = peopleById.get(a.fromId)?.name.split(' ')[0] ?? 'them';
            const where = `${subjectOf(a.nodeId)?.code} ${nodesById.get(a.nodeId)?.code}`;
            const text = drafts[a.id] ?? '';
            return (
              <li key={a.id} className={bare ? undefined : 'rounded-[14px] border border-rule p-3.5'}>
                <p className="flex items-center gap-2 text-[12px] text-ink-2">
                  <Avatar id={a.fromId} size={28} />
                  <span className="text-[13px] font-semibold text-ink">{fromName}</span>
                  <span className="font-mono">{where}</span>
                </p>
                <p className="mt-2 text-[14.5px] leading-normal">{a.text}</p>
                {sent[a.id] ? (
                  <p role="status" className="anim-appear mt-2 flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
                    <Icon name="check" size={14} className="anim-stamp shrink-0" />
                    Sent to {fromName}. If it helps, it is kept on {where}.
                  </p>
                ) : open === a.id ? (
                  <form
                    className="anim-appear mt-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const h = answerHint(text);
                      setHint(h);
                      if (h) return;
                      setSent({ ...sent, [a.id]: true });
                      setOpen(undefined);
                      setDraft(a.id, '');
                    }}
                  >
                    <textarea
                      autoFocus
                      value={text}
                      onChange={(e) => {
                        setDraft(a.id, e.target.value);
                        if (hint) setHint(undefined);
                      }}
                      rows={3}
                      aria-label={`Your answer to ${fromName}`}
                      aria-describedby={hint ? `hint-${a.id}` : undefined}
                      placeholder="Explain it the way you would to a friend"
                      className="block w-full resize-none rounded-[10px] border border-rule bg-paper px-3 py-2 text-[13.5px] text-ink placeholder:text-[var(--ph)] focus:border-verdigris focus:outline-none"
                    />
                    {hint && (
                      <p id={`hint-${a.id}`} className="anim-error mt-1 text-[12px] text-ink-2">
                        {hint}
                      </p>
                    )}
                    <div className="mt-2 flex gap-2">
                      <button className={clsx('btn btn-secondary', bare && 'bg-rule')}>Send answer</button>
                      <button type="button" onClick={() => setOpen(undefined)} className="btn btn-tertiary">
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    onClick={() => {
                      setOpen(a.id);
                      setHint(undefined);
                    }}
                    className="btn answer-btn mt-2.5"
                  >
                    {text ? 'Finish your answer' : 'Answer'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {bare && askedYou.length > 1 && (
        <p className="mt-3 flex items-center justify-between text-[13px] text-ink-2">
          <button
            onClick={() => {
              setAt((at + 1) % askedYou.length);
              setOpen(undefined);
              setHint(undefined);
            }}
            className={linkCls}
          >
            Next question
          </button>
          <span role="status">{at + 1} of {askedYou.length}</span>
        </p>
      )}
    </>
  );
}

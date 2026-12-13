import { useMyName } from '../auth/useMyName';
import { Suspense, lazy, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import clsx from 'clsx';
import { format } from '../../ui/datefmt';
import { deadlines, knowledge } from '../../data/seed';
import { ME } from '../../data/seed';
import { askedYou, circle, examPortion, presence } from '../../data/seed-student';
import {
  daysUntil,
  isLab,
  messagesById,
  nextExam,
  modulesOf,
  nodesById,
  peopleById,
  pencilNote,
  slotInfo,
  subjectOf,
  subjects,
  useApp,
} from '../../data/store';
import type { ID, ModuleState, Weekday } from '../../data/types';
import { DAY_NAMES, blocksOn, dayPlan, endOf, fmtTime, nextClassDay, todayMinutes, weekMinutes } from '../../data/week';
import { useSessions } from '../../data/api/hooks';
import { FirstRunCard } from '../auth/FirstRunCard';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { QueryView } from '../../ui/QueryView';
import { StateView } from '../../ui/StateView';
import { SourceTag } from '../../ui/SourceTag';
import { SeenVia } from '../classroom/SeenVia';
import { STATE_LABEL } from '../../ui/ModuleTicks';
import { formatWhen } from '../../ingest/dates';
import { NewChip, NewNote, DailyCard } from '../reveal/Reveal';
import { useVisible } from '../reveal/useReveal';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';

const ShelfTile = lazy(() => import('./ShelfTile'));
const NewClassCard = lazy(() => import('./ClassInviteCards').then((m) => ({ default: m.NewClassCard })));
const JoinRequestsCard = lazy(() => import('./ClassInviteCards').then((m) => ({ default: m.JoinRequestsCard })));
import type { ItemId } from '../../data/reveal';


/**
 * Home, laid out as a calm dashboard:
 *  header      greeting, then four numbers (exam, ready, due, studied)
 *  row 1       readiness per module (wide), today's classes
 *  row 2       coming up, the guide's one suggestion, the module to focus on
 *  row 3       your circle: who is studying, doubts sent to you; today's goal (gauge)
 * Each fact appears once.
 */

export function HomePage() {
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const name = useMyName();
  const v = useVisible('today');
  const t = v.tiles;
  const stats = [t.statExam, t.statDue, t.statReady, t.statStudied].some(Boolean);
  const calmGuide = v.calm && !t.guide;
  return (
    <div className="relative mx-auto w-full max-w-[1220px] px-4 pb-14 pt-6 lg:px-8 lg:pt-8">
      <header className="grid items-end gap-5 xl:grid-cols-[1fr_auto]">
        <div>
          <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.025em] lg:text-[36px]">{hello}{name ? `, ${name.split(' ')[0]}` : ''}</h1>
          <p className="mt-1 text-[14px] text-ink-2">{format(new Date(), 'EEEE d MMMM')} · {REAL ? [realClass.label, realClass.college].filter(Boolean).join(', ') : 'S5 CSE B, Periyar College'}</p>
        </div>
        {stats && <StatRow show={t} />}
        {!v.tabs.me && (
          <Link to="/me" aria-label="Your notebook" className="hit absolute right-4 top-4 rounded-full lg:hidden">
            <Avatar id={ME} name={name} size={34} />
          </Link>
        )}
      </header>

      <Suspense fallback={null}>
        <NewClassCard />
        <JoinRequestsCard />
      </Suspense>
      <FirstRunCard />

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[repeat(2,minmax(0,1fr))] min-[1366px]:grid-cols-[repeat(3,minmax(0,1fr))]">
        {/* phone order: what to do first, then how you stand, then the rest */}
        {calmGuide && <DailyCard className="order-1 lg:order-none lg:col-span-2 min-[1366px]:col-span-3" />}
        {t.shelf && (
          <Suspense fallback={null}>
            <ShelfTile className="order-2 lg:order-none lg:col-span-2 min-[1366px]:col-span-3" />
          </Suspense>
        )}
        {t.subjects && <SubjectsTile className={clsx('order-2 lg:order-none', t.comingUp ? 'lg:col-span-2' : 'lg:col-span-2 min-[1366px]:col-span-3')} />}
        {t.ready && <ReadinessTile className="order-3 lg:order-none lg:col-span-2" />}
        {t.today && <TodayTile className="order-2 lg:order-none" />}
        {t.comingUp && <ComingUpTile className="order-4 lg:order-none" />}
        {t.guide && <GuideTile className="order-1 lg:order-none" />}
        {t.focus && <FocusTile className="order-5 lg:order-none" />}
        {(t.circle || t.asked) && <CircleTile showCircle={t.circle} showAsked={t.asked} className="order-7 lg:order-none lg:col-span-2" />}
        {t.goal && <GoalTile className="order-6 lg:order-none lg:col-span-2 min-[1366px]:col-span-1" />}
      </div>
    </div>
  );
}

/** Your subjects: the first thing a new student needs. Each opens its modules. */
function SubjectsTile({ className }: { className?: string }) {
  return (
    <Tile className={className} reveal="tile:subjects" title="Your subjects" action={<Link to="/classroom" className="hit text-[13px] font-semibold text-ink-2 hoverable:text-ink">All</Link>}>
      <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
        {subjects().map((s) => (
          <li key={s.id} className="min-w-0">
            <Link to={`/classroom/${s.id}`} className="flex items-center gap-3 rounded-[16px] border border-rule p-3 transition-colors hoverable:bg-paper">
              <span className="w-9 shrink-0 font-mono text-[12px] font-semibold">{s.code}</span>
              <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{s.name}</span>
              <span className="shrink-0 text-[12px] text-ink-3">{modulesOf(s.id).length} modules</span>
            </Link>
          </li>
        ))}
      </ul>
    </Tile>
  );
}

export function Tile({ id, title, action, className, reveal, children }: { id?: string; title: ReactNode; action?: ReactNode; className?: string; reveal?: ItemId; children: ReactNode }) {
  return (
    <section id={id} className={clsx('flex min-w-0 scroll-mt-5 flex-col rounded-tile border border-rule bg-sheet p-5 lg:p-6', className)}>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="flex items-center gap-2 whitespace-nowrap text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
        {action}
      </div>
      {reveal && <NewNote id={reveal} />}
      {children}
    </section>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex self-start rounded-full border border-rule bg-paper p-1">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={clsx(
            'hit h-7 whitespace-nowrap rounded-full px-3 text-[12.5px] font-semibold transition-colors',
            value === o.id ? 'bg-ink text-paper' : 'text-ink-3 hoverable:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function mastery(id: ID, progress: Record<ID, { right: number; wrong: number; state: ModuleState }>) {
  const p = progress[id];
  if (!p || p.right + p.wrong === 0) return 0;
  return Math.round((p.right / (p.right + p.wrong)) * 100);
}

// ---------- Header numbers ----------

function StatRow({ show }: { show: Record<string, boolean> }) {
  const progress = useApp((s) => s.progress);
  const done = useApp((s) => s.done);
  const exam = nextExam();
  const ready = Math.round(examPortion.series2.reduce((a, m) => a + mastery(m, progress), 0) / examPortion.series2.length);
  const sessions = useSessions();
  const due = deadlines.filter((d) => d.id !== 'd4' && !done[d.id] && daysUntil(d.due) >= 0 && daysUntil(d.due) <= 7).length;
  // While the sessions load (or fail), the studied figure is a dash rather than a made-up zero.
  const mins = sessions.status === 'ready' ? weekMinutes(sessions.data, new Date()).reduce((a, b) => a + b, 0) : undefined;
  const stats = [
    { label: exam?.name ?? 'Next exam', value: exam ? `${daysUntil(exam.starts)} days` : '-', sub: exam ? `from ${format(new Date(exam.starts), 'EEE d MMM')}` : '', icon: 'classroom' as const, tone: 'copper', id: 'tile:statExam' as ItemId, on: show.statExam },
    { label: 'Ready', value: `${ready}%`, sub: 'Series 2 portion', icon: 'check' as const, tone: 'verdigris', id: 'tile:statReady' as ItemId, on: show.statReady },
    { label: 'Due this week', value: String(due), sub: due === 1 ? 'thing to hand in' : 'things to hand in', icon: 'file' as const, tone: 'ink', id: 'tile:statDue' as ItemId, on: show.statDue },
    { label: 'Studied', value: mins === undefined ? '-' : `${Math.floor(mins / 60)}h ${mins % 60}m`, sub: sessions.status === 'error' ? 'could not load' : 'this week', icon: 'practice' as const, tone: 'ink', id: 'tile:statStudied' as ItemId, on: show.statStudied },
  ].filter((x) => x.on);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {stats.map((s) => (
        <div key={s.label} className="min-w-[9.5rem] rounded-[18px] border border-rule bg-sheet px-4 py-3">
          <p className="flex items-center justify-between gap-2 text-[13px] text-ink-2">
            <span className="flex items-center gap-1.5">{s.label}<NewChip id={s.id} /></span>
            <span
              className={clsx(
                'grid h-7 w-7 place-items-center rounded-full',
                s.tone === 'copper' ? 'bg-copper-soft text-copper-ink' : s.tone === 'verdigris' ? 'bg-verdigris-soft text-verdigris-ink' : 'bg-sunk text-ink-2',
              )}
            >
              <Icon name={s.icon} size={15} />
            </span>
          </p>
          <p className="mt-1.5 text-[26px] font-semibold leading-none tracking-[-0.02em]">{s.value}</p>
          <p className="mt-1.5 text-[12px] text-ink-3">{s.sub}</p>
        </div>
      ))}
    </div>
  );
}

// ---------- Row 1: readiness, today's goal ----------

function ReadinessTile({ className }: { className?: string }) {
  const navigate = useNavigate();
  const progress = useApp((s) => s.progress);
  const notes = useApp((s) => s.notes);
  const notToday = useApp((s) => s.notToday);
  const tone = useApp((s) => s.tone);
  const note = pencilNote({ progress, notes, notToday, tone });
  const [scope, setScope] = useState<'portion' | 'all'>('portion');
  const ids =
    scope === 'portion'
      ? examPortion.series2
      : [...nodesById.values()].filter((n) => n.kind === 'module').map((n) => n.id);
  const mods = ids.map((id) => nodesById.get(id)!).filter(Boolean);
  const [picked, setPicked] = useState<ID | undefined>(note.nodeId);
  const sel = picked && ids.includes(picked) ? picked : note.nodeId;
  const shaky = mods.filter((m) => progress[m.id]?.state === 'shaky').length;

  const groups: [string, typeof mods][] = [];
  mods.forEach((m) => {
    const code = subjectOf(m.id)?.code ?? '';
    const g = groups.find((x) => x[0] === code);
    if (g) g[1].push(m);
    else groups.push([code, [m]]);
  });
  const selNode = sel ? nodesById.get(sel) : undefined;

  return (
    <Tile
      className={className}
      reveal="tile:ready"
      title="How ready you are"
      action={
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { id: 'portion', label: 'Series 2 portion' },
            { id: 'all', label: 'All modules' },
          ]}
        />
      }
    >
      <p className="text-[13px] text-ink-2">
        Right answers per module. <span className="text-copper-ink">{shaky} shaky</span>. Tap a bar.
      </p>
      <div className="mt-5 min-w-0 overflow-x-auto">
        <div className="flex gap-3 sm:gap-6" style={{ minWidth: mods.length * 22 + groups.length * 12 }}>
          {groups.map(([code, gm]) => (
            <div key={code} className="flex min-w-0 flex-col" style={{ flex: gm.length }}>
              <div className="flex h-[180px] items-end gap-1.5 sm:gap-2">
                {gm.map((m) => {
                  const v = mastery(m.id, progress);
                  const st = progress[m.id]?.state ?? 'untouched';
                  const on = m.id === sel;
                  return (
                    <button
                      key={m.id}
                      onClick={() => setPicked(m.id)}
                      onDoubleClick={() => navigate(`/classroom/${m.parentId}#${m.id}`)}
                      aria-label={`${code} ${m.code} ${m.name}: ${v}% right, ${STATE_LABEL[st]}`}
                      aria-pressed={on}
                      className="hatch relative flex h-full min-w-0 flex-1 flex-col justify-end overflow-hidden rounded-[14px] bg-sunk"
                    >
                      <span
                        className={clsx(
                          'relative grid w-full place-items-start justify-center rounded-[14px] pt-2 transition-colors',
                          on ? 'bg-ink text-paper' : st === 'solid' ? 'bg-verdigris-soft text-verdigris-ink' : st === 'shaky' ? 'bg-copper-soft text-copper-ink' : st === 'due' ? 'border border-dashed border-verdigris bg-sheet text-verdigris-ink' : 'text-ink-3',
                        )}
                        style={{ height: `${Math.max(v, 14)}%` }}
                      >
                        <span className="font-mono text-[11px] font-semibold">{v}%</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex gap-1.5 sm:gap-2">
                {gm.map((m) => (
                  <span key={m.id} className={clsx('min-w-0 flex-1 text-center font-mono text-[11px]', m.id === sel ? 'font-semibold text-ink' : 'text-ink-3')}>
                    <span className="max-sm:hidden">{m.code}</span><span className="sm:hidden">{m.code?.replace('M', '')}</span>
                  </span>
                ))}
              </div>
              <span className="mt-0.5 text-center text-[12.5px] font-semibold text-ink-2">{code}</span>
            </div>
          ))}
        </div>
      </div>
      {selNode && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule pt-3">
          <span className="min-w-0 flex-1 text-[13.5px]">
            <span className="font-mono text-[12px] text-ink-3">{subjectOf(sel!)?.code} {selNode.code} </span>
            {selNode.name}
          </span>
          <Link to={`/classroom/${selNode.parentId}#${sel}`} className="hit text-[13px] font-semibold text-ink-2 hoverable:text-ink">
            Open module
          </Link>
        </div>
      )}
    </Tile>
  );
}

function GoalTile({ className }: { className?: string }) {
  const q = useSessions();
  return (
    <QueryView q={q} what="Today's goal" loading="Reading today's study">
      {(sessions) => <GoalBody sessions={sessions} className={className} />}
    </QueryView>
  );
}

function GoalBody({ sessions, className }: { sessions: import('../../data/types').StudySession[]; className?: string }) {
  const goal = 15;
  const today = todayMinutes(sessions, new Date());
  const pct = Math.min(1, today / goal);
  // Semicircle gauge: an arc from 180deg to 0deg.
  const R = 80;
  const L = Math.PI * R;
  return (
    <Tile className={className} reveal="tile:goal" title="Today's goal">
      <div className="relative mx-auto mt-4 w-full max-w-[260px]">
        <svg viewBox="0 0 200 112" className="w-full" aria-hidden="true">
          <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--sunk)" strokeWidth="26" strokeLinecap="round" />
          <path
            d="M20 100 A80 80 0 0 1 180 100"
            fill="none"
            stroke="var(--verdigris)"
            strokeWidth="26"
            strokeLinecap="round"
            strokeDasharray={`${L * pct} ${L}`}
          />
        </svg>
        <div className="absolute inset-x-0 bottom-0 text-center">
          <p className="text-[34px] font-semibold leading-none tracking-[-0.03em]">{Math.round(pct * 100)}%</p>
        </div>
      </div>
      <p className="mt-3 text-center text-[13.5px] text-ink-2">
        {today} of {goal} minutes practised today
      </p>
      <p className="mt-auto pt-4 text-center text-[12.5px] text-ink-3">{goal - today > 0 ? `${goal - today} more minutes and today is done.` : 'Done for today.'}</p>
      <Link to="/me#activity" className="hit mx-auto mt-2 text-[13px] font-semibold text-ink-2 hoverable:text-ink">
        When you study
      </Link>
    </Tile>
  );
}

const leftLine = (c: number, f: number) =>
  `${c} class${c === 1 ? '' : 'es'} left${f ? `, ${f} free period${f === 1 ? '' : 's'}` : ''}.`;

/** Today's classes from the class timetable, the free periods, and the student's own blocks. */
function TodayTile({ className }: { className?: string }) {
  const tt = useApp((s) => s.timetable);
  const blocks = useApp((s) => s.studyBlocks);
  const progress = useApp((s) => s.progress);
  const now = new Date();
  const day = now.getDay() as Weekday;
  const rows = dayPlan(tt, day, now, isLab);
  const mine = blocksOn(blocks, day);
  const weakest = examPortion.series2.find((m) => progress[m]?.state === 'shaky') ?? examPortion.series2[0];
  const wCode = weakest ? `${subjectOf(weakest)?.code} ${nodesById.get(weakest)?.code}` : '';
  const hasWeek = Object.values(tt.grid).some((row) => row?.some(Boolean));
  const next = rows.length ? undefined : nextClassDay(tt, now);
  const nextFirst = next ? dayPlan(tt, next.day, undefined, isLab).find((r) => r.slot) : undefined;
  const left = rows.filter((r) => r.state !== 'past');

  return (
    <Tile
      className={className}
      reveal="tile:today"
      title="Today"
      action={
        <Link to="/classroom/timetable" className="hit text-[13px] font-semibold text-ink-2 hoverable:text-ink">
          Week
        </Link>
      }
    >
      {rows.length ? (
        <>
          <p className="text-[13px] text-ink-2">
            {left.length ? leftLine(left.filter((r) => r.slot).length, left.filter((r) => !r.slot).length) : 'Classes are over for today.'}
          </p>
          <ol className="mt-3 space-y-1">
            {rows.map((r) => {
              const info = slotInfo(r.slot);
              return (
                <li
                  key={r.index}
                  aria-current={r.state === 'now' ? 'time' : undefined}
                  className={clsx(
                    'flex items-center gap-3 rounded-[12px] px-2.5 py-1.5',
                    r.state === 'now' && 'bg-ink text-paper',
                    r.state === 'past' && 'text-ink-3',
                  )}
                >
                  <span className={clsx('w-[4.5rem] shrink-0 whitespace-nowrap font-mono text-[12px]', r.state === 'now' ? 'text-paper' : 'text-ink-3')}>{fmtTime(r.start)}</span>
                  {info ? (
                    <span className="min-w-0 flex-1 truncate text-[13.5px]">
                      <span className="font-mono text-[12px] font-semibold">{info.code}</span>
                      <span className={clsx(r.state === 'now' ? 'text-paper' : r.state === 'past' ? 'text-ink-3' : 'text-ink-2')}> {info.lab ? `until ${fmtTime(r.end)}` : info.name}</span>
                    </span>
                  ) : r.state === 'past' || !weakest ? (
                    <span className="flex-1 text-[13px]">Free</span>
                  ) : (
                    <Link to={`/practice/${weakest}`} className={clsx('hit min-w-0 flex-1 truncate text-[13px] font-semibold hoverable:underline', r.state === 'now' ? 'text-paper' : 'text-verdigris-ink')}>
                      Free · revise {wCode}
                    </Link>
                  )}
                  {r.state === 'now' && <span className="font-mono text-[11px] text-paper">now</span>}
                </li>
              );
            })}
          </ol>
        </>
      ) : !hasWeek ? (
        <StateView kind="empty" compact title="No timetable yet" body="Anyone in your class can set the week. It shows here once it is in." primary={{ label: 'Set the timetable', to: '/classroom/timetable' }} />
      ) : (
        <p className="mt-1 text-[14px] leading-snug">
          No classes today.
          {next && nextFirst && (
            <span className="text-ink-2">
              {' '}
              {next.inDays === 1 ? 'Tomorrow' : DAY_NAMES[next.day]} starts with {slotInfo(nextFirst.slot)?.code} at {fmtTime(nextFirst.start)}.
            </span>
          )}
        </p>
      )}
      {mine.length > 0 && (
        <div className="mt-4 border-t border-rule pt-3">
          <p className="text-[12px] text-ink-3">Your plan</p>
          {mine.map((b) => (
            <p key={b.id} className="mt-1 text-[13.5px]">
              <span className="font-mono text-[12px] text-ink-3">{fmtTime(b.start)}</span>{' '}
              {b.nodeId ? `${subjectOf(b.nodeId)?.code} ${nodesById.get(b.nodeId)?.code}` : 'Study'}, {b.minutes} min
              <span className="text-ink-3"> until {fmtTime(endOf(b))}</span>
            </p>
          ))}
        </div>
      )}
    </Tile>
  );
}

// ---------- Row 2: coming up, guide, focus ----------

function ComingUpTile({ className }: { className?: string }) {
  const done = useApp((s) => s.done);
  const toggleDone = useApp((s) => s.toggleDone);
  const cards = useApp((s) => s.noticeCards);
  const rows = [
    ...deadlines
      .filter((d) => d.id !== 'd4' && daysUntil(d.due) >= -1)
      .map((d) => ({ id: d.id, title: d.title, due: d.due, when: format(new Date(d.due), 'EEE d MMM'), src: messagesById.get(d.sourceMessageId)?.source, seenVia: 0, cardId: undefined as string | undefined })),
    // Notices the student pasted and confirmed. Shown in the class's zone, the way the card was read.
    ...cards
      .filter((c) => c.due && daysUntil(c.due.start) >= -1)
      .map((c) => ({ id: `n-${c.id}`, title: c.title, due: c.due!.start, when: formatWhen(c.due!, new Date().getFullYear()), src: undefined, seenVia: c.seenVia, cardId: c.id })),
  ].sort((a, b) => Date.parse(a.due) - Date.parse(b.due));

  return (
    <Tile className={className} reveal="tile:comingUp" title="Coming up" action={<Link to="/classroom" className="hit text-[13px] font-semibold text-ink-2 hoverable:text-ink">All</Link>}>
      {rows.length === 0 && (
        <StateView kind="empty" compact title="Nothing coming up" body="Deadlines and notices from your class show up here." primary={{ label: 'Paste a notice', to: '/classroom' }} />
      )}
      <ul className="mt-2 space-y-2">
        {rows.map((d) => {
          const left = daysUntil(d.due);
          const isDone = !!done[d.id];
          const src = d.src;
          const urgency = isDone ? 1 : Math.max(0.08, 1 - left / 7);
          return (
            <li key={d.id} className={clsx('flex items-center gap-3 rounded-[16px] border p-3', isDone ? 'border-rule bg-paper' : 'border-rule')}>
              <DaysRing value={urgency} label={isDone ? '' : String(Math.max(left, 0))} done={isDone} />
              <span className="min-w-0 flex-1">
                <span className={clsx('line-clamp-2 text-[14px] font-medium leading-snug', isDone && 'text-ink-3 line-through')}>{d.title}</span>
                <span className="mt-0.5 flex items-center gap-2 text-[12px] text-ink-3">
                  {d.when}
                  {src && src.kind !== 'native' && <SourceTag kind={src.kind} />}
                  {d.cardId && <SeenVia itemId={d.cardId} count={d.seenVia} title={d.title} />}
                </span>
              </span>
              <button
                onClick={() => toggleDone(d.id)}
                aria-pressed={isDone}
                aria-label={isDone ? `Mark ${d.title} not done` : `Mark ${d.title} done`}
                className={clsx('hit grid h-8 w-8 shrink-0 place-items-center rounded-full border', isDone ? 'border-verdigris bg-verdigris text-paper' : 'border-rule text-ink-3 hoverable:border-ink-3 hoverable:text-ink')}
              >
                <Icon name="check" size={15} />
              </button>
            </li>
          );
        })}
      </ul>
    </Tile>
  );
}

/** Days left, as a ring that closes as the date gets near. */
function DaysRing({ value, label, done }: { value: number; label: string; done: boolean }) {
  const R = 15;
  const C = 2 * Math.PI * R;
  return (
    <span className="relative grid h-10 w-10 shrink-0 place-items-center">
      <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="20" cy="20" r={R} fill="none" stroke="var(--sunk)" strokeWidth="4" />
        <circle cx="20" cy="20" r={R} fill="none" stroke={done ? 'var(--verdigris)' : 'var(--ink-2)'} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${C * value} ${C}`} />
      </svg>
      <span className="font-mono text-[12px] font-semibold">{label}</span>
    </span>
  );
}

function GuideTile({ className }: { className?: string }) {
  const navigate = useNavigate();
  const progress = useApp((s) => s.progress);
  const notes = useApp((s) => s.notes);
  const notToday = useApp((s) => s.notToday);
  const tone = useApp((s) => s.tone);
  const pressNotToday = useApp((s) => s.pressNotToday);
  const openSheet = useApp((s) => s.openSheet);
  const note = pencilNote({ progress, notes, notToday, tone });
  const askNode = note.nodeId ?? 'daa-m3';
  // The heading names the module, so the sentence starts after it: "is still shaky, ..." becomes "Still shaky, ...".
  const rest = note.after.replace(/^\s*is\s+/, '').replace(/^\s*,?\s*/, '');
  const body = note.nodeId ? rest.charAt(0).toUpperCase() + rest.slice(1) : `${note.before}${note.mark}${note.after}`;

  return (
    <Tile className={className} reveal="tile:guide" title={<><Spark /> Your guide</>}>
      <div className="mt-2 flex flex-1 flex-col rounded-[18px] bg-paper p-4">
        {note.nodeId && (
          <p className="flex items-center gap-2.5 text-[15px] font-semibold">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-copper-soft text-copper-ink">
              <Icon name="practice" size={16} />
            </span>
            Revise {note.mark.trim()}
          </p>
        )}
        <p className="mt-3 font-read text-[16.5px] italic leading-[1.5] text-ink">{body}</p>
        {note.nodeId && (
          <button onClick={() => navigate(`/practice/${note.nodeId}`)} className="btn btn-primary mt-auto w-full justify-center [margin-top:auto]">
            Start, {note.minutes ?? 15} min
          </button>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-[13px]">
        <button onClick={pressNotToday} className="hit font-semibold text-ink-2 hoverable:text-ink">
          Not today
        </button>
        <button onClick={() => openSheet({ kind: 'ask', nodeId: askNode })} className="hit font-semibold text-ink-2 hoverable:text-ink">
          Ask your class instead
        </button>
      </div>
    </Tile>
  );
}

function Spark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="text-verdigris">
      <path d="M12 2l2.2 6.3L20.5 10.5l-6.3 2.2L12 19l-2.2-6.3L3.5 10.5l6.3-2.2z" fill="currentColor" />
      <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" fill="currentColor" opacity=".6" />
    </svg>
  );
}

function FocusTile({ className }: { className?: string }) {
  const navigate = useNavigate();
  const progress = useApp((s) => s.progress);
  const notes = useApp((s) => s.notes);
  const notToday = useApp((s) => s.notToday);
  const tone = useApp((s) => s.tone);
  const note = pencilNote({ progress, notes, notToday, tone });
  const id = note.nodeId ?? 'daa-m3';
  const node = nodesById.get(id);
  const p = progress[id];
  const right = mastery(id, progress);
  const tried = (p?.right ?? 0) + (p?.wrong ?? 0);
  const kept = knowledge.filter((k) => k.nodeId === id).length;
  const ticks = 24;
  const filled = Math.round((right / 100) * ticks);

  return (
    <Tile
      className={className}
      reveal="tile:focus"
      title={
        <span className="flex min-w-0 items-center gap-2">
          <span className="font-mono text-[12px] text-ink-3">{subjectOf(id)?.code} {node?.code}</span>
          <span className="truncate">Focus module</span>
        </span>
      }
      action={
        <Link to={`/classroom/${node?.parentId}#${id}`} aria-label="Open module" className="hit grid h-8 w-8 place-items-center rounded-full border border-rule text-ink-2 hoverable:text-ink">
          <Icon name="arrow" size={15} className="-rotate-45" />
        </Link>
      }
    >
      <p className="mt-1 line-clamp-2 text-[15px] font-semibold leading-snug">{node?.name}</p>
      <div className="mt-4 grid grid-cols-3 gap-2 rounded-[16px] border border-rule p-3">
        <FocusStat dot="bg-copper" label="Right" value={`${right}%`} />
        <FocusStat dot="bg-ink-2" label="Tried" value={String(tried)} />
        <FocusStat dot="bg-verdigris" label="Kept" value={String(kept)} />
      </div>
      <div className="mt-5 flex h-9 items-end gap-[3px]" role="img" aria-label={`${right}% right`}>
        {Array.from({ length: ticks }, (_, i) => (
          <span
            key={i}
            className={clsx('flex-1 rounded-full', i === filled - 1 ? 'h-full bg-ink' : i < filled ? 'h-7 bg-copper-soft' : 'h-7 bg-sunk')}
          />
        ))}
      </div>
      <div className="mt-auto grid grid-cols-2 gap-2 pt-5">
        <button onClick={() => navigate(`/practice/${id}`)} className="btn btn-secondary justify-center">
          Practise
        </button>
        <Link to={`/notes?node=${id}`} className="btn btn-tertiary justify-center">
          Read notes
        </Link>
      </div>
    </Tile>
  );
}

function FocusStat({ dot, label, value }: { dot: string; label: string; value: string }) {
  return (
    <span className="leading-tight">
      <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
        <span className={clsx('h-2 w-2 rounded-full', dot)} />
        {label}
      </span>
      <span className="mt-1 block text-[20px] font-semibold">{value}</span>
    </span>
  );
}

// ---------- Row 3: your circle ----------

function CircleTile({ className, showCircle, showAsked }: { className?: string; showCircle: boolean; showAsked: boolean }) {
  const navigate = useNavigate();
  const studying = circle.filter((c) => presence[c.id]?.state === 'studying');
  const byNode = new Map<ID, typeof studying>();
  studying.forEach((c) => {
    const p = presence[c.id];
    if (p.state !== 'studying') return;
    byNode.set(p.nodeId, [...(byNode.get(p.nodeId) ?? []), c]);
  });
  const [topNode, crowd] = [...byNode.entries()].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
  const names = (crowd ?? []).map((c) => peopleById.get(c.id)?.name.split(' ')[0] ?? '');
  const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];

  return (
    <Tile className={className} reveal={showCircle ? 'tile:circle' : 'tile:asked'} title={showCircle ? 'Your circle' : 'Asked you'}>
      <div className={clsx('mt-2 grid gap-6', showCircle && showAsked && 'md:grid-cols-[1fr_2fr]')}>
        {showCircle && !topNode && (
          <StateView kind="empty" compact title="Nobody is studying right now" body="When someone in your circle starts, you will see them here." primary={{ label: 'Practise a module', to: '/classroom' }} />
        )}
        {showCircle && topNode && crowd && (
          <div>
            <div className="flex items-center gap-3">
              <span className="flex -space-x-2">
                {crowd.map((c) => (
                  <span key={c.id} className="rounded-full ring-2 ring-[var(--sheet)]">
                    <Avatar id={c.id} size={30} />
                  </span>
                ))}
              </span>
              <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-verdigris-soft px-2.5 font-mono text-[11px] text-verdigris-ink">
                <span className="h-1.5 w-1.5 rounded-full bg-verdigris" />live
              </span>
            </div>
            <p className="mt-3 text-[14px] leading-snug">
              {who} are on <span className="font-semibold">{subjectOf(topNode)?.code} {nodesById.get(topNode)?.code}</span> right now.
            </p>
            <button onClick={() => navigate(`/practice/${topNode}`)} className="btn btn-secondary mt-3">
              Join them
            </button>
          </div>
        )}
        {showAsked && <AskedYou />}
      </div>
    </Tile>
  );
}

function AskedYou() {
  const [open, setOpen] = useState<string | undefined>();
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [text, setText] = useState('');
  return (
    <div className="min-w-0">
      <h3 className="text-[13px] font-semibold text-ink-2">Asked you · {askedYou.filter((a) => !sent[a.id]).length}</h3>
      {askedYou.length === 0 && (
        <StateView kind="empty" compact title="No questions for you" body="When someone in your class asks about a module you know, it shows up here." primary={{ label: 'Open your subjects', to: '/classroom' }} />
      )}
      <ul className="mt-2 grid gap-3 sm:grid-cols-2">
        {askedYou.map((a) => (
          <li key={a.id} className="rounded-[16px] border border-rule p-3.5">
            <p className="flex items-center gap-2 text-[12px] text-ink-3">
              <Avatar id={a.fromId} size={24} />
              <span className="font-semibold text-ink-2">{peopleById.get(a.fromId)?.name.split(' ')[0]}</span>·
              <span className="font-mono">
                {subjectOf(a.nodeId)?.code} {nodesById.get(a.nodeId)?.code}
              </span>
            </p>
            <p className="mt-1.5 text-[14px] leading-snug">{a.text}</p>
            {sent[a.id] ? (
              <p className="mt-2 text-[12.5px] font-semibold text-verdigris-ink">Sent. If it helps, it gets kept on the module.</p>
            ) : open === a.id ? (
              <form
                className="mt-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (text.trim().length < 4) return;
                  setSent({ ...sent, [a.id]: true });
                  setOpen(undefined);
                  setText('');
                }}
              >
                <textarea
                  autoFocus
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={3}
                  aria-label="Your answer"
                  className="block w-full resize-none rounded-[10px] border border-rule bg-paper px-3 py-2 text-[13.5px] text-ink focus:border-verdigris focus:outline-none"
                />
                <div className="mt-2 flex gap-2">
                  <button className="btn btn-primary">Send answer</button>
                  <button type="button" onClick={() => setOpen(undefined)} className="btn btn-tertiary">
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button onClick={() => { setOpen(a.id); setText(''); }} className="hit mt-2 text-[13px] font-semibold text-ink-2 hoverable:text-ink">
                Answer
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Dot({ state }: { state: 'studying' | 'online' | 'away' | 'offline' }) {
  return (
    <span
      aria-hidden="true"
      className={clsx(
        'absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--sheet)]',
        state === 'studying' ? 'bg-verdigris' : state === 'online' ? 'bg-c-3' : state === 'away' ? 'bg-copper' : 'bg-rule',
      )}
    />
  );
}

import { useMyName } from '../auth/useMyName';
import { ANSWER_DRAFTS_KEY } from '../../data/signout-clear';
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import clsx from 'clsx';
import { deadlines, knowledge, ME } from '../../data/seed';
import { askedYou, circle, examPortion, practiceCards, presence } from '../../data/seed-student';
import { isDue, orderDeck } from '../practice/practice-logic';
import {
  daysUntil,
  examPhrase,
  isLab,
  messagesById,
  nextExam,
  nextPortion,
  modulesOf,
  nodesById,
  peopleById,
  pencilNote,
  slotInfo,
  subjectOf,
  subjects,
  useApp,
} from '../../data/store';
import type { ClassTimetable, ID, ModuleState, StudyBlock, Weekday } from '../../data/types';
import type { NoticeCard } from '../../ingest/notice';
import { lastVisit } from '../../data/device-memory';
import { blocksOn, dayPlan, endOf, nextClassDay, toMin, todayMinutes, weekMinutes } from '../../data/week';
import { useQuery, useSessions } from '../../data/api/hooks';
import { api } from '../../data/api';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { StateView } from '../../ui/StateView';
import { SourceTag } from '../../ui/SourceTag';
import { Segmented, Tile } from '../../ui/Tile';
import { SeenVia } from '../classroom/SeenVia';
import { STATE_LABEL } from '../../ui/ModuleTicks';
import { formatWhen } from '../../ingest/dates';
import { NewChip } from '../reveal/Reveal';
import { useDaily, useReveal, useVisible } from '../reveal/useReveal';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';
import { formatClock, formatDate } from '../../ui/intl';
import { showToast } from '../../ui/Toast';
import { loadNewClass } from '../auth/classStart';
import type { ItemId } from '../../data/reveal';
import {
  LATE_LINE,
  answerHint,
  arc,
  countAt,
  daysRing,
  dueThisWeek,
  examStat,
  firstVisitToday,
  gridPlan,
  heroEyebrow,
  homeGreeting,
  isExamEve,
  periodProgress,
  pickFallback,
  pickResume,
  somethingElseLine,
  sortComingUp,
  studiedStat,
  type GridTile,
  type HeroMode,
  type Stat,
} from './home-logic';
import { FirstRunToday } from './FirstRunToday';
import { HomeNotices } from './HomeCalendar';
import './home.css';

const ShelfTile = lazy(() => import('./ShelfTile'));
const NewClassCard = lazy(() => import('./ClassInviteCards').then((m) => ({ default: m.NewClassCard })));
const JoinRequestsCard = lazy(() => import('./ClassInviteCards').then((m) => ({ default: m.JoinRequestsCard })));

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const linkCls = 'hit text-[13px] font-semibold text-ink-2 hoverable:text-ink';

/**
 * Home answers one question first, "what do I do right now?", then how I stand, then what is coming
 * (docs/specs/apple/home-today.md):
 *  A  greeting, the date in the device's own words, three numbers in a strip
 *  N  the class calendar (issue #11), or the notice composer while the class has posted nothing
 *  B  interrupts, only when they apply (join requests, a class you just started)
 *  C  the one next step, with today's goal ring beside it
 *  D  a 2-column grid that never leaves an empty cell
 * A class with no notes yet gets the first-run block instead of C, so a new student sees a next step, not empty tiles.
 */
export function HomePage() {
  const name = useMyName();
  const first = name ? name.split(' ')[0] : '';
  const v = useVisible('today');
  const t = v.tiles;
  const greeting = homeGreeting(new Date().getHours(), first);
  const files = useQuery((report) => api.notes.list('class', report), [], ['files']);
  const empty = files.status === 'ready' && files.data.files.length === 0;
  const [fresh] = useState(() => loadNewClass());
  const [newClass, setNewClass] = useState(() => !!fresh);
  const [requests, setRequests] = useState(0);
  // One teal fill on screen: while an interrupt card shows its own primary, the next step steps down to secondary.
  const quiet = newClass || requests > 0;
  const exam = nextExam();
  const examDays = exam ? daysUntil(exam.starts) : undefined;

  const present: GridTile[] = [];
  if (t.shelf) present.push('shelf');
  if (t.comingUp) present.push('comingUp');
  if (t.ready) present.push('ready');
  if (t.subjects) present.push('subjects');
  if (t.today) present.push('today');
  const plan = gridPlan(present);
  const tiles: Record<GridTile, (span: boolean) => ReactNode> = {
    shelf: (span) => (
      <Suspense key="shelf" fallback={null}>
        <ShelfTile className={clsx('order-4 lg:order-none', span && 'lg:col-span-2')} portionOnly={isExamEve(examDays)} />
      </Suspense>
    ),
    comingUp: (span) => <ComingUpTile key="comingUp" className={clsx('order-2 lg:order-none', span && 'lg:col-span-2')} />,
    ready: (span) => <ReadinessTile key="ready" className={clsx('order-5 lg:order-none', span && 'lg:col-span-2')} />,
    subjects: (span) => <SubjectsTile key="subjects" className={clsx('order-6 lg:order-none', span && 'lg:col-span-2')} />,
    today: (span) => <TodayTile key="today" className={clsx('order-3 lg:order-none', span && 'lg:col-span-2')} />,
  };

  return (
    <div className="relative mx-auto w-full max-w-[1220px] px-4 pb-14 pt-6 lg:px-8 lg:pt-8">
      <header className="grid items-end gap-5 xl:grid-cols-[1fr_auto]">
        <div className="anim-appear min-w-0 max-lg:pr-12">
          <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.025em] lg:text-[36px]">{greeting.title}</h1>
          <p className="mt-1 text-[14px] text-ink-2">
            {formatDate(new Date())} · {REAL
              ? [realClass.label, realClass.college].filter(Boolean).join(', ')
              : // The demo's seed class, unless the student just started one: then name theirs, not Periyar's.
                fresh?.label
                ? [fresh.label, fresh.college].filter(Boolean).join(', ')
                : 'S5 CSE B, Periyar College'}
          </p>
          {greeting.late && <p className="mt-1 text-[14px] text-ink-2">{LATE_LINE}</p>}
        </div>
        <StatStrip show={t} examDays={examDays} />
        {!v.tabs.me && (
          <Link to="/me" aria-label="Your notebook" className="hit absolute right-4 top-4 rounded-full lg:hidden">
            <Avatar id={ME} name={name} size={34} />
          </Link>
        )}
      </header>

      {/* The class's dates lead (issue #11): the composer while nothing is posted, then the calendar. The demo's seed
          notices belong to the seeded class, not to one the student just started. */}
      <HomeNotices seed={!REAL && !fresh} />

      <Suspense fallback={null}>
        <JoinRequestsCard onCount={setRequests} />
        {newClass && <NewClassCard onHide={() => setNewClass(false)} />}
      </Suspense>

      {empty && !newClass ? (
        <FirstRunToday quiet={requests > 0} />
      ) : (
        !empty && <NextStep v={v} examDays={examDays} quiet={quiet} filesReady={files.status === 'ready'} files={files.status === 'ready' ? files.data.files.map((f) => f.file) : []} />
      )}

      {(plan.length > 0 || t.asked) && (
        <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:items-start">
          {plan.map((p) => tiles[p.tile](p.span))}
          {t.asked && <AskedTile className="order-7 lg:order-none lg:col-span-2" />}
        </div>
      )}
    </div>
  );
}

// ---------- A3: stat strip ----------

// Once per local day: the first Home visit counts its numbers up; later visits (and back-navigation) show them at once.
let counted: boolean | undefined;
const countToday = () => {
  if (counted === undefined) {
    let store: Storage | null = null;
    try {
      store = window.localStorage;
    } catch {
      store = null;
    }
    counted = firstVisitToday(store, new Date()) && !reduced();
  }
  return counted;
};

function CountUp({ n, children }: { n: number; children: (v: number) => ReactNode }) {
  const [run] = useState(() => countToday() && n <= 999);
  const [v, setV] = useState(run ? 0 : n);
  useEffect(() => {
    if (!run) return setV(n);
    let raf = 0;
    const t0 = performance.now() + 120;
    const tick = (now: number) => {
      const p = (now - t0) / 400;
      setV(countAt(n, p));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [n, run]);
  // Screen readers hear the final number once, never the count.
  return (
    <>
      <span aria-hidden="true">{children(v)}</span>
      <span className="sr-only">{children(n)}</span>
    </>
  );
}

function StatStrip({ show, examDays }: { show: Record<string, boolean>; examDays: number | undefined }) {
  const done = useApp((s) => s.done);
  const cards = useApp((s) => s.noticeCards);
  const exam = nextExam();
  const sessions = useSessions();
  // The same rows as Coming up, so the number and the list agree in the demo and signed in.
  const due = dueThisWeek(comingUpRows(cards), done, new Date());
  const mins = sessions.status === 'ready' ? weekMinutes(sessions.data, new Date()).reduce((a, b) => a + b, 0) : undefined;
  const items: { label: string; stat: Stat; to: string; id: ItemId; on: boolean }[] = [
    {
      label: exam?.name || 'Next exam',
      stat: exam && examDays !== undefined ? examStat(examDays, examPhrase(exam, true), formatDate(new Date(exam.starts), { weekday: 'short', day: 'numeric', month: 'short' })) : { value: '-', sub: '' },
      to: '/classroom#exam',
      id: 'tile:statExam' as ItemId,
      on: !!show.statExam,
    },
    { label: 'Due this week', stat: { value: String(due), sub: due === 1 ? 'thing due' : 'things due', n: due }, to: '/classroom', id: 'tile:statDue' as ItemId, on: !!show.statDue },
    { label: 'Studied', stat: studiedStat(mins, sessions.status, new Date()), to: '/me#activity', id: 'tile:statStudied' as ItemId, on: !!show.statStudied },
  ].filter((x) => x.on);
  if (!items.length) return null;
  return (
    <ul className="anim-appear flex min-w-0 divide-x divide-rule" aria-label="This week">
      {items.map((s) => (
        <li key={s.label} className="min-w-0 flex-1 px-4 first:pl-0 last:pr-0 lg:flex-none">
          <Link to={s.to} className="press group block min-w-0 rounded-[10px]">
            <span className="flex items-center gap-1.5 whitespace-nowrap text-[13px] text-ink-2 group-hover:text-ink group-hover:underline">
              {s.label}
              <NewChip id={s.id} />
            </span>
            <span className="mt-1 block whitespace-nowrap text-[20px] font-semibold leading-none tracking-[-0.02em] lg:text-[22px]">
              {s.stat.value === '' ? (
                <span aria-hidden="true" className="skel inline-block h-5 w-9 rounded-[6px] align-middle" />
              ) : s.stat.n !== undefined ? (
                <CountUp n={s.stat.n}>{(v) => s.stat.value.replace(String(s.stat.n), String(v))}</CountUp>
              ) : (
                s.stat.value
              )}
            </span>
            <span className="mt-1 block truncate text-[12px] text-ink-3">{s.stat.sub}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// ---------- C: the one next step ----------

const SERVER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The fallback hero's inputs, read from what Home already holds: class files, class notices, today's timetable. */
function homeFallback(userId: string, since: string | undefined, files: { id: string; title: string; at: string; uploaderId?: string }[], notices: NoticeCard[], tt: ClassTimetable) {
  const now = new Date();
  const row = dayPlan(tt, now.getDay() as Weekday, now, isLab).find((r) => r.slot && r.state !== 'past');
  const info = row ? slotInfo(row.slot) : undefined;
  return pickFallback({
    since,
    me: userId,
    files,
    // Only notices from the server: a card pasted on this device is the student's own, never "new".
    notices: notices.filter((c) => SERVER_ID.test(c.id)),
    next: row && info ? { code: info.code, name: info.name, clock: formatClock(row.state === 'now' ? row.end : row.start), now: row.state === 'now' } : undefined,
  });
}

function NextStep({ v, examDays, quiet, files, filesReady }: { v: ReturnType<typeof useVisible>; examDays: number | undefined; quiet: boolean; filesReady: boolean; files: { id: string; title: string; pages?: number; at: string; uploaderId?: string }[] }) {
  const navigate = useNavigate();
  const t = v.tiles;
  const progress = useApp((s) => s.progress);
  const notes = useApp((s) => s.notes);
  const notToday = useApp((s) => s.notToday);
  const tone = useApp((s) => s.tone);
  const pressNotToday = useApp((s) => s.pressNotToday);
  const openSheet = useApp((s) => s.openSheet);
  const lastRead = useApp((s) => s.lastRead);
  const did = useReveal((s) => s.did);
  const userId = useReveal((s) => s.userId);
  const noticeCards = useApp((s) => s.noticeCards);
  const tt = useApp((s) => s.timetable);
  const daily = useDaily();
  const sessions = useSessions();
  const note = pencilNote({ progress, notes, notToday, tone });
  const resume = pickResume(lastRead, files, new Date());
  const [opening, setOpening] = useState(false);

  const calmGuide = v.calm && !t.guide;
  const mode: HeroMode | 'resume' | undefined =
    isExamEve(examDays) && note.nodeId ? 'exam-eve'
    : t.guide && notToday >= 2 ? 'rest'
    : calmGuide && daily.suggestion ? 'daily'
    : t.guide ? 'guide'
    : resume ? 'resume'
    : undefined;
  // Signed in, past the first week (or with nothing to suggest): one true line instead of a blank Home.
  // Waits for the class files, so "All caught up" never flashes before the newest upload arrives.
  // Read on every signed-in Home visit, whatever the hero shows, so "since your last visit" really means the last one.
  const since = REAL && userId ? lastVisit(userId) : undefined;
  const fallback = !mode && REAL && userId && filesReady ? homeFallback(userId, since, files, noticeCards, tt) : undefined;
  if (!mode && !fallback) return null;

  const goalMin = 15;
  const today = sessions.status === 'ready' ? todayMinutes(sessions.data, new Date()) : undefined;
  const met = today !== undefined && today >= goalMin;
  const eyebrow = fallback ? fallback.eyebrow : mode === 'resume' ? 'Pick up where you left off' : mode === 'daily' && daily.done ? 'Done for today' : heroEyebrow(mode!, examDays, t.goal && met && mode === 'guide');

  // The heading names the module, so the guide's sentence starts after it: "is still shaky, ..." becomes "Still shaky, ...".
  const rest = note.after.replace(/^\s*is\s+/, '').replace(/^\s*,?\s*/, '');
  const guideReason = note.nodeId ? rest.charAt(0).toUpperCase() + rest.slice(1) : note.after.replace(/^\.\s*/, '');
  let title = '';
  let reason = '';
  let cta: { label: string; go: () => void } | undefined;
  if (mode === 'exam-eve' && REAL && note.nodeId) {
    // Signed in there are no practice cards yet, so the eve points at the module's notes, not at practice.
    const nodeId = note.nodeId;
    title = `Revise ${note.mark.trim()}`;
    reason = `${note.before}Go over its notes once more.`;
    cta = { label: 'Open the module', go: () => navigate(`/classroom/${subjectOf(nodeId)?.id ?? ''}#${nodeId}`) };
  } else if (mode === 'exam-eve' || mode === 'guide') {
    title = note.nodeId ? `Revise ${note.mark.trim()}` : `Everything in the portion is${note.mark}`;
    reason = note.nodeId ? `${note.before}${guideReason}` : guideReason;
    if (note.nodeId) cta = { label: `Start, ${note.minutes ?? 15} min`, go: () => navigate(`/practice/${note.nodeId}`, { state: { from: '/today' } }) };
  } else if (mode === 'rest') {
    title = 'Rest counts too.';
    reason = 'Back tomorrow. The guide stays quiet until you open a module yourself.';
  } else if (mode === 'daily' && daily.suggestion) {
    const s = daily.suggestion;
    title = s.title;
    reason = daily.done ? 'Nice. There is a new one tomorrow.' : s.body;
    if (!daily.done)
      cta = {
        label: s.cta,
        go: () => {
          // Opening a place counts as doing it; practice and asking are noticed by the app itself.
          if (s.id === 'openNotes') did('openedNotes');
          if (s.id === 'exam') did('openedClassroom');
          if (s.id === 'timetable') did('openedTimetable');
          if (s.id === 'search') did('searched');
          if (s.action === 'ask') openSheet({ kind: 'ask', nodeId: nextPortion()[0] ?? examPortion.syllabus[0] ?? '' });
          else if (s.to) navigate(s.to);
        },
      };
  } else if (mode === 'resume' && resume) {
    title = resume.title;
    reason = `You stopped on page ${resume.page}. It opens right there.`;
    cta = { label: `Continue, page ${resume.page}`, go: () => navigate(`/notes/${resume.fileId}?page=${resume.page}`) };
  } else if (fallback) {
    title = fallback.title;
    reason = fallback.reason;
    const to = fallback.cta?.to;
    if (fallback.cta && to) cta = { label: fallback.cta.label, go: () => navigate(to) };
  }
  const guided = mode === 'guide' || mode === 'exam-eve' || mode === 'rest';
  const line = guided ? somethingElseLine(notToday) : undefined;
  const askNode = note.nodeId ?? nextPortion()[0] ?? examPortion.syllabus[0] ?? '';

  return (
    <section aria-labelledby="daily-h" className="anim-appear mt-6 grid gap-x-6 rounded-tile border border-rule bg-sheet p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:p-6" data-testid="next-step">
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] font-semibold text-ink-2">{eyebrow}</p>
          {t.goal && <GoalRing minutes={today} goal={goalMin} className="lg:hidden" />}
        </div>
        <div key={`${mode ?? fallback?.kind}-${title}`} className="anim-fade">
          <h2 id="daily-h" className="mt-1 text-[19px] font-semibold leading-snug tracking-[-0.01em] lg:text-[22px]">{title}</h2>
          {reason && <p className={clsx('mt-2 max-w-read leading-[1.5] text-ink', guided ? 'font-read text-[16.5px] italic' : 'text-[14px] text-ink-2')}>{reason}</p>}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          {cta && (
            <button
              onClick={() => {
                setOpening(true);
                cta!.go();
              }}
              className={clsx('btn min-w-[180px] justify-center max-sm:w-full', quiet ? 'btn-secondary' : 'btn-primary')}
            >
              {opening && mode !== 'daily' ? 'Opening…' : cta.label}
            </button>
          )}
          {guided && notToday < 2 && (
            <button onClick={pressNotToday} className={linkCls}>
              Something else
            </button>
          )}
          {guided && !REAL && (
            <button onClick={() => openSheet({ kind: 'ask', nodeId: askNode })} className={linkCls}>
              Ask your class
            </button>
          )}
        </div>
        {line && (
          <p key={line} role="status" className="anim-fade mt-2 text-[13px] text-ink-2">
            {line}
          </p>
        )}
        {resume && mode !== 'resume' && (
          <Link
            to={`/notes/${resume.fileId}?page=${resume.page}`}
            className="press mt-4 inline-flex max-w-full items-center gap-2 rounded-full border border-rule px-3.5 py-2 text-[13px] hoverable:border-ink-3"
            data-testid="resume-pill"
          >
            <Icon name="file" size={14} className="shrink-0 text-ink-3" />
            <span className="shrink-0 text-ink-2">Pick up where you left off</span>
            <span className="min-w-0 truncate font-semibold">
              {resume.title}, p. {resume.page}
            </span>
          </Link>
        )}
        {t.circle && <PresenceLine />}
      </div>
      {t.goal && <GoalRing minutes={today} goal={goalMin} className="max-lg:hidden" big />}
    </section>
  );
}

/** C6: 15 minutes of practice as a small ring. At 0 it draws no arc; met, the centre becomes a check. */
function GoalRing({ minutes, goal, className, big }: { minutes: number | undefined; goal: number; className?: string; big?: boolean }) {
  const R = 16;
  const L = 2 * Math.PI * R;
  const pct = minutes === undefined ? 0 : minutes / goal;
  const a = arc(pct, L);
  const met = minutes !== undefined && minutes >= goal;
  return (
    <div className={clsx('flex shrink-0 flex-col items-center', className)} title="Practice today" data-testid="goal-ring">
      <span
        role="img"
        aria-label={minutes === undefined ? 'Practice today, loading' : `${minutes} of ${goal} minutes practised today`}
        className={clsx('relative grid place-items-center', big ? 'h-10 w-10' : 'h-8 w-8')}
      >
        <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="20" cy="20" r={R} fill="none" stroke="var(--sunk)" strokeWidth="4" />
          {a.draw && (
            <circle
              cx="20"
              cy="20"
              r={R}
              fill="none"
              stroke="var(--ink)"
              strokeWidth="4"
              strokeLinecap={a.cap}
              strokeDasharray={a.dash}
              className="anim-arc"
              style={{ ['--arc-from' as string]: `${L * Math.min(1, pct)}` }}
            />
          )}
        </svg>
        {minutes !== undefined && (met ? <Icon name="check" size={big ? 15 : 13} className="anim-stamp" /> : <span className="font-mono text-[13px] font-semibold">{minutes}</span>)}
      </span>
      {big && <span className="mt-1 whitespace-nowrap text-[12px] text-ink-3">{met ? 'Done for today' : `of ${goal} min`}</span>}
    </div>
  );
}

/** Phone only (the laptop sidebar already lists who is around): who is on which module now. */
function PresenceLine() {
  const navigate = useNavigate();
  const studying = circle.filter((c) => presence[c.id]?.state === 'studying');
  const byNode = new Map<ID, typeof studying>();
  studying.forEach((c) => {
    const p = presence[c.id];
    if (p.state !== 'studying') return;
    byNode.set(p.nodeId, [...(byNode.get(p.nodeId) ?? []), c]);
  });
  const [node, crowd] = [...byNode.entries()].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
  if (!node || !crowd) return null;
  const firstName = peopleById.get(crowd[0].id)?.name.split(' ')[0] ?? '';
  const who = crowd.length === 1 ? `${firstName} is` : `${firstName} and ${crowd.length - 1} other${crowd.length === 2 ? '' : 's'} are`;
  return (
    <p className="anim-appear mt-4 flex items-center gap-2.5 text-[13px] text-ink-2 lg:hidden">
      <span className="flex -space-x-1.5">
        {crowd.slice(0, 3).map((c) => (
          <span key={c.id} className="rounded-full ring-2 ring-[var(--sheet)]">
            <Avatar id={c.id} size={20} />
          </span>
        ))}
      </span>
      <span className="min-w-0 flex-1">
        {who} on {subjectOf(node)?.code} {nodesById.get(node)?.code} now
      </span>
      <button onClick={() => navigate(`/practice/${node}`, { state: { from: '/today' } })} className="hit font-semibold text-ink hoverable:underline">
        Join
      </button>
    </p>
  );
}

// ---------- D6: your subjects ----------

/** Your subjects: the first thing a new student needs. Each opens its modules. */
function SubjectsTile({ className }: { className?: string }) {
  return (
    <Tile className={className} reveal="tile:subjects" title="Your subjects" action={<Link to="/classroom" className={linkCls}>All</Link>}>
      <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
        {subjects().map((s, i) => (
          <li key={s.id} className="anim-appear min-w-0" style={{ animationDelay: `${Math.min(i, 5) * 30}ms` }}>
            <Link to={`/classroom/${s.id}`} className="press group flex items-center gap-3 rounded-[16px] border border-rule p-3 hoverable:bg-paper">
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

// ---------- D3: how ready you are ----------

function mastery(id: ID, progress: Record<ID, { right: number; wrong: number; state: ModuleState }>) {
  const p = progress[id];
  if (!p || p.right + p.wrong === 0) return 0;
  return Math.round((p.right / (p.right + p.wrong)) * 100);
}

function ReadinessTile({ className }: { className?: string }) {
  const navigate = useNavigate();
  const progress = useApp((s) => s.progress);
  const notes = useApp((s) => s.notes);
  const notToday = useApp((s) => s.notToday);
  const tone = useApp((s) => s.tone);
  const cardDue = useApp((s) => s.cardDue);
  // Only cards the schedule says are due today; with none, the line is not shown at all.
  const dueNow = new Date();
  const dueCards = orderDeck(practiceCards, cardDue, dueNow).filter((c) => isDue(cardDue[c.id], dueNow));
  const note = pencilNote({ progress, notes, notToday, tone });
  const exam = nextExam();
  const portionLabel = `${examPhrase(exam, true)} portion`;
  const [scope, setScope] = useState<'portion' | 'all'>('portion');
  const portion = nextPortion();
  const ids = scope === 'portion' ? portion : [...nodesById.values()].filter((n) => n.kind === 'module').map((n) => n.id);
  const mods = ids.map((id) => nodesById.get(id)!).filter(Boolean);
  const [picked, setPicked] = useState<ID | undefined>(note.nodeId);
  const sel = picked && ids.includes(picked) ? picked : note.nodeId;
  const shaky = mods.filter((m) => progress[m.id]?.state === 'shaky').length;
  const ready = portion.length ? Math.round(portion.reduce((a, m) => a + mastery(m, progress), 0) / portion.length) : 0;

  const groups: [string, typeof mods][] = [];
  mods.forEach((m) => {
    const code = subjectOf(m.id)?.code ?? '';
    const g = groups.find((x) => x[0] === code);
    if (g) g[1].push(m);
    else groups.push([code, [m]]);
  });
  const selNode = sel ? nodesById.get(sel) : undefined;
  const p = sel ? progress[sel] : undefined;
  const tried = (p?.right ?? 0) + (p?.wrong ?? 0);
  const kept = sel ? knowledge.filter((k) => k.nodeId === sel).length : 0;
  let i = 0;

  return (
    <Tile
      className={className}
      reveal="tile:ready"
      title={
        <>
          How ready you are
          <NewChip id="tile:statReady" />
        </>
      }
      action={
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { id: 'portion', label: portionLabel },
            { id: 'all', label: 'All modules' },
          ]}
        />
      }
    >
      <p className="text-[13px] text-ink-2">
        <span className="font-mono font-semibold text-ink">{ready}%</span> of {portionLabel}. Right answers per module.{shaky > 0 && <span className="text-copper-ink"> {shaky} not sure yet.</span>}{' '}
        {dueCards.length > 0 && (
          <>
            <Link to={`/practice/${dueCards[0].nodeId}`} state={{ from: '/today' }} className="font-semibold text-ink hoverable:underline">
              {dueCards.length} {dueCards.length === 1 ? 'card' : 'cards'} due today
            </Link>
            .{' '}
          </>
        )}
        Tap a bar.
      </p>
      <div className="mt-5 min-w-0 overflow-x-auto">
        {/* Issue #1: each subject is its own framed lane, named on top, so the split between subjects reads at a glance. */}
        <div key={scope} className="flex gap-2 sm:gap-3" style={{ minWidth: mods.length * 22 + groups.length * 30 }}>
          {groups.map(([code, gm]) => (
            <div key={code} role="group" aria-label={subjects().find((s) => s.code === code)?.name ?? code} className="flex min-w-0 flex-col rounded-[18px] border border-rule bg-paper/40 p-2 sm:p-2.5" style={{ flex: gm.length }} data-testid="ready-lane">
              <span className="mb-2 truncate text-[12.5px] font-semibold text-ink" title={subjects().find((s) => s.code === code)?.name}>
                {code}
              </span>
              <div className="flex h-[160px] items-end gap-1.5 sm:gap-2">
                {gm.map((m) => {
                  const val = mastery(m.id, progress);
                  const st = progress[m.id]?.state ?? 'untouched';
                  const on = m.id === sel;
                  const delay = Math.min(i++ * 15, 300);
                  return (
                    <button
                      key={m.id}
                      onClick={() => setPicked(m.id)}
                      onDoubleClick={() => navigate(`/classroom/${m.parentId}#${m.id}`)}
                      onKeyDown={(e) => {
                        // Enter on the bar already picked opens the module, the same as a double-click.
                        if (e.key === 'Enter' && on) {
                          e.preventDefault();
                          navigate(`/classroom/${m.parentId}#${m.id}`);
                        }
                      }}
                      aria-label={`${code} ${m.code} ${m.name}: ${val}% right, ${STATE_LABEL[st]}`}
                      aria-pressed={on}
                      className={clsx('hatch relative flex h-full min-w-0 flex-1 flex-col justify-end overflow-hidden rounded-[14px] bg-sunk', on && 'outline outline-2 outline-offset-2 outline-[var(--ink)]')}
                    >
                      {val === 0 && <span className="absolute inset-x-0 bottom-2 text-center font-mono text-[11px] text-ink-3">0</span>}
                      {val > 0 && (
                        <span
                          className={clsx(
                            'anim-bar relative grid w-full place-items-start justify-center rounded-[14px] pt-2',
                            st === 'solid' ? 'bar-solid text-ink' : st === 'shaky' ? 'bg-copper-soft text-copper-ink' : st === 'due' ? 'border border-dashed border-ink-3 bg-sheet text-ink-2' : 'text-ink-3',
                          )}
                          style={{ height: `${Math.max(val, 14)}%`, animationDelay: `${delay}ms` }}
                        >
                          <span className="font-mono text-[11px] font-semibold">{val}%</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex gap-1.5 sm:gap-2">
                {gm.map((m) => (
                  <span key={m.id} className={clsx('min-w-0 flex-1 text-center font-mono text-[11px]', m.id === sel ? 'font-semibold text-ink' : 'text-ink-3')}>
                    <span className="max-sm:hidden">{m.code}</span>
                    <span className="sm:hidden">{m.code?.replace('M', '')}</span>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      {selNode && sel && (
        <div key={sel} className="anim-fade mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-rule pt-3">
          <span className="min-w-0 flex-1 text-[13.5px]">
            <span className="font-mono text-[12px] text-ink-3">
              {subjectOf(sel)?.code} {selNode.code}{' '}
            </span>
            {selNode.name}
          </span>
          <span className="flex gap-4 text-[13px] text-ink-2">
            <span>
              Right <span className="text-[15px] font-semibold text-ink">{mastery(sel, progress)}%</span>
            </span>
            <span>
              Tried <span className="text-[15px] font-semibold text-ink">{tried}</span>
            </span>
            <span>
              Kept <span className="text-[15px] font-semibold text-ink">{kept}</span>
            </span>
          </span>
          <span className="flex items-center gap-3">
            <button onClick={() => navigate(`/practice/${sel}`, { state: { from: '/today' } })} className="btn btn-secondary">
              Practise
            </button>
            <Link to={`/classroom/${selNode.parentId}#${sel}`} className={linkCls}>
              Open module
            </Link>
          </span>
        </div>
      )}
    </Tile>
  );
}

// ---------- D4: today's classes ----------

const leftLine = (c: number, f: number) => `${c} class${c === 1 ? '' : 'es'} left${f ? `, ${f} free period${f === 1 ? '' : 's'}` : ''}.`;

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

/** Today's classes from the class timetable, the free periods, and the student's own blocks. */
function TodayTile({ className }: { className?: string }) {
  const tt = useApp((s) => s.timetable);
  // The same read as the Timetable page, so a block added there shows here at once (and after a reload when signed in).
  const bq = useQuery(() => api.studyBlocks.list(), [], ['blocks']);
  const blocks = bq.status === 'ready' ? bq.data : NO_BLOCKS;
  const progress = useApp((s) => s.progress);
  const now = useMinute();
  const day = now.getDay() as Weekday;
  const rows = dayPlan(tt, day, now, isLab);
  const mine = blocksOn(blocks, day);
  // A free period suggests practice in the demo only: signed in there is no practice yet (#37), so it just says Free.
  const portion = REAL ? [] : nextPortion();
  const weakest = portion.find((m) => progress[m]?.state === 'shaky') ?? portion[0];
  const wCode = weakest ? `${subjectOf(weakest)?.code} ${nodesById.get(weakest)?.code}` : '';
  const hasWeek = Object.values(tt.grid).some((row) => row?.some(Boolean));
  const next = rows.length ? undefined : nextClassDay(tt, now);
  const nextFirst = next ? dayPlan(tt, next.day, undefined, isLab).find((r) => r.slot) : undefined;
  const left = rows.filter((r) => r.state !== 'past');
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const nextDayName = next ? formatDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + next.inDays), { weekday: 'long' }) : '';

  return (
    <Tile className={clsx(className, 'lg:self-start')} reveal="tile:today" title="Today" action={<Link to="/classroom/timetable" className={linkCls}>Week</Link>}>
      {rows.length ? (
        <>
          <p className="text-[13px] text-ink-2">{left.length ? leftLine(left.filter((r) => r.slot).length, left.filter((r) => !r.slot).length) : 'Classes are over for today.'}</p>
          <ol className="mt-3 space-y-1">
            {rows.map((r) => {
              const info = slotInfo(r.slot);
              const isNow = r.state === 'now';
              return (
                <li
                  key={r.index}
                  aria-current={isNow ? 'time' : undefined}
                  className={clsx('relative flex items-center gap-3 overflow-hidden rounded-[12px] px-2.5 py-1.5 transition-colors duration-[var(--dur-slow)]', isNow && 'bg-ink text-paper', r.state === 'past' && 'text-ink-3')}
                >
                  <span className={clsx('w-[4.5rem] shrink-0 whitespace-nowrap font-mono text-[12px]', isNow ? 'text-paper' : 'text-ink-3')}>{formatClock(r.start)}</span>
                  {info ? (
                    <span className="min-w-0 flex-1 truncate text-[13.5px]">
                      <span className="font-mono text-[12px] font-semibold">{info.code}</span>
                      <span className={clsx(isNow ? 'text-paper' : r.state === 'past' ? 'text-ink-3' : 'text-ink-2')}> {info.lab ? `until ${formatClock(r.end)}` : info.name}</span>
                    </span>
                  ) : r.state === 'past' || !weakest ? (
                    <span className="flex-1 text-[13px]">Free</span>
                  ) : (
                    <Link to={`/practice/${weakest}`} state={{ from: '/today' }} className={clsx('hit min-w-0 flex-1 truncate text-[13px] font-semibold hoverable:underline', isNow ? 'text-paper' : 'text-ink')}>
                      Free · revise {wCode}
                    </Link>
                  )}
                  {isNow && <span className="font-mono text-[12px] text-paper">now</span>}
                  {isNow && (
                    <span aria-hidden="true" className="now-line absolute bottom-0 left-0 h-[2px] bg-paper/60" style={{ width: `${periodProgress(r.start, r.end, nowMin) * 100}%` }} />
                  )}
                </li>
              );
            })}
          </ol>
        </>
      ) : !hasWeek ? (
        <StateView kind="empty" compact title="No timetable yet" body="Anyone in your class can set the week. It shows here once it is in." secondary={{ label: 'Set the timetable', to: '/classroom/timetable' }} />
      ) : (
        <p className="mt-1 text-[14px] leading-snug">
          No classes today.
          {next && nextFirst && (
            <span className="text-ink-2">
              {' '}
              {next.inDays === 1 ? 'Tomorrow' : nextDayName} starts with {slotInfo(nextFirst.slot)?.code} at {formatClock(nextFirst.start)}.
            </span>
          )}
        </p>
      )}
      {mine.length > 0 && (
        <div className="mt-4 border-t border-rule pt-3">
          <p className="text-[12px] text-ink-3">Your plan</p>
          {mine.map((b) => (
            <p key={b.id} className={clsx('mt-1 text-[13.5px]', toMin(endOf(b)) <= nowMin && 'text-ink-3')}>
              <span className="font-mono text-[12px] text-ink-3">{formatClock(b.start)}</span> {b.nodeId ? `${subjectOf(b.nodeId)?.code} ${nodesById.get(b.nodeId)?.code}` : 'Study'}, {b.minutes} min
              <span className="text-ink-3"> until {formatClock(endOf(b))}</span>
            </p>
          ))}
        </div>
      )}
    </Tile>
  );
}

// ---------- D2: coming up ----------

const HOLD_MS = 600;

/** Coming up's rows, unsorted: the seeded deadlines (demo) and the class's dated notices. "Due this week" counts these. */
function comingUpRows(cards: NoticeCard[]) {
  return [
    ...deadlines
      .filter((d) => d.id !== 'd4' && daysUntil(d.due) >= -1)
      .map((d) => ({ id: d.id, title: d.title, due: d.due, when: formatDate(new Date(d.due), { weekday: 'short', day: 'numeric', month: 'short' }), src: messagesById.get(d.sourceMessageId)?.source, seenVia: 0, cardId: undefined as string | undefined, wide: false })),
    // Notices the student pasted and confirmed. Shown in the class's zone, the way the card was read.
    ...cards
      .filter((c) => c.due && daysUntil(c.due.start) >= -1)
      .map((c) => ({ id: `n-${c.id}`, title: c.title, due: c.due!.start, when: formatWhen(c.due!, new Date().getFullYear()), src: undefined, seenVia: c.seenVia, cardId: c.id, wide: !!c.layer && c.layer !== 'class' })),
  ];
}

function ComingUpTile({ className }: { className?: string }) {
  const done = useApp((s) => s.done);
  const toggleDone = useApp((s) => s.toggleDone);
  const cards = useApp((s) => s.noticeCards);
  // Rows ticked a moment ago stay put for the settle beat, then sink; `settled` replays the drop-in once.
  const [holding, setHolding] = useState<ReadonlySet<string>>(new Set());
  const [settled, setSettled] = useState<string | undefined>();
  // One hold timer per row, so unticking during the hold cancels that row's settle drop.
  const timers = useRef(new Map<string, number>());
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const rows = sortComingUp(comingUpRows(cards), done, holding);
  const flip = useFlip(rows.map((r) => r.id).join('|'));

  const tick = (id: string, title: string) => {
    const was = !!done[id];
    toggleDone(id);
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    const release = () =>
      setHolding((h) => {
        if (!h.has(id)) return h;
        const n = new Set(h);
        n.delete(id);
        return n;
      });
    if (was) {
      release();
      return;
    }
    const r = reduced();
    if (!r) {
      setHolding((h) => new Set(h).add(id));
      timers.current.set(
        id,
        window.setTimeout(() => {
          timers.current.delete(id);
          release();
          setSettled(id);
        }, HOLD_MS),
      );
    }
    showToast({ text: 'Marked done', detail: title, undo: () => useApp.getState().done[id] && useApp.getState().toggleDone(id) });
  };

  return (
    <Tile className={className} reveal="tile:comingUp" title="Coming up" action={<Link to="/classroom" className={linkCls}>All</Link>}>
      {rows.length === 0 && (
        <StateView kind="empty" compact title="Nothing due this week." body="When someone in your class pastes a deadline, it lands here." secondary={{ label: 'Paste a notice', to: '/classroom' }} />
      )}
      <ul className="mt-2 space-y-2">
        {rows.map((d, i) => {
          const left = daysUntil(d.due);
          const isDone = !!done[d.id];
          const ring = daysRing(left, isDone);
          return (
            <li
              key={d.id}
              ref={flip(d.id)}
              className={clsx('anim-appear flex items-center gap-3 rounded-[16px] border border-rule p-3 transition-colors hoverable:border-ink-3', isDone && 'bg-paper', settled === d.id && 'anim-settle')}
              style={{ animationDelay: settled === d.id ? undefined : `${Math.min(i, 5) * 30}ms` }}
            >
              <DaysRing pct={ring.pct} label={ring.label} late={ring.late} done={isDone} />
              <span className="min-w-0 flex-1">
                <span className={clsx('line-clamp-2 text-[14px] font-medium leading-snug transition-colors', isDone && 'text-ink-3')}>
                  <span className="strike" data-on={isDone}>
                    {d.title}
                  </span>
                </span>
                <span className="mt-0.5 flex items-center gap-2 text-[12px] text-ink-3">
                  {d.when}
                  {d.src && d.src.kind !== 'native' && <SourceTag kind={d.src.kind} />}
                  {d.cardId && <SeenVia itemId={d.cardId} count={d.seenVia} title={d.title} wide={d.wide} />}
                </span>
              </span>
              <button
                onClick={() => tick(d.id, d.title)}
                aria-pressed={isDone}
                aria-label={isDone ? `Mark ${d.title} not done` : `Mark ${d.title} done`}
                className={clsx(
                  'hit press grid h-8 w-8 shrink-0 place-items-center rounded-full border [--press-scale:0.92]',
                  isDone ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-3 hoverable:border-ink-3 hoverable:text-ink',
                )}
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

/**
 * FLIP for a reordering list: when the order key changes, every row that moved starts from where it was and glides to
 * its new place (--dur-base, --ease-out). Off under reduced motion: rows simply move.
 */
function useFlip(orderKey: string) {
  const els = useRef(new Map<string, HTMLElement>());
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const before = tops.current;
    const after = new Map<string, number>();
    els.current.forEach((el, id) => after.set(id, el.getBoundingClientRect().top));
    if (!reduced()) {
      els.current.forEach((el, id) => {
        const dy = (before.get(id) ?? after.get(id)!) - after.get(id)!;
        if (!dy) return;
        el.style.transition = 'none';
        el.style.translate = `0 ${dy}px`;
        void el.offsetHeight;
        el.style.transition = 'translate var(--dur-base) var(--ease-out)';
        el.style.translate = '0 0';
      });
    }
    tops.current = after;
  }, [orderKey]);
  return (id: string) => (el: HTMLElement | null) => {
    if (el) els.current.set(id, el);
    else els.current.delete(id);
  };
}

/** Days left, as a ring that closes as the date gets near. Done fills it in ink with a check; late turns it red. */
function DaysRing({ pct, label, late, done }: { pct: number; label: string; late: boolean; done: boolean }) {
  const R = 15;
  const C = 2 * Math.PI * R;
  const a = arc(pct, C);
  return (
    <span className="relative grid h-10 w-10 shrink-0 place-items-center">
      <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="20" cy="20" r={R} fill="none" stroke="var(--sunk)" strokeWidth="4" />
        {a.draw && (
          <circle
            cx="20"
            cy="20"
            r={R}
            fill="none"
            stroke={late ? 'var(--bad)' : done ? 'var(--ink)' : 'var(--ink-2)'}
            strokeWidth="4"
            strokeLinecap={a.cap}
            strokeDasharray={a.dash}
            className="transition-[stroke-dasharray,stroke] duration-[var(--dur-slow)] ease-[var(--ease-out)]"
          />
        )}
      </svg>
      {done ? <Icon name="check" size={14} className="anim-fade" /> : <span className={clsx('font-mono text-[12px] font-semibold', late && 'text-bad-ink')}>{label}</span>}
    </span>
  );
}

// ---------- D5: asked you ----------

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

function AskedTile({ className }: { className?: string }) {
  const [open, setOpen] = useState<string | undefined>();
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState(readDrafts);
  const [hint, setHint] = useState<string | undefined>();
  const waiting = askedYou.filter((a) => !sent[a.id]).length;
  const setDraft = (id: string, text: string) => {
    const next = { ...drafts, [id]: text };
    if (!text) delete next[id];
    setDrafts(next);
    writeDrafts(next);
  };
  return (
    <Tile className={className} reveal="tile:asked" title={waiting ? `Asked you · ${waiting}` : 'Asked you'}>
      {waiting === 0 ? (
        <p className="text-[13.5px] text-ink-2">Nobody is waiting on you.</p>
      ) : (
        <ul className="mt-2 grid gap-3 sm:grid-cols-2">
          {askedYou.map((a, i) => {
            const fromName = peopleById.get(a.fromId)?.name.split(' ')[0] ?? 'them';
            const where = `${subjectOf(a.nodeId)?.code} ${nodesById.get(a.nodeId)?.code}`;
            const text = drafts[a.id] ?? '';
            return (
              <li key={a.id} className="anim-appear rounded-[16px] border border-rule p-3.5 transition-colors hoverable:border-ink-3" style={{ animationDelay: `${Math.min(i, 5) * 30}ms` }}>
                <p className="flex items-center gap-2 text-[12px] text-ink-3">
                  <Avatar id={a.fromId} size={24} />
                  <span className="font-semibold text-ink-2">{fromName}</span>·<span className="font-mono">{where}</span>
                </p>
                <p className="mt-1.5 text-[14px] leading-snug">{a.text}</p>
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
                      <button className="btn btn-secondary">Send answer</button>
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
                    className="hit mt-2 text-[13px] font-semibold text-ink-2 hoverable:text-ink"
                  >
                    {text ? 'Finish your answer' : 'Answer'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Tile>
  );
}


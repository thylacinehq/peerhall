import { useMyName } from '../auth/useMyName';
import { Suspense, lazy, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import clsx from 'clsx';
import { ME } from '../../data/seed';
import { circle, examPortion, presence } from '../../data/seed-student';
import { daysUntil, examPhrase, isLab, nextExam, nextPortion, nodesById, peopleById, pencilNote, slotInfo, subjectOf, useApp } from '../../data/store';
import type { ClassTimetable, ID, Weekday } from '../../data/types';
import type { NoticeCard } from '../../ingest/notice';
import { lastVisit } from '../../data/device-memory';
import { dayPlan, todayMinutes } from '../../data/week';
import { useQuery, useSessions } from '../../data/api/hooks';
import { api } from '../../data/api';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { Skel } from '../../ui/Skeleton';
import { useDaily, useReveal, useVisible } from '../reveal/useReveal';
import { REAL } from '../../data/mode';
import { formatClock, localDay } from '../../ui/intl';
import { loadNewClass } from '../auth/classStart';
import { LATE_LINE, arc, heroEyebrow, homeGreeting, isExamEve, pickFallback, pickResume, somethingElseLine, type HeroMode } from './home-logic';
import { FirstRunToday } from './FirstRunToday';
import { HomeNotices } from './HomeCalendar';
import { AskedTile, TodayTile, useWide } from './HomeAside';
import '../../ui/frame.css';
import './home.css';

const ShelfTile = lazy(() => import('./ShelfTile'));
const NewClassCard = lazy(() => import('./ClassInviteCards').then((m) => ({ default: m.NewClassCard })));
const JoinRequestsCard = lazy(() => import('./ClassInviteCards').then((m) => ({ default: m.JoinRequestsCard })));

const linkCls = 'hit text-[14px] font-semibold text-ink-2 hoverable:text-ink';

/**
 * Home answers one question first, "what do I do right now?", then what is coming (approved mockup, 2026-12-28):
 *  1  interrupts, only when they apply (join requests, a class you just started)
 *  2  the one next step, the first and largest card, with the only teal button
 *  3  the add bar and the class calendar (issue #11)
 *  4  Read next
 * Today's classes and questions asked of you sit in the laptop sidebar (HomeAside); a phone has no sidebar, so there
 * they follow the calendar. A class with no notes yet gets the first-run block instead of 2.
 */
export function HomePage() {
  const name = useMyName();
  const v = useVisible('today');
  const t = v.tiles;
  const wide = useWide();
  const files = useQuery((report) => api.notes.list('class', report), [], ['files']);
  const empty = files.status === 'ready' && files.data.files.length === 0;
  const [fresh] = useState(() => loadNewClass());
  const [newClass, setNewClass] = useState(() => !!fresh);
  const [requests, setRequests] = useState(0);
  // One teal fill on screen: while an interrupt card shows its own primary, the next step steps down to secondary.
  const quiet = newClass || requests > 0;
  const exam = nextExam();
  const examDays = exam ? daysUntil(exam.starts) : undefined;
  const top = (eyebrow?: string) => <HeroTop first={name ? name.split(' ')[0] : ''} eyebrow={eyebrow} examDays={t.statExam ? examDays : undefined} />;

  return (
    <div data-home={files.status} className="home relative w-full px-4 pb-14 pt-5 lg:p-[var(--gut)]">
      {!v.tabs.me && (
        <div className="home-me mb-3 flex justify-end lg:hidden">
          <Link to="/me" aria-label="Your notebook" className="hit rounded-full">
            <Avatar id={ME} name={name} size={34} />
          </Link>
        </div>
      )}
      <Suspense fallback={null}>
        <JoinRequestsCard onCount={setRequests} />
        {newClass && <NewClassCard onHide={() => setNewClass(false)} />}
      </Suspense>

      {empty ? (
        <>
          <div className={clsx(quiet && 'mt-5')}>{top()}</div>
          {!newClass && <FirstRunToday quiet={requests > 0} />}
        </>
      ) : (
        <NextStep v={v} top={top} examDays={examDays} quiet={quiet} loading={files.status === 'loading'} filesReady={files.status === 'ready'} files={files.status === 'ready' ? files.data.files.map((f) => f.file) : []} />
      )}

      {/* The demo's seed notices belong to the seeded class, not to one the student just started. */}
      <HomeNotices seed={!REAL && !fresh} today={localDay(new Date())} />

      {!wide && t.today && <TodayTile className="mt-5" />}
      {t.shelf && (
        <Suspense fallback={null}>
          <ShelfTile className="mt-5" portionOnly={isExamEve(examDays)} />
        </Suspense>
      )}
      {!wide && t.asked && <AskedTile className="mt-5" />}
    </div>
  );
}

/** The hero's one quiet line: hello and what the card is, with the next exam on the right. Never red, never copper. */
function HeroTop({ first, eyebrow, examDays }: { first: string; eyebrow?: string; examDays: number | undefined }) {
  const greeting = homeGreeting(new Date().getHours(), first);
  const exam = nextExam();
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[14px] text-ink-2">
      <div className="flex flex-wrap items-baseline gap-x-2.5">
        <h1>{greeting.title}</h1>
        {eyebrow && (
          <>
            <span aria-hidden="true" className="text-ink-3">/</span>
            <p>{eyebrow}</p>
          </>
        )}
      </div>
      {exam && examDays !== undefined && examDays >= 0 && (
        <Link to="/classroom#exam" className="hit hoverable:text-ink" data-testid="hero-exam">
          {examPhrase(exam, true)} {examDays > 1 && 'in '}
          <span className="font-semibold text-ink">{examDays === 0 ? 'today' : examDays === 1 ? 'tomorrow' : `${examDays} days`}</span>
        </Link>
      )}
      {greeting.late && <p className="w-full">{LATE_LINE}</p>}
    </div>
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

const HERO = 'hero anim-appear rounded-tile border border-rule bg-sheet p-5 lg:p-8';

function NextStep({ v, top, examDays, quiet, files, filesReady, loading }: { v: ReturnType<typeof useVisible>; top: (eyebrow?: string) => ReactNode; loading: boolean; examDays: number | undefined; quiet: boolean; filesReady: boolean; files: { id: string; title: string; pages?: number; at: string; uploaderId?: string }[] }) {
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
  if (!mode && !fallback) {
    // The card holds its place while the class files load, so nothing below it jumps.
    return loading ? (
      <section aria-busy="true" className={clsx(HERO, quiet && 'mt-5')}>
        {top()}
        <Skel w="55%" h={34} r={10} className="mt-5" />
        <Skel w="75%" h={16} className="mt-4" />
        <Skel w={150} h={46} r={23} className="mt-6" />
      </section>
    ) : (
      <div className={clsx(quiet && 'mt-5')}>{top()}</div>
    );
  }

  const goalMin = 15;
  const today = sessions.status === 'ready' ? todayMinutes(sessions.data, new Date()) : undefined;
  const eyebrow = fallback ? fallback.eyebrow : mode === 'resume' ? 'Pick up where you left off' : mode === 'daily' && daily.done ? 'Done for today' : heroEyebrow(mode!, examDays);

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
    // The exam and its countdown (note.before) already sit at the top right of this card.
    reason = guideReason;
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
    <section aria-labelledby="daily-h" className={clsx(HERO, quiet && 'mt-5')} data-testid="next-step">
      {top(eyebrow)}
      <div className="mt-3 flex items-start justify-between gap-6">
        <div key={`${mode ?? fallback?.kind}-${title}`} className="anim-fade min-w-0">
          <h2 id="daily-h" className="text-[26px] font-semibold leading-[1.2] tracking-[-0.02em] lg:text-[36px]">{title}</h2>
          {reason && <p className={clsx('mt-3 max-w-[36em]', guided ? 'font-read text-[17px] leading-[1.5] text-ink lg:text-[19px]' : 'text-[15px] text-ink-2')}>{reason}</p>}
        </div>
        {t.goal && <GoalRing minutes={today} goal={goalMin} />}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-x-7 gap-y-3">
        {cta && (
          <button
            onClick={() => {
              setOpening(true);
              cta!.go();
            }}
            className={clsx('btn h-[46px] min-w-[145px] px-7 text-[15px] max-sm:w-full', quiet ? 'btn-secondary' : 'btn-primary')}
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
        <p key={line} role="status" className="anim-fade mt-3 text-[13px] text-ink-2">
          {line}
        </p>
      )}
      {resume && mode !== 'resume' && (
        <Link to={`/notes/${resume.fileId}?page=${resume.page}`} className="press press-wide group mt-6 flex items-center gap-3 border-t border-rule pt-4 text-[14px] text-ink-2 hoverable:text-ink" data-testid="resume-pill">
          <Icon name="file" size={16} className="shrink-0" />
          <span className="min-w-0 flex-1 lg:truncate">
            Pick up where you left off:{' '}
            <span className="font-semibold text-ink">
              {resume.title}, page {resume.page}
            </span>
          </span>
          <Icon name="chevron" size={16} className="shrink-0" />
        </Link>
      )}
      {t.circle && <PresenceLine />}
    </section>
  );
}

/** 15 minutes of practice as a ring. At 0 it draws no arc; met, the centre becomes a check. */
function GoalRing({ minutes, goal }: { minutes: number | undefined; goal: number }) {
  const R = 16;
  const L = 2 * Math.PI * R;
  const pct = minutes === undefined ? 0 : minutes / goal;
  const a = arc(pct, L);
  const met = minutes !== undefined && minutes >= goal;
  return (
    <div className="flex shrink-0 flex-col items-center" title="Practice today" data-testid="goal-ring">
      <span
        role="img"
        aria-label={minutes === undefined ? 'Practice today, loading' : `${minutes} of ${goal} minutes practised today`}
        className="relative grid h-14 w-14 place-items-center lg:h-[76px] lg:w-[76px]"
      >
        <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="20" cy="20" r={R} fill="none" stroke="var(--fill)" strokeWidth="4" />
          {a.draw && (
            <circle
              cx="20"
              cy="20"
              r={R}
              fill="none"
              stroke="var(--ink-2)"
              strokeWidth="4"
              strokeLinecap={a.cap}
              strokeDasharray={a.dash}
              className="anim-arc"
              style={{ ['--arc-from' as string]: `${L * Math.min(1, pct)}` }}
            />
          )}
        </svg>
        {minutes !== undefined && (met ? <Icon name="check" size={24} className="anim-stamp" /> : <span className="text-[18px] font-bold tabular-nums lg:text-[24px]">{minutes}</span>)}
      </span>
      <span className="mt-1 whitespace-nowrap text-[13px] text-ink-2">{met ? 'Done for today' : `of ${goal} min`}</span>
    </div>
  );
}

/** Phone only: who in your circle is on which module now. */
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

import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import { REAL } from '../../data/mode';
import { notesOf } from '../../data/notes-of';
import { realClass, useRealData } from '../../data/real-boot';
import { otherCourses } from '../../data/seed';
import { pastQuestions } from '../../data/seed-pyq';
import { modulesOf, nodesById, peopleById, slotInfo, subjectOf, subjects, useApp } from '../../data/store';
import type { KNode } from '../../data/types';
import { timetableStamp } from '../../data/week';
import { formatDate } from '../../ui/intl';
import { plural } from '../../ui/plural';
import { MessageButton } from '../messages/MessageButton';
import { useWide } from '../home/HomeAside';
import { ModuleSquares } from './ModuleSquares';
import { TEACHER } from './classNotices';
import { useClassFeed, useQuestionsRev } from './class-feed';
import { nowShort } from './stream-logic';
import '../../ui/frame.css';
import '../home/home.css';
import './class.css';

/** How many people the demo class has. A signed-in class asks the server. */
const DEMO_CLASS_SIZE = 62;

/**
 * The laptop sidebar of every /classroom page, in Home's frame: a white card that says where you are, what is in it,
 * then the subjects. On a subject's own pages the first two cards are about that subject; on the timetable the third
 * says who set the week and lets anyone change it. The order and the widths never change, only the contents.
 */
export function ClassSide() {
  const { pathname } = useLocation();
  // A phone has no sidebar, so its reads are not made there either.
  if (!useWide()) return null;
  const at = pathname.match(/^\/classroom\/([^/]+)/)?.[1];
  const node = at ? nodesById.get(at) : undefined;
  const subject = node?.kind === 'subject' ? node : undefined;
  return (
    <aside aria-label={subject ? subject.name : 'Your class'} className="home-side">
      {subject ? <SubjectCards s={subject} /> : <ClassCards />}
      {at === 'timetable' ? <WeekCard /> : <Subjects current={subject?.id} />}
    </aside>
  );
}

/** One row of a sidebar card: the place, and a quiet fact about it on the right. */
function Row({ to, on, fact, children }: { to: string; on?: boolean; fact?: ReactNode; children: ReactNode }) {
  return (
    <Link to={to} aria-current={on ? 'page' : undefined} className="side-row">
      <span className="min-w-0 truncate">{children}</span>
      {fact && <span className="side-fact">{fact}</span>}
    </Link>
  );
}

// ---------- the class ----------

/** Members of the class. Null until known, or when the server does not say: then no number is shown. */
function useClassSize(): number | null {
  const q = useQuery(() => (REAL ? api.files.reach().then((r) => r.classMembers) : Promise.resolve(DEMO_CLASS_SIZE)), []);
  return REAL ? (q.status === 'ready' ? q.data : null) : DEMO_CLASS_SIZE;
}

function ClassCards() {
  const { pathname } = useLocation();
  const size = useClassSize();
  const { fresh } = useClassFeed();
  return (
    <div>
      <div className="now-card">
        <p className="flex justify-between gap-3 text-[13px] font-semibold">
          <span>Your class</span>
          {size !== null && <span>{plural(size, 'student')}</span>}
        </p>
        <p className="now-code">{REAL ? realClass.label || 'Your class' : 'S5 CSE B'}</p>
        <p className="text-[14.5px] leading-snug">{REAL ? realClass.college : 'Periyar College of Engineering'}</p>
      </div>
      <nav aria-label="In your class" className="home-side-card">
        <p className="mb-1 text-[13px] text-ink-2">In your class</p>
        <Row to="/classroom" on={pathname === '/classroom' || pathname === '/classroom/'} fact={fresh.length > 0 && `${fresh.length} new`}>
          Latest
        </Row>
        {api.questions && <QuestionsRow path={pathname} />}
        <TimetableRow on={pathname === '/classroom/timetable'} />
        <Row to="/messages">{size !== null && size > 1 ? plural(size - 1, 'classmate') : 'Classmates'}</Row>
      </nav>
    </div>
  );
}

function QuestionsRow({ path }: { path: string }) {
  const rev = useQuestionsRev((s) => s.rev);
  // Read again on every page change: a question asked or answered on another page changes the count.
  const q = useQuery(() => api.questions!.counts({ reach: 'class' }), [rev, path]);
  const needs = q.status === 'ready' ? q.data.needs : 0;
  return (
    <Row to="/classroom/questions" on={path.startsWith('/classroom/questions')} fact={needs > 0 && `${needs} ${needs === 1 ? 'needs' : 'need'} an answer`}>
      All questions
    </Row>
  );
}

function TimetableRow({ on }: { on: boolean }) {
  const tt = useApp((s) => s.timetable);
  const known = useRealData().status === 'ready';
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  // What is on now, from any class page. On the timetable itself the grid already shows it.
  const fact = !tt.periods.length ? known && 'not set yet' : ((!on && nowShort(tt, slotInfo, now)) || 'this week');
  return (
    <Row to="/classroom/timetable" on={on} fact={fact}>
      Timetable
    </Row>
  );
}

// ---------- a subject ----------

function SubjectCards({ s }: { s: KNode }) {
  const teacher = TEACHER[s.id] ? peopleById.get(TEACHER[s.id]) : undefined;
  const files = notesOf(s.id).files.length;
  const years = new Set(pastQuestions.filter((q) => subjectOf(q.nodeId)?.id === s.id).map((q) => q.year)).size;
  const mods = modulesOf(s.id).length;
  return (
    <div>
      <div className="now-card">
        <p className="flex justify-between gap-3 text-[13px] font-semibold">
          <span>Subject</span>
          {mods > 0 && <span>{plural(mods, 'module')}</span>}
        </p>
        <p className="now-code">{s.code ?? s.name}</p>
        {s.code && <p className="text-[14.5px] leading-snug">{s.name}</p>}
      </div>
      <nav aria-label="In this subject" className="home-side-card">
        <p className="mb-1 text-[13px] text-ink-2">In this subject</p>
        {teacher ? (
          <MessageButton personId={teacher.id} name={teacher.name} className="side-row">
            <span className="min-w-0 truncate">{teacher.name}</span>
            <span className="side-fact">teaches it</span>
          </MessageButton>
        ) : (
          <p className="side-row text-ink-2">Teacher not on Peerhall yet</p>
        )}
        <Row to={`/notes?node=${encodeURIComponent(s.id)}`} fact={files ? plural(files, 'file') : 'none yet'}>
          Notes
        </Row>
        {years > 0 && (
          <Row to={`/search?q=${encodeURIComponent(`${s.code ?? s.name} past paper`)}`} fact={plural(years, 'year')}>
            Past papers
          </Row>
        )}
        <Row to="/classroom">Back to your class</Row>
      </nav>
    </div>
  );
}

// ---------- the subjects ----------

/**
 * One row per subject. In the demo a square per module says how practice went. Signed in there is no practice yet
 * (#37), so the row says how many files the class has for it instead of squares that would never fill.
 */
function Subjects({ current }: { current?: string }) {
  // The syllabus is read again after an elective is picked or the class moves on; the list below follows it.
  useQuery(() => api.syllabus(), [], ['syllabus']);
  const known = useRealData().status === 'ready';
  const list = subjects();
  const longest = list.map((s) => modulesOf(s.id)).sort((a, b) => b.length - a.length)[0] ?? [];
  const range = !REAL && longest.length > 1 ? `${longest[0].code} to ${longest[longest.length - 1].code}` : '';
  return (
    <nav aria-labelledby="side-subj" className="home-side-card home-side-ask">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="side-subj" className="text-[18px] font-bold leading-tight tracking-[-0.01em]">Subjects</h2>
        <span className="text-[13px] text-ink-2">{list.length > 0 && (REAL ? 'Notes' : range)}</span>
      </div>
      {/* Until the class is read, an empty list says nothing: this card is up before the page is. */}
      {list.length === 0 ? known && (
        <p className="mt-2 text-[13.5px] text-ink-2">
          {REAL ? "Your class's syllabus is not on Peerhall yet. Subjects appear here as soon as it is." : 'Your class has no syllabus on Peerhall yet.'}
        </p>
      ) : (
        <div className="mt-2">
          {list.map((s) => {
            const mods = modulesOf(s.id);
            const files = REAL ? notesOf(s.id).files.length : 0;
            return (
              <Link key={s.id} to={`/classroom/${s.id}`} title={s.name} aria-current={s.id === current ? 'page' : undefined} className="side-row" data-fill="">
                <span className="side-code">{s.code}</span>
                <span className="min-w-0 truncate text-ink-2">{s.name}</span>
                {REAL ? (
                  <span className="side-fact">{files ? plural(files, 'file') : 'none yet'}</span>
                ) : (
                  <ModuleSquares mods={mods} className="side-fact" />
                )}
              </Link>
            );
          })}
        </div>
      )}
      {otherCourses.length > 0 && (
        <details className="side-more">
          <summary className="hit">Other courses, {otherCourses.length}</summary>
          <ul>
            {otherCourses.map((c) => (
              <li key={c.name}>
                {c.name} <span className="text-ink-2">{[c.how, c.credits > 0 && plural(c.credits, 'credit'), c.code].filter(Boolean).join(', ')}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </nav>
  );
}

// ---------- the timetable's own card ----------

/** Who set the week, and the way to change it. The page reads ?edit, so the button works from here. */
function WeekCard() {
  const { search } = useLocation();
  const q = useQuery(() => api.timetable.get(), [], ['timetable']);
  const editing = new URLSearchParams(search).has('edit');
  if (q.status !== 'ready') return null;
  const { tt, setByName, editableBy } = q.data;
  const set = tt.periods.length > 0 && tt.days.length > 0;
  return (
    <section aria-labelledby="side-week" className="home-side-card home-side-ask">
      <h2 id="side-week" className="text-[18px] font-bold leading-tight tracking-[-0.01em]">{set ? 'Something changed?' : 'Not set yet'}</h2>
      <p className="mt-2 text-[14px] text-ink-2">{timetableStamp(tt, setByName, (iso) => formatDate(new Date(iso), { day: 'numeric', month: 'short' }))}</p>
      {set && editableBy !== 'none' && (
        <Link to={editing ? '/classroom/timetable' : '/classroom/timetable?edit'} replace className="btn answer-btn mt-3.5">
          {editing ? 'Done editing' : editableBy === 'member' ? 'Edit the week' : 'Edit my copy'}
        </Link>
      )}
    </section>
  );
}

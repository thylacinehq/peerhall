import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import clsx from 'clsx';
import { otherCourses } from '../../data/seed';
import { examPhrase, marginOf, markFor, modulesOf, nextExam, nextPortion, nodesById, peopleById, subjects, useApp } from '../../data/store';
import { notesOf } from '../../data/notes-of';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import { PageHeader } from '../../ui/Bento';
import type { NoticeCard } from '../../ingest/notice';
import { Tick, STATE_LABEL } from '../../ui/ModuleTicks';
import { SourceTag } from '../../ui/SourceTag';
import { SeenVia } from './SeenVia';
import { ElectivePicks } from './ElectivePicks';
import { StageCard } from './StageCard';
import { confirmCard, isServerId, pullNotices, removeCard } from './notice-sync';
import { explain } from '../../data/api/errors';
import { ME } from '../../data/seed';
import { MessageButton } from '../messages/MessageButton';
import { useWide } from '../home/HomeAside';
import { Icon } from '../../ui/Icon';
import { ago } from '../../ui/time';
import { formatDate } from '../../ui/intl';
import { showToast } from '../../ui/Toast';
import { ImportChatSheet } from './ImportChat';
import { StateView } from '../../ui/StateView';
import { FlagSheet } from '../../ui/FlagSheet';
import { InviteClassmates } from './InviteClassmates';
import { formatWhen } from '../../ingest/dates';
import { KIND_LABEL } from '../../ingest/notice';
import { TEACHER } from './classNotices';
import { ClassAddBar, type AddMode } from './ClassAddBar';
import { ErrorBox } from '../../ui/QueryView';
import { ExamCard, NewNotice, QuietLead, examLeads } from './ClassLead';
import { ClassQuestions } from './ClassQuestions';
import { useClassFeed, type FeedItem } from './class-feed';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';
import { canRemove, isWide, nowStrip } from './stream-logic';
import '../../ui/frame.css';
import '../home/home.css';
import './class.css';

const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Class answers one question: what did my class say that I need to act on? It is Home's frame with other contents: one
 * lead card (the newest notice not read yet, then the next exam), the bar that takes a question or a notice, and the
 * notices beside the questions. What a class needs only now and then (its exam while notices wait, the elective picks,
 * the invite) sits under them. A laptop has the subjects in the sidebar (ClassSide); a phone has them on the page.
 */
export function ClassroomPage() {
  const wide = useWide();
  const subs = subjects();
  const { all, fresh, done, since, gotIt } = useClassFeed();
  const [importing, setImporting] = useState(false);
  const onImport = useCallback(() => setImporting(true), []);
  // While the bar is open its own button is the one teal button in view; the lead card's steps down.
  const [mode, setMode] = useState<AddMode | null>(null);
  // Someone else's notice that looks wrong goes to a moderator (flag_item), not to the legal Report form.
  const [flagging, setFlagging] = useState<string | null>(null);
  const [arrived, setArrived] = useState<Arrival | null>(null);
  const onAdded = useCallback((id: string, from?: DOMRect) => setArrived({ id, from }), []);
  // A pick from an elective basket changes the subject list; render the page again with it.
  const [, setPicked] = useState(0);
  const onPicked = useCallback(() => setPicked((n) => n + 1), []);
  // Opening the class reads its notices again, so a classmate's post shows without a reload. The demo has no server.
  const pull = useQuery(pullNotices, []);
  // Until that read is back, a class with no notices here may still have some: say so, not "nothing yet".
  const unread = REAL && all.length === 0 && pull.status !== 'ready' ? pull : undefined;

  // With no syllabus there is nothing to place a notice on yet; the chat import still works.
  const canAdd = !(REAL && subs.length === 0);
  const top = fresh[0];
  const quiet = mode !== null;
  const name = REAL ? realClass.label || 'Your class' : 'S5 CSE B';
  const got = () => {
    const last = fresh.length === 1;
    gotIt(top.id);
    // The button goes with the last notice: focus moves to the card that takes its place.
    if (last) requestAnimationFrame(() => document.getElementById('lead-h')?.focus({ preventScroll: true }));
  };

  return (
    <div className="w-full px-4 pb-14 pt-5 lg:p-[var(--gut)]">
      {wide ? (
        <h1 className="sr-only">{name}</h1>
      ) : (
        <>
          <PageHeader
            title={name}
            sub={<span className="line-clamp-2">{REAL ? [realClass.college, realClass.termLabel && !realClass.label?.startsWith(realClass.termLabel) ? realClass.termLabel : ''].filter(Boolean).join(' · ') : 'Periyar College of Engineering · Computer Science, semester 5 · KTU 2024 scheme · 62 students'}</span>}
            pill={
              <Link to="/classroom/timetable" className="btn btn-secondary">
                Timetable
              </Link>
            }
          />
          <NowLine />
        </>
      )}
      {REAL && <div className="class-top"><StageCard onMoved={onPicked} /></div>}

      <div className={wide ? undefined : 'mt-4'}>
        {top ? (
          <NewNotice item={top} left={fresh.length} done={done} since={since} quiet={quiet} onGot={got} onWrong={() => setFlagging(top.id)} />
        ) : examLeads() ? (
          <ExamCard lead quiet={quiet} />
        ) : unread ? (
          unread.status === 'error' ? <ErrorBox what="The class notices" error={unread.error} retry={unread.retry} /> : <StateView kind="loading" label="Reading your class's notices" />
        ) : (
          <QuietLead total={all.length} quiet={quiet} cta={canAdd ? { label: 'Paste a notice', go: () => setMode('notice') } : { label: 'Import class chat', go: onImport }} />
        )}
      </div>

      {canAdd && <ClassAddBar mode={mode} onMode={setMode} onImport={onImport} onAdded={onAdded} />}

      <div className="feed mt-5 rounded-tile border border-rule bg-sheet p-5 lg:p-6" data-two={api.questions ? '' : undefined}>
        <Notices unread={!!unread} items={top ? all.filter((i) => i.id !== top.id) : all} fresh={new Set(fresh.map((i) => i.id))} arrived={arrived} onSettled={() => setArrived(null)} onFlag={setFlagging} />
        {api.questions && <ClassQuestions />}
      </div>

      <div className="class-more mt-5">
        {top && <ExamCard quiet />}
        <ElectivePicks onChange={onPicked} quiet />
        {!wide && <Subjects />}
        {REAL && <InviteClassmates quiet />}
      </div>
      {importing && <ImportChatSheet onClose={() => setImporting(false)} />}
      {flagging && <FlagSheet what="notice" onSend={(r) => api.notices.flag(flagging, r)} onClose={() => setFlagging(null)} />}
    </div>
  );
}

// ---------- Now strip (phone; a laptop has it on the sidebar's Timetable row) ----------

/** "Now · ML, until 10:00 · Next DAA 10:00": the thing checked most during the day, one line, no tap needed. */
function NowLine() {
  const q = useQuery(() => api.timetable.get(), [], ['timetable']);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  if (q.status !== 'ready') return null;
  const s = nowStrip(q.data.tt, q.data.slots, now);
  if (!s) return null;
  return (
    <Link
      to="/classroom/timetable"
      className="press press-wide anim-appear group relative mt-4 flex min-h-11 items-center gap-3 overflow-hidden rounded-tile border border-rule bg-sheet px-4 text-[13px] text-ink-2 hoverable:border-ink-3"
    >
      <span className="line-clamp-2 min-w-0 flex-1 py-2.5">{s.text}</span>
      <Icon name="chevron" size={14} className="shrink-0 text-ink-3 transition-transform duration-[120ms] group-hover:translate-x-0.5" />
      {s.progress !== undefined && (
        <span aria-hidden="true" className="absolute inset-x-4 bottom-1 h-[2px] overflow-hidden rounded-full">
          <span className="anim-fill block h-full origin-left bg-ink-3 transition-[width] duration-[600ms] ease-linear motion-reduce:transition-none" style={{ width: `${Math.round(s.progress * 100)}%` }} />
        </span>
      )}
    </Link>
  );
}

// ---------- Subjects ----------

/** One row per subject: teacher, latest mark, and a chip per module that also says whether it has notes (hatched = none). */
function Subjects() {
  const progress = useApp((s) => s.progress);
  const exam = nextExam();
  const portion = nextPortion();
  const hasExam = portion.length > 0;
  return (
    <section aria-labelledby="subj-h" className="rounded-tile border border-rule bg-sheet p-5">
      <div className="flex items-baseline gap-3 pb-3">
        <h2 id="subj-h" className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
          Subjects
        </h2>
        <span className="text-[12.5px] text-ink-3">{subjects().length}</span>
      </div>
      {/* Two across from md up: the list sits in the wide column now, and one card per row left each one mostly empty. */}
      <ul className="grid gap-2.5 md:grid-cols-2">
        {subjects().map((subj, i) => {
          const mods = modulesOf(subj.id);
          const teacher = TEACHER[subj.id] ? peopleById.get(TEACHER[subj.id]) : undefined;
          const m = marginOf(subj.id);
          const mark = markFor(subj.id);
          const notes = notesOf(subj.id);
          return (
            <li key={subj.id} className="anim-appear rounded-[18px] border border-rule bg-paper p-4 hoverable:border-ink-3" style={{ animationDelay: `${Math.min(i, 5) * 30}ms` }}>
              <Link to={`/classroom/${subj.id}`} className="group flex items-start gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-[12px] font-medium text-ink-3">
                    {subj.code}
                    {subj.course && ` · ${subj.course.code}`}
                    {subj.course?.elective && <span className="font-ui"> · {subj.course.elective} elective</span>}
                  </span>
                  <span className="block text-[clamp(1.05rem,1rem+0.3vw,1.2rem)] font-semibold leading-tight tracking-[-0.01em] group-hover:text-verdigris-ink">
                    {subj.name}
                  </span>
                  <span className="mt-1 block text-[12.5px] text-ink-2">
                    {teacher ? teacher.name : 'Teacher not on Peerhall yet'}
                    <span className="text-ink-3">
                      {mark && ` · ${mark.examName} ${mark.got}/${mark.max}`}
                      {m.doubts.length > 0 && ` · ${m.doubts.length} open doubt${m.doubts.length === 1 ? '' : 's'}`}
                    </span>
                  </span>
                </span>
                <Icon name="chevron" size={17} className="mt-1.5 shrink-0 text-ink-3 transition-transform duration-[120ms] group-hover:translate-x-0.5 group-hover:text-ink" />
              </Link>
              {/* Padding inside the scroller so a chip's focus outline is never clipped by overflow-x. */}
              <ol className="-m-1 mt-2 flex gap-1.5 overflow-x-auto p-1 sm:flex-wrap" aria-label={`${subj.code} modules`}>
                {mods.map((mod) => {
                  const st = progress[mod.id]?.state ?? 'untouched';
                  const inExam = portion.includes(mod.id);
                  const covered = notes.covered.has(mod.id);
                  return (
                    <li key={mod.id}>
                      <Link
                        to={`/classroom/${subj.id}#${mod.id}`}
                        title={`Module ${mod.code?.replace('M', '')}: ${mod.name}. ${STATE_LABEL[st]}${covered ? '' : ', no notes yet'}${hasExam && exam ? (inExam ? `, in ${examPhrase(exam)}` : `, not in ${examPhrase(exam)}`) : ''}`}
                        className={clsx(
                          'hit flex h-8 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[12px] text-ink-2 hoverable:border-ink-3',
                          covered ? 'bg-sheet' : 'hatch bg-sunk',
                          !hasExam || inExam ? 'border-rule' : 'border-dashed border-rule opacity-75',
                        )}
                      >
                        <Tick state={st} size="sm" />
                        {mod.code}
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </li>
          );
        })}
      </ul>
      {subjects().length === 0 && (
        <StateView kind="empty" compact title="No subjects yet" body={REAL ? "Your class's syllabus isn't on Peerhall yet, so there is nothing to place notes or notices on. Invite your classmates. Subjects appear here as soon as the syllabus is loaded." : 'Your class has no syllabus on Peerhall yet. Add notes and they will be placed on it as it arrives.'} primary={REAL ? undefined : { label: 'Add notes', to: '/notes' }} />
      )}
      {subjects().length > 0 && (
        <p className="mt-3 text-[12px] leading-snug text-ink-3">
          Each chip is a module. Hatched means no notes yet.{hasExam && exam ? ` Dashed is outside the ${examPhrase(exam)} portion.` : ''}
        </p>
      )}
      {/* The rest of the timetable's courses, so the list matches what the student actually attends. */}
      {otherCourses.length > 0 && (
        <details className="group mt-3 border-t border-rule pt-1">
          <summary className="hit flex min-h-11 cursor-pointer list-none items-center gap-2 text-[12.5px] font-semibold text-ink-2 hoverable:text-ink [&::-webkit-details-marker]:hidden">
            <Icon name="chevron" size={13} className="transition-transform duration-[180ms] group-open:rotate-90" />
            Other courses · {otherCourses.length}
          </summary>
          <ul className="anim-appear space-y-1 pb-1">
            {otherCourses.map((c) => (
              <li key={c.name} className="flex flex-wrap items-baseline gap-x-2 text-[13px] text-ink-2">
                <span className="text-ink">{c.name}</span>
                <span className="text-[12px] text-ink-3">
                  {c.how}
                  {c.credits > 0 && ` · ${c.credits} credits`}
                  {c.code && <span className="font-mono"> · {c.code}</span>}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

// ---------- The notices ----------

type Arrival = { id: string; from?: DOMRect };
const SHOWN = 4;

/** Every notice but the one in the lead card, newest first. Unread ones keep a stronger edge until "Got it" reaches them. */
function Notices({ unread, items, fresh, arrived, onSettled, onFlag }: { unread: boolean; items: FeedItem[]; fresh: ReadonlySet<string>; arrived: Arrival | null; onSettled: () => void; onFlag: (id: string) => void }) {
  const [more, setMore] = useState(false);
  const section = useRef<HTMLElement>(null);

  // Removing waits out the undo window before it is real (a server card is retracted only then).
  // A refused removal brings the card back with the reason under it, instead of failing out of sight.
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [refused, setRefused] = useState<Record<string, string>>({});
  const remove = (c: NoticeCard) => {
    setHidden((h) => new Set(h).add(c.id));
    setRefused(({ [c.id]: _, ...rest }) => rest);
    const unhide = () => setHidden((h) => ((h = new Set(h)), h.delete(c.id), h));
    const commit = () =>
      removeCard(c).then(unhide, (e: unknown) => {
        unhide();
        setRefused((r) => ({ ...r, [c.id]: `Could not remove it. ${explain(e)}` }));
      });
    showToast({ text: `Removed “${c.title}”`, undo: unhide, onCommit: () => void commit() });
  };
  const left = items.filter((i) => !hidden.has(i.id));
  const shown = more ? left : left.slice(0, SHOWN);

  // A new card arrives where the preview was, then settles into its row, which holds a soft highlight for 1.2s.
  useLayoutEffect(() => {
    if (!arrived) return;
    const row = section.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(arrived.id)}"]`);
    onSettled();
    if (!row) return;
    const to = row.getBoundingClientRect();
    const onScreen = to.top >= 0 && to.bottom <= window.innerHeight;
    if (!onScreen) row.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    if (!reduced() && onScreen && arrived.from && row.animate) {
      row.animate([{ translate: `${arrived.from.left - to.left}px ${arrived.from.top - to.top}px`, opacity: 0.6 }, { translate: '0 0', opacity: 1 }], { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
    const soft = getComputedStyle(document.documentElement).getPropertyValue('--verdigris-soft').trim();
    if (soft && row.animate) row.animate([{ backgroundColor: soft }, { backgroundColor: getComputedStyle(row).backgroundColor }], { duration: 1200, easing: 'linear' });
  }, [arrived, onSettled]);

  return (
    <section ref={section} aria-labelledby="stream-h">
      <div className="mb-3.5 flex items-baseline justify-between gap-3">
        <h2 id="stream-h" className="text-[18px] font-bold leading-tight tracking-[-0.01em]">Notices</h2>
        {left.length > 1 && <span className="text-[13px] text-ink-2">Newest first</span>}
      </div>
      {left.length === 0 ? (
        !unread && <p className="text-[13.5px] text-ink-2">{fresh.size ? 'No other notices yet.' : 'No notices yet.'}</p>
      ) : (
        <ul className="feed-list">
          {shown.map((i, n) => (
            <li key={i.id} data-card={i.card?.id} data-new={fresh.has(i.id) || undefined} className="feed-row anim-appear" style={{ animationDelay: `${Math.min(n, 5) * 30}ms` }}>
              <NoticeRow i={i} isNew={fresh.has(i.id)} refused={refused[i.id]} onRemove={remove} onFlag={onFlag} />
            </li>
          ))}
        </ul>
      )}
      {left.length > SHOWN && (
        <button
          onClick={() => setMore(!more)}
          className="press press-wide mt-2 h-11 w-full rounded-ctl text-[13px] font-semibold text-ink-2 hoverable:bg-sunk hoverable:text-ink"
        >
          {more ? 'Show fewer' : `Show all ${left.length}`}
        </button>
      )}
    </section>
  );
}

const act = 'hit text-[13px] font-semibold text-ink-2 hoverable:text-ink';

function NoticeRow({ i, isNew, refused, onRemove, onFlag }: { i: FeedItem; isNew: boolean; refused?: string; onRemove: (c: NoticeCard) => void; onFlag: (id: string) => void }) {
  const subject = i.subjectId ? nodesById.get(i.subjectId) : undefined;
  const { card: c, chat, msg } = i;
  const poster = msg?.source.originalSender ? peopleById.get(msg.authorId) : undefined;
  return (
    <>
      <p className="feed-title">{i.title}</p>
      {i.rest && <p className="mt-0.5 line-clamp-4 whitespace-pre-line text-[13.5px] text-ink-2">{i.rest}</p>}
      <p className="feed-meta">
        {i.source && <SourceTag kind={i.source} />}
        <span>
          {i.who} · {ago(i.at)}
        </span>
        {isNew && <span className="sr-only">, new</span>}
        {subject?.code && (
          <Link to={`/classroom/${subject.id}`} className="hit font-semibold text-ink hoverable:underline">
            {subject.code}
          </Link>
        )}
        {poster && <span>Brought in by {poster.name}</span>}
        {poster && poster.id !== ME && poster.role !== 'faculty' && <MessageButton personId={poster.id} name={poster.name} className={act} />}
      </p>
      {chat && (
        <p className="feed-meta">
          From chat export{chat.group ? `, ${chat.group}` : ''} · sent {formatDate(new Date(chat.at), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          {chat.text && chat.attachments.length > 0 && <span className="break-all font-mono text-[12px]">{chat.attachments.join(', ')}</span>}
        </p>
      )}
      {c && (
        <p className="feed-meta">
          <span className="font-semibold text-ink">{KIND_LABEL[c.kind]}</span>
          <span>{c.due ? formatWhen(c.due, new Date().getFullYear()) : 'No date'}</span>
          {c.from && <span>from chat export{c.from.group ? `, ${c.from.group}` : ''}</span>}
          {/* Not taken by the server yet (offline, or refused): it is kept here and sent again. */}
          {REAL && !isServerId(c.id) && <span>Only on this device</span>}
          <SeenVia itemId={c.id} count={c.seenVia} title={c.title} wide={isWide(c)} />
          {isServerId(c.id) && !c.seenByMe && !isWide(c) && (
            <button type="button" onClick={() => void confirmCard(c.id).catch((e) => showToast({ text: explain(e) }))} className={act}>
              Looks right
            </button>
          )}
          {canRemove(c) ? (
            <button type="button" onClick={() => onRemove(c)} className={act}>
              Remove
            </button>
          ) : (
            isServerId(c.id) && (
              <button type="button" onClick={() => onFlag(c.id)} className={act}>
                Not right?
              </button>
            )
          )}
        </p>
      )}
      {refused && (
        <p role="alert" className="mt-1 text-[12.5px] text-bad-ink">
          {refused}
        </p>
      )}
    </>
  );
}

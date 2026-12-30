import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import clsx from 'clsx';
import { channels, otherCourses } from '../../data/seed';
import { practiceCards } from '../../data/seed-student';
import { daysUntil, examPhrase, marginOf, markFor, modulesOf, nextExam, nextPortion, nodesById, peopleById, subjects, useApp } from '../../data/store';
import { notesOf } from '../../data/notes-of';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import { PageHeader } from '../../ui/Bento';
import type { Message } from '../../data/types';
import type { ChatNotice } from '../../data/store';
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
import { Icon } from '../../ui/Icon';
import { ago } from '../../ui/time';
import { formatDate } from '../../ui/intl';
import { showToast } from '../../ui/Toast';
import { ImportChatSheet } from './ImportChat';
import { StateView } from '../../ui/StateView';
import { PasteNotice } from './PasteNotice';
import { FlagSheet } from '../../ui/FlagSheet';
import { InviteClassmates } from './InviteClassmates';
import { formatWhen } from '../../ingest/dates';
import { KIND_LABEL } from '../../ingest/notice';
import { TEACHER, classNotices } from './classNotices';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';
import { byline, canRemove, countNew, examStep, isWide, nowStrip, readSeen, seenLabel, writeSeen } from './stream-logic';

export { TEACHER, classNotices };

const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const hasDeck = (id: string) => practiceCards.some((c) => c.nodeId === id);

/**
 * Classroom answers one question: what did my class say that I need to act on? So notices come first, with the
 * composer on top of them, and the subjects (with marks and notes coverage folded into each row) under them. The
 * exam and the invite sit beside them on a laptop and between them on a phone.
 */
export function ClassroomPage() {
  const subs = subjects();
  const [importing, setImporting] = useState(false);
  // While the composer shows a card, its Add is the one teal button in view; the exam card's Practise steps down.
  const [composerLive, setComposerLive] = useState(false);
  const onLive = useCallback((v: boolean) => setComposerLive(v), []);
  // A pick from an elective basket changes the subject list below; render the page again with it.
  const [, setPicked] = useState(0);
  const onPicked = useCallback(() => setPicked((n) => n + 1), []);
  // Opening the class reads its notices again, so a classmate's post shows without a reload. The demo has no server.
  useEffect(() => {
    void pullNotices().catch(() => {});
  }, []);
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-14 pt-5 lg:px-7 lg:pt-7">
      <PageHeader
        title={REAL ? realClass.label || 'Your class' : 'S5 CSE B'}
        sub={<span className="line-clamp-2">{REAL ? [realClass.college, realClass.termLabel && !realClass.label?.startsWith(realClass.termLabel) ? realClass.termLabel : ''].filter(Boolean).join(' · ') : 'Periyar College of Engineering · Computer Science, semester 5 · KTU 2024 scheme · 62 students'}</span>}
        pill={
          <Link to="/classroom/timetable" className="btn btn-secondary">
            Timetable
          </Link>
        }
      />
      <NowLine />

      {/* Laptop: notices then subjects down the wide column, the short cards (stage, exam, electives, invite) beside them.
          The side column used to carry the subjects too and ran far below a short stream, leaving a tall empty
          region on the left (issue #6). The second row is 1fr so the side column's height never pushes the
          subjects away from the stream. Auto-placement does the rest: stream at row 1 left, the side column spans both rows on the right, subjects fall into row 2 left. Phone: one column in source order, so the exam still comes before subjects. */}
      <div data-class-grid="" className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:grid-rows-[auto_1fr] xl:items-start">
        <div className="min-w-0">
          <Stream onImport={() => setImporting(true)} onLive={onLive} composer={!(REAL && subs.length === 0)} />
        </div>
        <aside className="grid min-w-0 gap-4 xl:sticky xl:top-6 xl:row-span-2">
          {REAL && <StageCard onMoved={onPicked} />}
          <ExamCard quiet={composerLive} />
          <ElectivePicks onChange={onPicked} />
          {/* Wide screens: Invite sits in the side column. Phone: it comes after Subjects (below). */}
          {REAL && <div className="hidden xl:block"><InviteClassmates /></div>}
        </aside>
        <div className="min-w-0">
          <Subjects />
        </div>
        {REAL && <div className="min-w-0 xl:hidden"><InviteClassmates /></div>}
      </div>
      {importing && <ImportChatSheet onClose={() => setImporting(false)} />}
    </div>
  );
}

// ---------- Now strip ----------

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

// ---------- Exam ----------

function ExamCard({ quiet }: { quiet: boolean }) {
  const progress = useApp((s) => s.progress);
  const exam = nextExam();
  // Home's exam countdown links to /classroom#exam: land on this card, not the top of the page.
  const { hash } = useLocation();
  const ref = useRef<HTMLElement>(null);
  const shown = !!exam;
  useEffect(() => {
    if (hash === '#exam' && shown) {
      ref.current?.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
    }
  }, [hash, shown]);
  if (!exam) return null;
  // The next exam's own portion: what its notice names (the demo seeds its exam the same way).
  const portion = nextPortion();
  const solid = portion.filter((m) => progress[m]?.state === 'solid').length;
  const step = examStep(REAL, portion, (m) => progress[m]?.state ?? 'untouched', hasDeck);
  const target = step?.id;
  const tCode = target ? `${nodesById.get(nodesById.get(target)?.parentId ?? '')?.code ?? ''} ${nodesById.get(target)?.code ?? ''}`.trim() : '';
  return (
    <section ref={ref} id="exam" aria-labelledby="exam-h" className="scroll-mt-6 rounded-tile border border-rule bg-sheet p-5">
      <h2 id="exam-h" className="text-[15px] font-semibold text-ink">{exam.name || 'Next exam'}</h2>
      <div className="mt-2 flex items-end gap-3">
        <span className="font-mono text-[44px] font-semibold leading-none tracking-[-0.03em] tabular-nums">{daysUntil(exam.starts)}</span>
        <span className="pb-1 text-[13px] leading-tight text-ink-2">
          days left
          <br />
          <span className="text-[12px] text-ink-3">from {formatDate(new Date(exam.starts), { weekday: 'short', day: 'numeric', month: 'short' })}</span>
        </span>
      </div>
      {portion.length > 0 && (
        <div className="mt-4 rounded-[16px] border border-rule bg-paper p-3.5">
          <p className="flex items-baseline gap-2">
            <span className="font-mono text-[20px] font-semibold leading-none">
              {solid}/{portion.length}
            </span>
            <span className="text-[12.5px] text-ink-3">portion modules solid</span>
          </p>
          <div className="mt-2.5 grid gap-1.5">
            {subjects().map((sj) => {
              const mine = portion.filter((m) => nodesById.get(m)?.parentId === sj.id);
              if (!mine.length) return null;
              return (
                <div key={sj.id} className="flex items-center gap-2">
                  <span className="w-10 font-mono text-[12px] text-ink-2">{sj.code}</span>
                  {mine.map((m) => (
                    <Tick key={m} state={progress[m]?.state ?? 'untouched'} />
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {step && (
        <Link to={step.to} state={{ from: '/classroom' }} className={clsx('btn mt-3 h-auto min-h-11 whitespace-normal py-2 text-left', quiet ? 'btn-secondary' : 'btn-primary')}>
          {step.practice ? `Practise ${tCode}, your shakiest` : `Read ${tCode} notes`}
        </Link>
      )}
    </section>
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

// ---------- The stream ----------

type Row = { at: string; m?: Message; c?: ChatNotice };

function Stream({ onImport, onLive, composer }: { onImport: () => void; onLive: (v: boolean) => void; composer: boolean }) {
  const chat = useApp((s) => s.chatNotices);
  const cards = useApp((s) => s.noticeCards);
  const msgs = classNotices();
  // Chat-export items sit in the same list, newest first.
  const all: Row[] = [...msgs.map((m) => ({ at: m.at, m })), ...chat.map((c) => ({ at: c.at, c }))].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const [more, setMore] = useState(false);
  const shown = more ? all : all.slice(0, 5);

  // "New since you looked": the last look is read once per visit, and only moves on after the stream was really seen.
  const [seen] = useState(readSeen);
  const fresh = countNew(all.map((r) => r.at), seen);
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    if (!seen || typeof IntersectionObserver === 'undefined') {
      writeSeen(new Date().toISOString());
      return;
    }
    let t = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        window.clearTimeout(t);
        if (e.isIntersecting) t = window.setTimeout(() => writeSeen(new Date().toISOString()), 2000);
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(t);
    };
  }, [seen]);

  // Removing waits out the undo window before it is real (a server card is retracted only then).
  // A refused removal brings the card back with the reason under it, instead of failing out of sight.
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  // Someone else's notice that looks wrong goes to a moderator (flag_item), not to the legal Report form.
  const [flagging, setFlagging] = useState<NoticeCard | null>(null);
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
  const mine = cards.filter((c) => !hidden.has(c.id));

  // A new card arrives where the preview was, then settles into its row, which holds a soft highlight for 1.2s.
  const [arrived, setArrived] = useState<{ id: string; from?: DOMRect } | null>(null);
  const onAdded = useCallback((id: string, from?: DOMRect) => setArrived({ id, from }), []);
  useLayoutEffect(() => {
    if (!arrived) return;
    const row = section.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(arrived.id)}"]`);
    setArrived(null);
    if (!row) return;
    const to = row.getBoundingClientRect();
    const onScreen = to.top >= 0 && to.bottom <= window.innerHeight;
    if (!onScreen) row.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    if (!reduced() && onScreen && arrived.from && row.animate) {
      row.animate([{ translate: `${arrived.from.left - to.left}px ${arrived.from.top - to.top}px`, opacity: 0.6 }, { translate: '0 0', opacity: 1 }], { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
    const soft = getComputedStyle(document.documentElement).getPropertyValue('--verdigris-soft').trim();
    if (soft && row.animate) row.animate([{ backgroundColor: soft }, { backgroundColor: 'transparent' }], { duration: 1200, easing: 'linear' });
  }, [arrived]);

  const total = all.length + mine.length;
  return (
    <section ref={section} aria-labelledby="stream-h" className="min-w-0 rounded-tile border border-rule bg-sheet p-5 lg:p-6">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pb-3">
        <h2 id="stream-h" className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
          From your class
        </h2>
        <span className="text-[12.5px] text-ink-2">{fresh > 0 ? `${fresh} new` : `${total} notice${total === 1 ? '' : 's'}`}</span>
        {composer && <span className="text-[12.5px] text-ink-3">Nothing you paste is added until you say so.</span>}
      </div>
      {composer && <PasteNotice onImport={onImport} onLive={onLive} onAdded={onAdded} />}
      {total === 0 && (
        <StateView kind="empty" compact title="Nothing from your class yet" body="When someone pastes a notice or imports the class chat, it lands here. You can be first." primary={composer ? undefined : { label: 'Import class chat', onClick: onImport }} />
      )}
      <ul className="max-w-[68ch]">
        {mine.map((c) => (
          <li key={c.id} data-card={c.id} className="anim-appear -mx-2 rounded-[12px] border-b border-rule px-2 py-3.5">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-3">
              <span className="inline-flex h-5 items-center rounded-full bg-sunk px-2 text-[12px] font-semibold text-ink">{KIND_LABEL[c.kind]}</span>
              {c.from && <SourceTag kind="whatsapp" />}
              <span className="font-ui text-[12.5px] font-semibold text-ink">{byline(c)}</span>
              {c.subjectId && (
                <Link to={`/classroom/${c.subjectId}`} className="text-verdigris-ink hoverable:underline">
                  {nodesById.get(c.subjectId)?.code}
                </Link>
              )}
              <SeenVia itemId={c.id} count={c.seenVia} title={c.title} wide={isWide(c)} />
              {isServerId(c.id) && !c.seenByMe && !isWide(c) && (
                <button type="button" onClick={() => void confirmCard(c.id).catch(() => {})} className="hit text-[12px] font-semibold text-verdigris-ink hoverable:underline">
                  Looks right
                </button>
              )}
            </p>
            <p className="mt-1.5 text-[14px] font-medium leading-snug text-ink">{c.title}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12.5px] text-ink-2">
              <span>{c.due ? formatWhen(c.due, new Date().getFullYear()) : 'No date'}</span>
              {c.from && <span className="text-ink-3">from chat export{c.from.group ? `, ${c.from.group}` : ''}</span>}
              {/* Not taken by the server yet (offline, or refused): it is kept here and sent again. */}
              {REAL && !isServerId(c.id) && <span className="text-ink-3">Only on this device</span>}
              {canRemove(c) ? (
                <button onClick={() => remove(c)} className="hit text-[12px] text-ink-3 hoverable:text-ink">
                  Remove
                </button>
              ) : isServerId(c.id) && (
                <button onClick={() => setFlagging(c)} className="hit text-[12px] text-ink-3 hoverable:text-ink">
                  Flag for review
                </button>
              )}
            </p>
            {refused[c.id] && (
              <p role="alert" className="mt-1 text-[12.5px] text-bad-ink">
                {refused[c.id]}
              </p>
            )}
          </li>
        ))}
        {fresh > 0 && seen && (
          <li aria-hidden="true" className="flex items-center gap-3 pt-3 text-[12px] text-ink-2">
            <span className="h-px flex-1 bg-rule" />
            New since you looked, {seenLabel(seen, new Date())}
            <span className="h-px flex-1 bg-rule" />
          </li>
        )}
        {shown.map(({ m, c }, i) => {
          const isNew = i < fresh;
          if (c) return <ChatItem key={c.id} c={c} isNew={isNew} i={i} />;
          if (!m) return null;
          const who = peopleById.get(m.authorId);
          const ch = channels.find((x) => x.id === m.channelId);
          const subj = ch?.nodeId ? nodesById.get(ch.nodeId) : undefined;
          return (
            <li key={m.id} className={clsx('anim-appear border-b border-rule py-3.5 last:border-0', isNew && '-ml-2 border-l-2 border-l-ink-2 pl-2')} style={{ animationDelay: `${Math.min(i, 5) * 30}ms` }}>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-3">
                {m.source.kind !== 'native' && <SourceTag kind={m.source.kind} />}
                <span className="font-ui text-[12.5px] font-semibold text-ink">{m.source.originalSender ?? who?.name}</span>
                <span>{ago(m.at)}</span>
                {isNew && <span className="sr-only">, new</span>}
                {subj?.kind === 'subject' && (
                  <Link to={`/classroom/${subj.id}`} className="text-verdigris-ink hoverable:underline">
                    {subj.code}
                  </Link>
                )}
              </p>
              <p className="mt-1.5 line-clamp-4 text-[14px] leading-relaxed text-ink">{m.body}</p>
              {m.source.originalSender && who && (
                <p className="mt-1 flex items-center gap-1 text-[12px] text-ink-3">Brought in by {who.name}{who.id !== ME && who.role !== 'faculty' && <MessageButton personId={who.id} name={who.name} />}</p>
              )}
            </li>
          );
        })}
      </ul>
      {all.length > 5 && (
        <button
          onClick={() => setMore(!more)}
          className="press press-wide mt-2 h-11 w-full rounded-ctl text-[13px] font-semibold text-ink-2 hoverable:bg-sunk hoverable:text-ink"
        >
          {more ? 'Show fewer' : `Show all ${all.length}`}
        </button>
      )}
      {flagging && <FlagSheet what="notice" onSend={(r) => api.notices.flag(flagging.id, r)} onClose={() => setFlagging(null)} />}
    </section>
  );
}

function ChatItem({ c, isNew, i }: { c: ChatNotice; isNew: boolean; i: number }) {
  return (
    <li className={clsx('anim-appear border-b border-rule py-3.5 last:border-0', isNew && '-ml-2 border-l-2 border-l-ink-2 pl-2')} style={{ animationDelay: `${Math.min(i, 5) * 30}ms` }}>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-3">
        <SourceTag kind="whatsapp" />
        <span className="font-ui text-[12.5px] font-semibold text-ink">{c.author}</span>
        <span>{ago(c.at)}</span>
        {isNew && <span className="sr-only">, new</span>}
      </p>
      {c.text && <p className="mt-1.5 line-clamp-4 whitespace-pre-line [overflow-wrap:anywhere] text-[14px] leading-relaxed text-ink">{c.text}</p>}
      {c.attachments.length > 0 && <p className="mt-1 break-all font-mono text-[12px] text-ink-2">{c.attachments.join(', ')}</p>}
      <p className="mt-1 text-[12px] text-ink-3">
        From chat export{c.group ? `, ${c.group}` : ''} · sent {formatDate(new Date(c.at), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
      </p>
    </li>
  );
}

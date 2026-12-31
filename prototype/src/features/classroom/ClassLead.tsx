import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import clsx from 'clsx';
import { practiceCards } from '../../data/seed-student';
import { daysUntil, examCountdown, modulesOf, nextExam, nextPortion, nodesById, peopleById, slotInfo, subjects, useApp } from '../../data/store';
import { ME } from '../../data/seed';
import { REAL } from '../../data/mode';
import type { ID } from '../../data/types';
import { arc } from '../home/home-logic';
import { MessageButton } from '../messages/MessageButton';
import { SourceTag } from '../../ui/SourceTag';
import { formatDate } from '../../ui/intl';
import { ago } from '../../ui/time';
import { ModuleSquares } from './ModuleSquares';
import { SeenVia } from './SeenVia';
import { sinceLabel, type FeedItem } from './class-feed';
import { confirmCard, isServerId } from './notice-sync';
import { explain } from '../../data/api/errors';
import { showToast } from '../../ui/Toast';
import { examStep, isWide, nowStrip } from './stream-logic';

const HERO = 'hero class-lead anim-appear rounded-tile border border-rule bg-sheet p-5 lg:p-8';
const TITLE = 'class-lead-title text-[26px] font-semibold leading-[1.2] tracking-[-0.02em] lg:text-[36px]';
const linkCls = 'hit text-[14px] font-semibold text-ink-2 hoverable:text-ink';
const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const hasDeck = (id: string) => practiceCards.some((c) => c.nodeId === id);

/** The card's two quiet lines on top: what this is, and a count on the right. */
function Top({ a, b, right }: { a: string; b?: string; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[14px] text-ink-2">
      <p className="flex flex-wrap items-baseline gap-x-2.5">
        <span>{a}</span>
        {b && <span aria-hidden="true" className="text-ink-3">/</span>}
        {b && <span>{b}</span>}
      </p>
      {right && <p>{right}</p>}
    </div>
  );
}

/** Home's ring, with a count in it. `of` is how full it is, 0 to 1. */
function Ring({ n, of, label, aria }: { n: number; of: number; label: string; aria: string }) {
  const R = 16;
  const L = 2 * Math.PI * R;
  const a = arc(of, L);
  return (
    <div className="flex shrink-0 flex-col items-center">
      <span role="img" aria-label={aria} className="relative grid h-14 w-14 place-items-center lg:h-[76px] lg:w-[76px]">
        <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="20" cy="20" r={R} fill="none" stroke="var(--fill)" strokeWidth="4" />
          {a.draw && <circle cx="20" cy="20" r={R} fill="none" stroke="var(--ink-2)" strokeWidth="4" strokeLinecap={a.cap} strokeDasharray={a.dash} className="ring-arc" />}
        </svg>
        <span className="text-[18px] font-bold tabular-nums lg:text-[24px]">{n}</span>
      </span>
      <span aria-hidden="true" className="mt-1 whitespace-nowrap text-[13px] text-ink-2">{label}</span>
    </div>
  );
}

/** "Prof. Meera", "Rahul". Undefined for an office ("Exam Cell, PCE"): nobody reads messages there. */
export function shortName(name: string): string | undefined {
  if (name.includes(',')) return undefined;
  const [a, b] = name.split(/\s+/);
  return /^(Prof|Dr|Mr|Mrs|Ms)\.?$/.test(a) && b ? `${a} ${b}` : a;
}

// ---------- a new notice ----------

/**
 * The newest notice this person has not looked at, one at a time. "Got it" moves to the next; the one just read takes
 * its place in the list under this card, so nothing shows twice and nothing is lost.
 */
export function NewNotice({ item, left, done, since, quiet, onGot, onWrong }: { item: FeedItem; left: number; done: number; since: string; quiet: boolean; onGot: () => void; onWrong: () => void }) {
  const total = left + done;
  const c = item.card;
  const poster = item.msg ? peopleById.get(item.msg.authorId) : undefined;
  const name = poster && poster.id !== ME ? shortName(poster.name) : undefined;
  const subject = item.subjectId ? nodesById.get(item.subjectId) : undefined;
  const confirmable = !!c && isServerId(c.id) && !c.seenByMe && !isWide(c);
  return (
    <section aria-labelledby="lead-h" className={HERO} data-testid="class-lead">
      <Top a={sinceLabel(since, new Date())} b="Notices" right={<>{done + 1} of <span className="font-semibold text-ink">{total} new</span></>} />
      <div className="mt-3 flex items-start justify-between gap-6">
        <div key={item.id} className="anim-fade min-w-0" aria-live="polite">
          <h2 id="lead-h" className={TITLE}>{item.title}</h2>
          {item.rest && <p className="mt-3 line-clamp-4 max-w-[36em] whitespace-pre-line text-[17px] leading-[1.5] text-ink">{item.rest}</p>}
        </div>
        <Ring n={left} of={(done + 1) / total} label="new" aria={`${left} new`} />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-x-7 gap-y-3">
        <button type="button" onClick={onGot} className={clsx('btn h-[46px] min-w-[145px] px-7 text-[15px] max-sm:w-full', quiet ? 'btn-secondary' : 'btn-primary')}>
          {left > 1 ? 'Got it, next one' : 'Got it'}
        </button>
        {confirmable && (
          <button type="button" onClick={() => void confirmCard(c.id).catch((e) => showToast({ text: explain(e) }))} className={linkCls}>
            Looks right
          </button>
        )}
        {poster && name && <MessageButton personId={poster.id} name={poster.name} label={`Message ${name}`} className={linkCls} />}
        <button type="button" onClick={onWrong} className={linkCls}>
          Not right?
        </button>
      </div>
      <div className="class-foot-gap" />
      <div className="class-foot">
        {item.source && <SourceTag kind={item.source} />}
        <span>
          {item.who}, {ago(item.at)}
        </span>
        {subject?.code && (
          <Link to={`/classroom/${subject.id}`} className="hit font-semibold text-ink hoverable:underline">
            {subject.code}
          </Link>
        )}
        {c && <SeenVia itemId={c.id} count={c.seenVia} title={c.title} wide={isWide(c)} />}
        {item.msg?.source.originalSender && poster && <span>Brought in by {poster.name}</span>}
      </div>
    </section>
  );
}

// ---------- the next exam ----------

/** The exam's modules, by subject. In the demo each has its practice square; signed in there is no practice yet (#37). */
function Portion({ portion }: { portion: ID[] }) {
  return (
    <>
      {subjects().map((sj) => {
        const mine = modulesOf(sj.id).filter((m) => portion.includes(m.id));
        if (!mine.length) return null;
        return (
          <span key={sj.id} className="inline-flex items-center gap-1.5">
            <span className="font-mono text-[12px] text-ink-2">{sj.code}</span>
            {REAL ? <span className="text-[13px] text-ink">{mine.map((m) => m.code).join(', ')}</span> : <ModuleSquares mods={mine} />}
          </span>
        );
      })}
    </>
  );
}

/**
 * The next exam. It leads the page once every notice is read (`lead`); while notices wait it is a card further down.
 * Either way it carries #exam, which Home's countdown links to.
 */
export function ExamCard({ lead = false, quiet }: { lead?: boolean; quiet: boolean }) {
  const progress = useApp((s) => s.progress);
  const exam = nextExam();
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
  const code = step ? `${nodesById.get(nodesById.get(step.id)?.parentId ?? '')?.code ?? ''} ${nodesById.get(step.id)?.code ?? ''}`.trim() : '';
  const day = formatDate(new Date(exam.starts), { weekday: 'long', day: 'numeric', month: 'short' });
  const says = REAL || !portion.length ? '' : `${solid} of the ${portion.length} modules in it are solid.`;
  const go = step && (
    <Link to={step.to} state={{ from: '/classroom' }} className={clsx('btn', lead ? 'h-[46px] min-w-[145px] px-7 text-[15px] max-sm:w-full' : 'mt-4', quiet || !lead ? 'btn-secondary' : 'btn-primary')}>
      {step.practice ? `Practise ${code}, your shakiest` : `Read ${code} notes`}
    </Link>
  );
  if (!lead) {
    return (
      <section ref={ref} id="exam" aria-labelledby="exam-h" className="scroll-mt-6 rounded-tile border border-rule bg-sheet p-5 lg:p-6">
        <h2 id="exam-h" className="text-[18px] font-bold leading-tight tracking-[-0.01em]">{examCountdown(exam)}</h2>
        <p className="mt-1.5 text-[14px] text-ink-2">{[`Starts ${day}.`, says].filter(Boolean).join(' ')}</p>
        {portion.length > 0 && <p className="mt-3 flex flex-wrap gap-x-4 gap-y-2"><Portion portion={portion} /></p>}
        {go}
      </section>
    );
  }
  return (
    <section ref={ref} id="exam" aria-labelledby="lead-h" className={clsx(HERO, 'scroll-mt-6')} data-testid="class-lead">
      <Top a="Nothing new from your class" b="Next exam" right={day} />
      <div className="mt-3 flex items-start justify-between gap-6">
        <div className="anim-fade min-w-0">
          <h2 id="lead-h" tabIndex={-1} className={clsx(TITLE, 'focus:outline-none')}>{examCountdown(exam)}</h2>
          <p className="mt-3 max-w-[36em] text-[17px] leading-[1.5] text-ink">{says || (portion.length ? `It covers ${portion.length} modules.` : `It starts ${day}.`)}</p>
        </div>
        {!REAL && portion.length > 0 && <Ring n={solid} of={solid / portion.length} label={`of ${portion.length} solid`} aria={`${solid} of ${portion.length} modules solid`} />}
      </div>
      {go && <div className="mt-6 flex flex-wrap items-center gap-x-7 gap-y-3">{go}</div>}
      {portion.length > 0 && (
        <>
          <div className="class-foot-gap" />
          <div className="class-foot">
            <Portion portion={portion} />
          </div>
        </>
      )}
    </section>
  );
}

// ---------- nothing new, no exam ----------

/** An empty class gets the one thing that starts it; a class that is all read gets what is on now. */
export function QuietLead({ total, quiet, cta }: { total: number; quiet: boolean; cta?: { label: string; go: () => void } }) {
  const tt = useApp((s) => s.timetable);
  const slots = Object.fromEntries(Object.values(tt.grid).flatMap((r) => r ?? []).flatMap((id) => (id && slotInfo(id) ? [[id, slotInfo(id)!]] : [])));
  const now = nowStrip(tt, slots, new Date())?.text;
  return (
    <section aria-labelledby="lead-h" className={HERO} data-testid="class-lead">
      <Top a="Your class" b="Notices" />
      <h2 id="lead-h" tabIndex={-1} className={clsx(TITLE, 'mt-3 focus:outline-none')}>{total ? 'You are up to date' : 'Nothing from your class yet'}</h2>
      <p className="mt-3 max-w-[36em] text-[17px] leading-[1.5] text-ink">
        {total ? (now ? `${now}.` : 'New notices from your class show here first.') : 'When someone pastes a notice or imports the class chat, it lands here. You can be first.'}
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-x-7 gap-y-3">
        {!total && cta && (
          <button type="button" onClick={cta.go} className={clsx('btn h-[46px] min-w-[145px] px-7 text-[15px] max-sm:w-full', quiet ? 'btn-secondary' : 'btn-primary')}>
            {cta.label}
          </button>
        )}
        <Link to="/classroom/timetable" className={linkCls}>
          {tt.periods.length ? 'See the week' : 'Set the timetable'}
        </Link>
      </div>
    </section>
  );
}

/** What the lead card shows when there is no new notice: how soon the exam is, or nothing pressing. */
export const examLeads = () => {
  const e = nextExam();
  return !!e && daysUntil(e.starts) >= 0;
};

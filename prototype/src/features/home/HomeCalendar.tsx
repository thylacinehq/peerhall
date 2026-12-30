import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import clsx from 'clsx';
import { deadlines } from '../../data/seed';
import { exams as seedExams } from '../../data/seed-student';
import { daysUntil, examPhrase, messagesById, nextExam, nodesById, subjectOf, useApp } from '../../data/store';
import { KIND_LABEL, classifyKind } from '../../ingest/notice';
import { classCtx } from '../classroom/noticeCtx';
import { undoCard } from '../classroom/notice-sync';
import { classNotices } from '../classroom/classNotices';
import { PasteNotice } from '../classroom/PasteNotice';
import { Icon } from '../../ui/Icon';
import { formatDate, localDay } from '../../ui/intl';
import { showToast } from '../../ui/Toast';
import {
  addDays,
  byDay,
  calendarItems,
  dateOf,
  dateNotice,
  dayAria,
  homeLead,
  markOf,
  monthGrid,
  nextDays,
  weekStart,
  weekdayNames,
  type CalItem,
} from './calendar-logic';

const ImportChatSheet = lazy(() => import('../classroom/ImportChat').then((m) => ({ default: m.ImportChatSheet })));

const codeOf = (id: string) => nodesById.get(id)?.code;

/** The demo class's seeded deadlines and exam, as the calendar's items. Signed in there are none: notices are all. */
function demoItems(): CalItem[] {
  return [
    ...deadlines
      .filter((d) => d.id !== 'd4')
      .map((d): CalItem => {
        const subj = subjectOf(d.nodeId);
        return { id: d.id, day: localDay(new Date(d.due)), at: d.due, title: d.title, kind: 'due', label: KIND_LABEL[classifyKind(d.title).kind], subject: subj?.code, body: messagesById.get(d.sourceMessageId)?.body };
      }),
    ...seedExams.map((e): CalItem => ({
      id: e.id,
      day: localDay(new Date(e.starts)),
      at: e.starts,
      title: e.name,
      kind: 'exam',
      label: 'Exam',
      subject: e.subjectIds.length === 1 ? codeOf(e.subjectIds[0]) : undefined,
      body: messagesById.get('m1')?.body,
    })),
  ];
}

/**
 * Home's notices block (issue #11). A class that has posted nothing gets the composer as Home's first card, because
 * its notices are what fill the calendar. Once something is posted, the calendar and the next exam lead, and the
 * composer folds to one line above them.
 * `seed` is the demo class's own notices and deadlines; a class the student just started has none.
 */
export function HomeNotices({ seed }: { seed: boolean }) {
  const cards = useApp((s) => s.noticeCards);
  const chat = useApp((s) => s.chatNotices);
  const count = cards.length + chat.length + (seed ? classNotices().length : 0);
  const items = useMemo(() => calendarItems(cards, seed ? demoItems() : [], codeOf), [cards, seed]);
  return <NoticesLead count={count} items={items} />;
}

/** The block itself, given how many notices the class has and its dated items. */
export function NoticesLead({ count, items }: { count: number; items: CalItem[] }) {
  const [importing, setImporting] = useState(false);
  const onImport = useCallback(() => setImporting(true), []);
  // A classmate's first notice can arrive while this person is typing theirs: the box stays until it is empty.
  const [busy, setBusy] = useState(false);
  const lead = useRef(homeLead(count));
  if (!busy) lead.current = homeLead(count);

  return (
    <>
      {lead.current === 'paste' ? (
        <section aria-labelledby="paste-first-h" className="anim-appear mt-6 rounded-tile border border-rule bg-sheet p-5 lg:p-6" data-testid="paste-first">
          <p className="text-[13px] font-semibold text-ink-2">Your class calendar</p>
          <h2 id="paste-first-h" className="mt-1 text-[19px] font-semibold leading-snug tracking-[-0.01em] lg:text-[22px]">
            Paste a notice from your class group
          </h2>
          <p className="mb-4 mt-1 max-w-[68ch] text-[13.5px] text-ink-2">
            Exams, deadlines and holidays in it fill the calendar here, for everyone in the class. Nothing is added until you say so.
          </p>
          <Composer onImport={onImport} onBusy={setBusy} />
        </section>
      ) : (
        <>
          <PasteEntry onImport={onImport} />
          <CalendarTile items={items} />
        </>
      )}
      {importing && (
        <Suspense fallback={null}>
          <ImportChatSheet onClose={() => setImporting(false)} />
        </Suspense>
      )}
    </>
  );
}

const noop = () => {};
function Composer({ onImport, onBusy }: { onImport: () => void; onBusy?: (busy: boolean) => void }) {
  return (
    <div className="paste-host">
      <PasteNotice onImport={onImport} onLive={noop} onAdded={noop} onBusy={onBusy} />
    </div>
  );
}

/** The composer folded to one line. A tap opens the real composer with its field focused. */
function PasteEntry({ onImport }: { onImport: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) box.current?.querySelector<HTMLTextAreaElement>('textarea')?.focus();
  }, [open]);
  if (open) {
    return (
      <div ref={box} className="anim-appear mt-6 rounded-tile border border-rule bg-sheet p-5 lg:p-6" data-testid="paste-open">
        <Composer onImport={onImport} />
        <button type="button" onClick={() => setOpen(false)} className={clsx(linkCls, 'mt-3')}>
          Done
        </button>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      onFocus={() => setOpen(true)}
      className="hit press mt-6 flex w-full items-center gap-3 rounded-tile border border-rule bg-sheet px-5 py-3.5 text-left text-[14.5px] text-ink-2 hoverable:border-ink-3 hoverable:text-ink"
      data-testid="paste-entry"
    >
      <Icon name="clip" size={16} className="shrink-0 text-ink-3" />
      <span className="min-w-0 flex-1 truncate">Paste a notice</span>
      <span className="text-[12px] text-ink-3 max-sm:hidden">Its dates go on the calendar</span>
    </button>
  );
}

const linkCls = 'hit text-[13px] font-semibold text-ink-2 hoverable:text-ink';

/** Month grid on the left (top on a phone), the next 14 days or the tapped day beside it. */
export function CalendarTile({ items, now = new Date(), locale }: { items: CalItem[]; now?: Date; locale?: string }) {
  const today = localDay(now);
  const [view, setView] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [picked, setPicked] = useState<string | undefined>();
  const [adding, setAdding] = useState(false);
  const first = useMemo(() => weekStart(locale), [locale]);
  const days = useMemo(() => byDay(items), [items]);
  const weeks = monthGrid(view.y, view.m, first);
  const names = weekdayNames(first, locale);
  const grid = useRef<HTMLDivElement>(null);
  const exam = nextExam();
  const examIn = exam ? daysUntil(exam.starts) : undefined;

  const shift = (n: number) => setView((v) => ({ y: v.y + Math.floor((v.m + n) / 12), m: (v.m + n + 12) % 12 }));
  const focusable = picked && weeks.flat().includes(picked) ? picked : weeks.flat().includes(today) ? today : weeks.flat().find(Boolean);

  // Arrow keys move a day or a week; the grid is one tab stop.
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, day: string) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = addDays(day, step);
    const d = dateOf(next);
    if (d.getMonth() !== view.m) setView({ y: d.getFullYear(), m: d.getMonth() });
    setPicked(next);
    requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus());
  };

  const list = picked ? days.get(picked) ?? [] : nextDays(items, today);
  const monthName = formatDate(new Date(view.y, view.m, 1), { month: 'long', year: 'numeric' }, locale);

  return (
    <section aria-labelledby="cal-h" className="anim-appear mt-5 rounded-tile border border-rule bg-sheet p-5 lg:p-6" data-testid="home-calendar">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="cal-h" className="text-[17px] font-semibold tracking-[-0.01em]">
          Calendar
        </h2>
        {exam && examIn !== undefined && (
          <p className="text-[13px] text-ink-2" data-testid="cal-next-exam">
            <span className="font-semibold text-ink">{examPhrase(exam, true)}</span>{' '}
            {examIn === 0 ? 'today' : examIn === 1 ? 'tomorrow' : `in ${examIn} days`}, {formatDate(new Date(exam.starts), { weekday: 'short', day: 'numeric', month: 'short' }, locale)}
          </p>
        )}
      </div>

      <div className="cal-wrap mt-4">
        <div className="min-w-0">
          <div className="flex items-center justify-between">
            <p className="text-[14px] font-semibold" aria-live="polite">
              {monthName}
            </p>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => shift(-1)} aria-label="Previous month" className="hit grid h-8 w-8 place-items-center rounded-full text-ink-2 hoverable:text-ink">
                <Icon name="chevron" size={16} className="cal-flip" />
              </button>
              <button type="button" onClick={() => shift(1)} aria-label="Next month" className="hit grid h-8 w-8 place-items-center rounded-full text-ink-2 hoverable:text-ink">
                <Icon name="chevron" size={16} />
              </button>
            </div>
          </div>
          <div className="cal-grid mt-2" ref={grid}>
            {names.map((n) => (
              <abbr key={n.long} title={n.long} className="cal-wd">
                {n.short}
              </abbr>
            ))}
            {weeks.flat().map((day, i) =>
              day ? (
                <button
                  key={day}
                  type="button"
                  data-day={day}
                  tabIndex={day === focusable ? 0 : -1}
                  aria-label={dayAria(day, days.get(day), locale)}
                  aria-pressed={picked === day}
                  aria-current={day === today ? 'date' : undefined}
                  onClick={() => setPicked(picked === day ? undefined : day)}
                  onKeyDown={(e) => onKey(e, day)}
                  className="cal-day"
                  data-today={day === today || undefined}
                  data-past={day < today || undefined}
                >
                  <span>{formatDate(dateOf(day), { day: 'numeric' }, locale)}</span>
                  <i className="cal-mark" data-k={markOf(days.get(day))} aria-hidden="true" />
                </button>
              ) : (
                <span key={`b${i}`} aria-hidden="true" />
              ),
            )}
          </div>
          <p className="cal-key mt-3 text-[12px] text-ink-3" aria-hidden="true">
            <span><i className="cal-mark" data-k="exam" /> Exam</span>
            <span><i className="cal-mark" data-k="due" /> Due</span>
            <span><i className="cal-mark" data-k="other" /> Holiday, other</span>
          </p>
        </div>

        <div className="min-w-0">
          <div className="flex min-h-9 items-center justify-between gap-3">
            <h3 className="text-[14px] font-semibold">{picked ? formatDate(dateOf(picked), { weekday: 'long', day: 'numeric', month: 'long' }, locale) : 'Next 14 days'}</h3>
            {picked && (
              <button type="button" onClick={() => setPicked(undefined)} className={linkCls}>
                Next 14 days
              </button>
            )}
          </div>
          {list.length === 0 ? (
            <p className="mt-2 text-[13px] text-ink-3">{picked ? 'Nothing posted for this day.' : 'Nothing posted for the next two weeks.'}</p>
          ) : (
            <ul className="mt-2 space-y-2" data-testid="cal-list">
              {list.map((it) => (
                <ItemRow key={it.id} it={it} showDay={!picked} locale={locale} today={today} />
              ))}
            </ul>
          )}
          {adding ? (
            <AddDate day={picked && picked >= today ? picked : today} onDone={() => setAdding(false)} />
          ) : (
            <button type="button" onClick={() => setAdding(true)} className={clsx(linkCls, 'mt-3 inline-flex items-center gap-1.5')}>
              Add a date nobody posted
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

/** One dated thing. Opening it shows the notice it came from. */
function ItemRow({ it, showDay, locale, today }: { it: CalItem; showDay: boolean; locale?: string; today: string }) {
  const [open, setOpen] = useState(false);
  const d = dateOf(it.day);
  const when = it.day === today ? 'Today' : it.day === addDays(today, 1) ? 'Tomorrow' : formatDate(d, { weekday: 'short', day: 'numeric', month: 'short' }, locale);
  return (
    <li className="rounded-[16px] border border-rule">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="hit flex w-full items-center gap-3 p-3 text-left">
        <i className="cal-mark shrink-0" data-k={it.kind} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[14px] font-medium leading-snug">{it.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-ink-3">
            {showDay && <span>{when}</span>}
            <span>{it.label}</span>
            {it.subject && <span className="font-semibold text-ink-2">{it.subject}</span>}
            {it.unsure && <span className="text-copper-ink">Date not sure</span>}
          </span>
        </span>
        <Icon name="down" size={14} className={clsx('shrink-0 text-ink-3', open && 'cal-flip')} />
      </button>
      {open && (
        <div className="border-t border-rule px-3 pb-3 pt-2 text-[13px] text-ink-2">
          {it.body ? <p className="whitespace-pre-line">{it.body}</p> : <p>{it.title}</p>}
          <Link to="/classroom" className={clsx(linkCls, 'mt-2 inline-block')}>
            See it in From your class
          </Link>
        </div>
      )}
    </li>
  );
}

/**
 * "Add a date" for something nobody posted (a holiday, a fest). It is a notice with a date, made by the same rules
 * and posted the same way as a pasted one, so a classmate adding the same thing merges into it.
 */
function AddDate({ day, onDone }: { day: string; onDone: () => void }) {
  const add = useApp((s) => s.addNoticeCard);
  const [what, setWhat] = useState('');
  const [date, setDate] = useState(day);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  const ok = what.trim().length > 1 && /^\d{4}-\d{2}-\d{2}$/.test(date);

  const submit = () => {
    if (!ok) return;
    const card = dateNotice(what, date, classCtx());
    add(card);
    showToast({ text: 'Added to the calendar', detail: card.title, undo: () => undoCard(card.id) });
    onDone();
  };

  return (
    <form
      className="mt-3 grid gap-2 rounded-[16px] border border-rule bg-paper p-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      data-testid="add-date"
    >
      <label className="text-[12px] text-ink-3" htmlFor="add-date-what">
        What is on that day?
      </label>
      <input id="add-date-what" ref={field} value={what} onChange={(e) => setWhat(e.target.value)} placeholder="Holiday, college fest, fee last date" className="cal-input" />
      <label className="sr-only" htmlFor="add-date-day">
        Day
      </label>
      <input id="add-date-day" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="cal-input" />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="submit" disabled={!ok} className="btn btn-primary">
          Add to calendar
        </button>
        <button type="button" onClick={onDone} className={linkCls}>
          Cancel
        </button>
      </div>
    </form>
  );
}

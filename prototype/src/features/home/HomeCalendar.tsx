import { Suspense, lazy, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import clsx from 'clsx';
import { deadlines } from '../../data/seed';
import { exams as seedExams } from '../../data/seed-student';
import { messagesById, nodesById, subjectOf, useApp } from '../../data/store';
import { KIND_LABEL, classifyKind } from '../../ingest/notice';
import { classCtx } from '../classroom/noticeCtx';
import { undoCard } from '../classroom/notice-sync';
import { classNotices } from '../classroom/classNotices';
import { PasteNotice } from '../classroom/PasteNotice';
import { SeenVia } from '../classroom/SeenVia';
import { Icon } from '../../ui/Icon';
import { SourceTag } from '../../ui/SourceTag';
import { differenceInCalendarDays } from '../../ui/datefmt';
import { formatDate, localDay } from '../../ui/intl';
import { showToast } from '../../ui/Toast';
import {
  addDays,
  byDay,
  calendarItems,
  dateOf,
  dateNotice,
  dayAria,
  dayFormat,
  homeLead,
  markOf,
  monthGrid,
  upcoming,
  weekStart,
  weekdayNames,
  type CalItem,
} from './calendar-logic';
import { arc, daysRing, sortComingUp } from './home-logic';
import './home.css';
import { NOTICE_DRAFT_KEY } from '../../data/signout-clear';

const ImportChatSheet = lazy(() => import('../classroom/ImportChat').then((m) => ({ default: m.ImportChatSheet })));

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const codeOf = (id: string) => nodesById.get(id)?.code;

/** The demo class's seeded deadlines and exam, as the calendar's items. Signed in there are none: notices are all. */
function demoItems(): CalItem[] {
  return [
    ...deadlines
      .filter((d) => d.id !== 'd4')
      .map((d): CalItem => {
        const subj = subjectOf(d.nodeId);
        return { id: d.id, day: localDay(new Date(d.due)), at: d.due, title: d.title, kind: 'due', label: KIND_LABEL[classifyKind(d.title).kind], subject: subj?.code, body: messagesById.get(d.sourceMessageId)?.body, src: messagesById.get(d.sourceMessageId)?.source.kind };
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
      src: messagesById.get('m1')?.source.kind,
    })),
  ];
}

/**
 * Home's notices block (issue #11): the add bar, then the calendar its dates land on. A class that has posted nothing
 * has no calendar yet, so there the bar is lit and says what it is for.
 * `seed` is the demo class's own notices and deadlines; a class the student just started has none.
 * Memo: Home re-renders while its files load, and none of that changes the calendar. `today` (YYYY-MM-DD) is not read
 * here: a new day is what lets a re-render of Home through, so the calendar moves on after midnight.
 */
export const HomeNotices = memo(function HomeNotices({ seed }: { seed: boolean; today: string }) {
  const cards = useApp((s) => s.noticeCards);
  const chat = useApp((s) => s.chatNotices);
  const count = cards.length + chat.length + (seed ? classNotices().length : 0);
  const items = useMemo(() => calendarItems(cards, seed ? demoItems() : [], codeOf), [cards, seed]);
  return <NoticesLead count={count} items={items} />;
});

/** The block itself, given how many notices the class has and its dated items. */
export function NoticesLead({ count, items }: { count: number; items: CalItem[] }) {
  const [importing, setImporting] = useState(false);
  const onImport = useCallback(() => setImporting(true), []);
  const empty = homeLead(count) === 'paste';
  return (
    <>
      <AddBar onImport={onImport} primary={empty} />
      {empty ? (
        <p className="mt-3 px-5 text-[13.5px] text-ink-2">
          Exams, deadlines and holidays in it fill the calendar here, for everyone in the class. Nothing is added until you say so.
        </p>
      ) : (
        <CalendarTile items={items} />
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
// Session only, and cleared on sign-out. Done, or tapping Home again, closes the box; what was typed comes back with it.
const readNotice = () => {
  try {
    return sessionStorage.getItem(NOTICE_DRAFT_KEY) ?? '';
  } catch {
    return '';
  }
};
const keepNotice = (text: string) => {
  try {
    if (text.trim()) sessionStorage.setItem(NOTICE_DRAFT_KEY, text);
    else sessionStorage.removeItem(NOTICE_DRAFT_KEY);
  } catch {
    /* private mode: the text lives only while the box is open */
  }
};
/** --dur-step plus a frame: the surface has finished closing. */
const FOLD_MS = 240;
type Dropped = { file?: File; text?: string };

/**
 * One bar that takes anything: click it to type, or drop or paste straight onto it. It opens on a click or Enter,
 * never on focus, so tabbing past it does not move the page. `primary` keeps it lit in a class with nothing posted.
 * Bar and composer are one surface whose height is animated; the bar's own line stays put as the composer's title.
 */
function AddBar({ onImport, primary }: { onImport: () => void; primary: boolean }) {
  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>('closed');
  const [over, setOver] = useState(false);
  // `n` gives each opening its own composer, so a file dropped while the last one folds away is still read.
  const [initial, setInitial] = useState<Dropped & { n: number }>({ n: 0 });
  const surface = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLButtonElement>(null);
  const open = phase === 'open';

  // Open, the surface follows its content's height, so a preview card appearing slides the page instead of snapping it.
  // Closed, it goes back to the stylesheet's 60px. Both are transitions, so a change of mind reverses from where it is.
  useLayoutEffect(() => {
    const el = surface.current;
    const inner = box.current;
    if (!open || !el || !inner) return;
    const fit = () => {
      el.style.height = `${inner.offsetTop + inner.offsetHeight + el.offsetHeight - el.clientHeight}px`;
    };
    fit();
    inner.querySelector<HTMLTextAreaElement>('textarea')?.focus({ preventScroll: true });
    const ro = new ResizeObserver(fit);
    ro.observe(inner);
    return () => {
      ro.disconnect();
      el.style.height = '';
    };
  }, [open]);
  useEffect(() => {
    if (phase !== 'closing') return;
    bar.current?.focus({ preventScroll: true });
    const t = window.setTimeout(() => setPhase('closed'), reduced() ? 0 : FOLD_MS);
    return () => window.clearTimeout(t);
  }, [phase]);

  const openWith = (d: Dropped) => {
    setOver(false);
    // Reopened while still closing: the same composer comes back, with what was typed in it.
    if (phase !== 'closing' || d.file || d.text) {
      const next = d.file || d.text ? d : { text: readNotice() };
      setInitial((was) => ({ ...next, n: was.n + 1 }));
    }
    setPhase('open');
  };

  return (
    <div
      ref={surface}
      className="add-slot mt-5"
      data-surface=""
      data-open={open || undefined}
      data-over={over || undefined}
      data-primary={(primary && !open) || undefined}
      onDragOver={(e) => {
        // The composer's own field takes its drops itself.
        if (e.defaultPrevented) return setOver(false);
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        const file = e.dataTransfer.files[0];
        if (e.defaultPrevented || !file) return;
        e.preventDefault();
        openWith({ file });
      }}
    >
      <button
        ref={bar}
        type="button"
        onClick={() => openWith({})}
        onPaste={(e) => {
          const file = e.clipboardData.files[0];
          const text = e.clipboardData.getData('text');
          if (!file && !text.trim()) return;
          e.preventDefault();
          openWith(file ? { file } : { text });
        }}
        // Open, this line is only the composer's title.
        tabIndex={open ? -1 : undefined}
        aria-hidden={open || undefined}
        className="add-bar"
        data-primary={primary || undefined}
        data-testid="paste-entry"
      >
        <span className="add-plus" aria-hidden="true">
          <Icon name="plus" size={18} />
        </span>
        <span className="min-w-0 flex-1 truncate">{over ? 'Drop to add' : <>Paste a notice<span className="max-sm:hidden">, or drop a PDF or photo</span><span className="sm:hidden"> or add a file</span></>}</span>
        <span className="text-[13px] font-normal text-ink-2 max-sm:hidden">Its dates go on the calendar</span>
      </button>
      <div className="add-body">
        {phase !== 'closed' && (
          <div ref={box} className="paste-host px-5 pb-5 pt-1 lg:px-6 lg:pb-6" data-testid="paste-open">
            <PasteNotice key={initial.n} onImport={onImport} onLive={noop} onAdded={noop} onText={keepNotice} initial={initial} />
            <button type="button" onClick={() => setPhase('closing')} className={clsx(linkCls, 'mt-3')}>
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const linkCls = 'hit text-[13px] font-semibold text-ink-2 hoverable:text-ink';

/** Month grid on the left (top on a phone), the next 14 days or the tapped day beside it. */
export function CalendarTile({ items, now = new Date(), locale }: { items: CalItem[]; now?: Date; locale?: string }) {
  const today = localDay(now);
  const [view, setView] = useState({ y: now.getFullYear(), m: now.getMonth() });
  // Which way the month last moved, so the new one slides in from that side.
  const [turn, setTurn] = useState(0);
  const [picked, setPicked] = useState<string | undefined>();
  const [adding, setAdding] = useState(false);
  const first = useMemo(() => weekStart(locale), [locale]);
  const days = useMemo(() => byDay(items), [items]);
  const weeks = monthGrid(view.y, view.m, first);
  const names = useMemo(() => weekdayNames(first, locale), [first, locale]);
  // One of each for all the day cells. Not kept between renders: a kept one would hold an old time zone.
  const spoken = dayFormat(locale);
  const numeral = new Intl.DateTimeFormat(locale, { day: 'numeric' });
  const grid = useRef<HTMLDivElement>(null);

  const shift = (n: number) => {
    setTurn(n);
    setView((v) => ({ y: v.y + Math.floor((v.m + n) / 12), m: (v.m + n + 12) % 12 }));
  };
  const focusable = picked && weeks.flat().includes(picked) ? picked : weeks.flat().includes(today) ? today : weeks.flat().find(Boolean);

  // Arrow keys move a day or a week; the grid is one tab stop.
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, day: string) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = addDays(day, step);
    const d = dateOf(next);
    if (d.getMonth() !== view.m) {
      setTurn(Math.sign(step));
      setView({ y: d.getFullYear(), m: d.getMonth() });
    }
    setPicked(next);
    requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus());
  };

  const { done, holding, settled, tick } = useTicks();
  const list = sortComingUp(
    (picked ? days.get(picked) ?? [] : upcoming(items, today, (id) => !!done[id] && !holding.has(id))).map((it) => ({ ...it, due: it.at })),
    done,
    holding,
  );
  const flip = useFlip(list.map((r) => r.id).join('|'));
  const hasOther = items.some((i) => i.kind === 'other');
  const monthName = formatDate(new Date(view.y, view.m, 1), { month: 'long', year: 'numeric' }, locale);

  return (
    <section aria-labelledby="cal-h" className="anim-appear mt-5 rounded-tile border border-rule bg-sheet p-5 lg:p-6" data-testid="home-calendar">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="cal-h" className="text-[17px] font-semibold tracking-[-0.01em]">
          Calendar
        </h2>
        <p className="text-[13px] text-ink-2">Tap a day to see only that day</p>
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
          <div className="cal-grid mt-2">
            {names.map((n) => (
              <abbr key={n.long} title={n.long} className="cal-wd">
                {n.short}
              </abbr>
            ))}
          </div>
          <div className="overflow-x-clip" ref={grid}>
            <div key={`${view.y}-${view.m}`} className={clsx('cal-grid', turn > 0 && 'anim-step', turn < 0 && 'anim-step-back')}>
            {weeks.flat().map((day, i) =>
              day ? (
                <button
                  key={day}
                  type="button"
                  data-day={day}
                  tabIndex={day === focusable ? 0 : -1}
                  aria-label={dayAria(day, days.get(day), locale, spoken)}
                  aria-pressed={picked === day}
                  aria-current={day === today ? 'date' : undefined}
                  onClick={() => setPicked(picked === day ? undefined : day)}
                  onKeyDown={(e) => onKey(e, day)}
                  className="cal-day"
                  data-today={day === today || undefined}
                  data-past={day < today || undefined}
                >
                  <span>{numeral.format(dateOf(day))}</span>
                  <i className="cal-mark" data-k={markOf(days.get(day))} aria-hidden="true" />
                </button>
              ) : (
                <span key={`b${i}`} aria-hidden="true" />
              ),
            )}
            </div>
          </div>
          <p className="cal-key mt-3 text-[12px] text-ink-3" aria-hidden="true">
            <span><i className="cal-mark" data-k="exam" /> Exam</span>
            <span><i className="cal-mark" data-k="due" /> Due</span>
            {hasOther && <span><i className="cal-mark" data-k="other" /> Holiday, other</span>}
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
            <ul key={picked ?? 'next'} className="anim-fade mt-2 space-y-2" data-testid="cal-list">
              {list.map((it) => (
                <ItemRow key={it.id} it={it} showDay={!picked} locale={locale} today={today} done={!!done[it.id]} settled={settled === it.id} onTick={tick} innerRef={flip(it.id)} />
              ))}
            </ul>
          )}
          {adding ? (
            <AddDate day={picked && picked >= today ? picked : today} onDone={() => setAdding(false)} />
          ) : (
            <button type="button" onClick={() => setAdding(true)} className={clsx(linkCls, 'mt-3 inline-flex items-center gap-1.5')}>
              <Icon name="plus" size={15} />
              Add a date nobody posted
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

/** A ticked row holds its place this long, struck through, before it sinks: time to see it and to undo it. */
const HOLD_MS = 1500;

/** "Mark done" for the list: the tick, the hold, the drop to the bottom, and Undo. */
function useTicks() {
  const done = useApp((s) => s.done);
  const toggleDone = useApp((s) => s.toggleDone);
  const [holding, setHolding] = useState<ReadonlySet<string>>(new Set());
  const [settled, setSettled] = useState<string | undefined>();
  // One hold timer per row, so unticking during the hold cancels that row's drop.
  const timers = useRef(new Map<string, number>());
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const release = (id: string) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setHolding((h) => {
      if (!h.has(id)) return h;
      const n = new Set(h);
      n.delete(id);
      return n;
    });
  };
  const tick = (id: string, title: string) => {
    const was = !!useApp.getState().done[id];
    toggleDone(id);
    release(id);
    setSettled(undefined);
    if (was) return;
    setHolding((h) => new Set(h).add(id));
    timers.current.set(
      id,
      window.setTimeout(() => {
        release(id);
        setSettled(id);
      }, HOLD_MS),
    );
    showToast({
      text: 'Marked done',
      detail: title,
      undo: () => {
        release(id);
        setSettled(undefined);
        if (useApp.getState().done[id]) useApp.getState().toggleDone(id);
      },
    });
  };
  return { done, holding, settled, tick };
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
    // offsetTop, not the screen position: scrolling between two ticks is not a move.
    els.current.forEach((el, id) => after.set(id, el.offsetTop));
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
function DaysRing({ left, done }: { left: number; done: boolean }) {
  const { pct, label, late } = daysRing(left, done);
  const R = 16;
  const C = 2 * Math.PI * R;
  const a = arc(pct, C);
  return (
    <span className="relative grid h-10 w-10 shrink-0 place-items-center">
      <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="20" cy="20" r={R} fill="none" stroke="var(--fill)" strokeWidth="3.5" />
        {a.draw && (
          <circle
            cx="20"
            cy="20"
            r={R}
            fill="none"
            stroke={late ? 'var(--bad)' : done ? 'var(--ink)' : 'var(--ink-2)'}
            strokeWidth="3.5"
            strokeLinecap={a.cap}
            strokeDasharray={a.dash}
            className="ring-arc"
          />
        )}
      </svg>
      {done ? <Icon name="check" size={14} className="anim-fade" /> : <span className={clsx('font-semibold tabular-nums', label.length > 2 ? 'text-[10.5px]' : 'text-[13px]', late && 'text-bad-ink')}>{label}</span>}
    </span>
  );
}

/** One dated thing. Opening it shows the notice it came from; something to hand in also has a box to tick. */
function ItemRow({
  it,
  showDay,
  locale,
  today,
  done,
  settled,
  onTick,
  innerRef,
}: {
  it: CalItem;
  showDay: boolean;
  locale?: string;
  today: string;
  done: boolean;
  settled: boolean;
  onTick: (id: string, title: string) => void;
  innerRef: (el: HTMLElement | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const d = dateOf(it.day);
  const left = differenceInCalendarDays(d, dateOf(today));
  const when = left === 0 ? 'Today' : left === 1 ? 'Tomorrow' : formatDate(d, { weekday: 'short', day: 'numeric', month: 'short' }, locale);
  return (
    <li ref={innerRef} className={clsx('cal-row', settled && 'anim-settle')} data-soon={(!done && left <= 2) || undefined}>
      <div className="flex items-center gap-2 pr-3">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="hit flex min-w-0 flex-1 items-center gap-3 py-3 pl-3 text-left">
          <DaysRing left={left} done={done} />
          <span className="min-w-0 flex-1">
            <span className={clsx('line-clamp-2 text-[14px] font-semibold leading-snug transition-colors', done && 'text-ink-3')}>
              <span className="strike" data-on={done}>
                {it.title}
              </span>
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-2">
              <span>{showDay ? when : it.label}</span>
              {it.src && <SourceTag kind={it.src} />}
              {it.unsure && <span className="text-copper-ink">Date not sure</span>}
            </span>
          </span>
        </button>
        {it.kind === 'due' && (
          <button
            type="button"
            onClick={() => onTick(it.id, it.title)}
            aria-pressed={done}
            aria-label={done ? `Mark ${it.title} not done` : `Mark ${it.title} done`}
            className="cal-tick hit press"
          >
            {done && <Icon name="check" size={15} className="anim-fade" />}
          </button>
        )}
      </div>
      {open && (
        <div className="anim-fade border-t border-rule px-3 pb-3 pt-2 text-[13px] text-ink-2">
          <p className="text-[12px] text-ink-3">{[it.label, it.subject].filter(Boolean).join(' · ')}</p>
          <p className="mt-1 whitespace-pre-line">{it.body || it.title}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link to="/classroom" className={linkCls}>
              See it in your class notices
            </Link>
            {it.cardId && <SeenVia itemId={it.cardId} count={it.seenVia ?? 0} title={it.title} wide={it.wide} />}
          </div>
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

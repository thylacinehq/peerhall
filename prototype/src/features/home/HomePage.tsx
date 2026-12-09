import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { HatchBars } from '../../ui/Bento';
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  isSameDay,
  startOfMonth,
} from 'date-fns';
import { deadlines } from '../../data/seed';
import { askedYou, circle, examPortion, marks, presence } from '../../data/seed-student';
import {
  daysUntil,
  messagesById,
  nextExam,
  nodesById,
  peopleById,
  pencilNote,
  subjectOf,
  useApp,
} from '../../data/store';
import type { ID, ModuleState } from '../../data/types';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { SourceTag } from '../../ui/SourceTag';
import { STATE_LABEL } from '../../ui/ModuleTicks';

/**
 * Home: a bento of tiles, ordered by the exam clock.
 *  row 1: readiness per module (the big chart) and the month
 *  row 2: the guide, where Series 1 marks went, what is due
 *  row 3: who is studying right now, and doubts routed to you
 */
export function HomePage() {
  const exam = nextExam();
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-14 pt-5 lg:px-7 lg:pt-7">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">{hello}, Aditi</h1>
          <p className="mt-0.5 text-[12.5px] text-ink-3">{format(new Date(), 'EEEE d MMMM')} · PCE · S5 CSE B</p>
        </div>
        {exam && (
          <span className="inline-flex h-9 items-center gap-2 rounded-full border border-rule bg-sheet px-3.5 text-[13px]">
            <span className="h-2 w-2 rounded-full bg-copper" />
            {exam.name} in {daysUntil(exam.starts)} days
          </span>
        )}
      </header>

      <div className="mt-5 grid gap-3.5 lg:grid-cols-3">
        {/* the guide leads on every size; on phone what is due comes next */}
        <GuideTile className="order-1 lg:order-none" />
        <ReadinessTile className="order-2 lg:order-none lg:col-span-2" />
        <DueTile className="order-3 lg:order-none" />
        <MarksTile className="order-6 lg:order-none" />
        <MonthTile className="order-4 lg:order-none" />
        <StudyingTile className="order-5 lg:order-none lg:col-span-2" />
        <AskedYouTile className="order-7 lg:order-none" />
      </div>
    </div>
  );
}

export function Tile({ id, title, action, className, children }: { id?: string; title: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={clsx('flex min-w-0 scroll-mt-5 flex-col rounded-tile border border-rule bg-sheet p-5', className)}>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="flex items-center gap-2 whitespace-nowrap text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
        {action}
      </div>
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
            'h-7 whitespace-nowrap rounded-full px-3 text-[12.5px] font-semibold transition-colors',
            value === o.id ? 'bg-ink text-paper' : 'text-ink-3 hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- 1. Readiness: one bar per module ----------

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
  const note = pencilNote({ progress, notes, notToday, tone });
  const [scope, setScope] = useState<'portion' | 'all'>('portion');
  const ids =
    scope === 'portion'
      ? examPortion.series2
      : [...nodesById.values()].filter((n) => n.kind === 'module').map((n) => n.id);
  const mods = ids.map((id) => nodesById.get(id)!).filter(Boolean);
  const [picked, setPicked] = useState<ID | undefined>(note.nodeId);
  const sel = picked && ids.includes(picked) ? picked : note.nodeId;

  const groups: [string, typeof mods][] = [];
  mods.forEach((m) => {
    const code = subjectOf(m.id)?.code ?? '';
    const g = groups.find((x) => x[0] === code);
    if (g) g[1].push(m);
    else groups.push([code, [m]]);
  });
  const avg = Math.round(mods.reduce((a, m) => a + mastery(m.id, progress), 0) / Math.max(1, mods.length));
  const shaky = mods.filter((m) => progress[m.id]?.state === 'shaky').length;

  return (
    <Tile
      className={className}
      title="Series 2 readiness"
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
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-[38px] font-semibold leading-none tracking-[-0.03em]">{avg}%</span>
        <span className="inline-flex h-6 items-center gap-1 rounded-full bg-copper-soft px-2 font-mono text-[12px] font-medium text-copper-ink">
          {shaky} shaky
        </span>
        <span className="text-[12.5px] text-ink-3">right answers across {mods.length} modules</span>
      </div>

      <div className="mt-5 grid grid-cols-[2rem_1fr] gap-2">
        <div className="relative h-[190px] font-mono text-[11px] text-ink-2">
          {[100, 75, 50, 25, 0].map((v) => (
            <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - v}%` }}>
              {v}
            </span>
          ))}
        </div>
        <div className="min-w-0 overflow-x-auto">
          {/* one group per subject: a gap between groups, the code centred under its bracket */}
          <div className="flex gap-2 sm:gap-5" style={{ minWidth: mods.length * 16 + groups.length * 10 }}>
            {groups.map(([code, gm]) => (
              <div key={code} className="flex min-w-0 flex-col" style={{ flex: gm.length }}>
                <div className="flex h-[190px] items-end gap-1 sm:gap-1.5">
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
                        className="relative flex h-full min-w-0 flex-1 flex-col justify-end"
                      >
                        {on && (
                          <span
                            className="absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-paper"
                            style={{ bottom: `calc(${Math.max(v, 6)}% + 6px)` }}
                          >
                            {STATE_LABEL[st].toLowerCase()}
                          </span>
                        )}
                        <span
                          className={clsx(
                            'relative block w-full overflow-hidden rounded-[10px] border transition-colors',
                            st === 'solid' ? 'hatch border-verdigris bg-verdigris-soft' : st === 'shaky' ? 'hatch border-copper bg-copper-soft' : st === 'due' ? 'hatch border-dashed border-verdigris bg-sunk' : 'hatch border-rule bg-sunk',
                            on ? 'ring-2 ring-ink ring-offset-2 ring-offset-[var(--sheet)]' : 'hover:border-ink-3',
                          )}
                          style={{ height: `${Math.max(v, 6)}%` }}
                        >
                          {v >= 8 && (
                            <span
                              className={clsx(
                                'absolute left-1/2 top-1.5 h-[3px] w-1/2 -translate-x-1/2 rounded-full',
                                st === 'shaky' ? 'bg-copper' : 'bg-verdigris',
                              )}
                            />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1.5 flex gap-1 sm:gap-1.5">
                  {gm.map((m) => (
                    <span key={m.id} className="min-w-0 flex-1 text-center font-mono text-[11px] text-ink-2">
                      <span className="max-sm:hidden">{m.code}</span><span className="sm:hidden">{m.code?.replace('M', '')}</span>
                    </span>
                  ))}
                </div>
                <div className="mx-1 mt-1 h-1.5 rounded-b-[3px] border-x border-b border-rule" aria-hidden="true" />
                <span className="mt-1 text-center font-mono text-[11px] font-semibold text-ink-2">{code}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {sel && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] border border-rule bg-paper px-4 py-2.5">
          <span className="min-w-0 basis-full text-[13.5px] sm:basis-auto sm:flex-1">
            <span className="font-mono text-[12px] text-ink-3">
              {subjectOf(sel)?.code} {nodesById.get(sel)?.code} ·{' '}
            </span>
            {nodesById.get(sel)?.name}
          </span>
          <Link to={`/classroom/${nodesById.get(sel)?.parentId}#${sel}`} className="text-[13px] font-semibold text-ink-2 hover:text-ink">
            Open module
          </Link>
          <button
            onClick={() => navigate(`/practice/${sel}`)}
            className="btn btn-tertiary"
          >
            Practise
          </button>
        </div>
      )}
    </Tile>
  );
}

// ---------- 2. The month ----------

function MonthTile({ className }: { className?: string }) {
  const [offset, setOffset] = useState(0);
  const today = new Date();
  const month = addMonths(startOfMonth(today), offset);
  const lead = (month.getDay() + 6) % 7; // Monday first
  const days = differenceInCalendarDays(endOfMonth(month), month) + 1;
  const exam = nextExam();
  const examStart = exam ? new Date(exam.starts) : undefined;
  // Four papers on consecutive weekdays from the start date.
  const examDays: Date[] = [];
  for (let d = examStart; d && examDays.length < 4; d = addDays(d, 1)) if (d.getDay() % 6 !== 0) examDays.push(d);
  const done = useApp((s) => s.done);
  const dueOn = (d: Date) => deadlines.filter((x) => x.id !== 'd4' && !done[x.id] && isSameDay(new Date(x.due), d));

  const cells: (Date | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => addDays(month, i)),
  ];
  while (cells.length % 7) cells.push(null);
  const todayIdx = cells.findIndex((c) => c && isSameDay(c, today));
  const todayRow = todayIdx < 0 ? 0 : Math.floor(todayIdx / 7);

  return (
    <Tile
      className={className}
      title={
        <span className="flex w-full items-center gap-2">
          <button onClick={() => setOffset(offset - 1)} aria-label="Previous month" className="grid h-8 w-8 place-items-center rounded-full border border-rule text-ink-2 hover:text-ink">
            <Icon name="chevron" size={15} className="rotate-180" />
          </button>
          <span className="min-w-[9.5rem] text-center">{format(month, 'MMMM yyyy')}</span>
          <button onClick={() => setOffset(offset + 1)} aria-label="Next month" className="grid h-8 w-8 place-items-center rounded-full border border-rule text-ink-2 hover:text-ink">
            <Icon name="chevron" size={15} />
          </button>
        </span>
      }
    >
      <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} className="font-mono text-[11px] text-ink-3">
            {d}
          </span>
        ))}
        {cells.map((d, i) => {
          const phone = Math.floor(i / 7) === todayRow ? '' : 'max-sm:hidden';
          if (!d) return <span key={i} className={clsx('hatch aspect-square rounded-[9px] border border-rule', phone)} />;
          const isToday = isSameDay(d, today);
          const past = d < today && !isToday;
          const isExam = examDays.some((e) => isSameDay(e, d));
          const due = dueOn(d);
          return (
            <span
              key={i}
              title={isExam ? `${exam?.name}` : due.map((x) => x.title).join(', ') || undefined}
              className={clsx(
                'relative grid aspect-square place-items-center rounded-[9px] border text-[12.5px] font-medium',
                phone,
                isToday
                  ? 'border-verdigris bg-verdigris text-paper'
                  : isExam
                    ? 'border-ink-2 font-semibold text-ink'
                    : past
                      ? 'border-transparent text-ink-3 opacity-50'
                      : 'border-rule bg-sunk text-ink',
              )}
            >
              {format(d, 'd')}
              {due.length > 0 && !isToday && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-ink-2" />}
              {isToday && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-paper" />}
            </span>
          );
        })}
      </div>
      <div className="mt-auto flex items-center gap-3 rounded-[16px] border border-rule bg-paper p-3 pt-3 [margin-top:1rem]">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-sunk text-ink-2">
          <Icon name="practice" size={18} />
        </span>
        <span className="text-[30px] font-semibold leading-none tracking-[-0.03em]">{exam ? daysUntil(exam.starts) : '-'}</span>
        <span className="text-[12.5px] leading-tight text-ink-2">
          days to {exam?.name}
          <br />
          <span className="text-[12px] text-ink-2">starts {examStart ? format(examStart, 'EEE d MMM') : ''}</span>
        </span>
      </div>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-verdigris" />Today</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] border border-ink-2" />Exam days</span>
        <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-ink-2" />Something due</span>
      </p>
    </Tile>
  );
}

// ---------- 3. The guide ----------

function GuideTile({ className }: { className?: string }) {
  const navigate = useNavigate();
  const progress = useApp((s) => s.progress);
  const notes = useApp((s) => s.notes);
  const notToday = useApp((s) => s.notToday);
  const tone = useApp((s) => s.tone);
  const pressNotToday = useApp((s) => s.pressNotToday);
  const openSheet = useApp((s) => s.openSheet);
  const done = useApp((s) => s.done);
  const note = pencilNote({ progress, notes, notToday, tone });
  const [q, setQ] = useState('');
  const due = deadlines.filter((d) => d.id !== 'd4' && daysUntil(d.due) >= 0 && !done[d.id]).length;
  const shaky = Object.values(progress).filter((p) => p.state === 'shaky').length;
  const askNode = note.nodeId ?? 'daa-m3';

  return (
    <Tile
      className={className}
      title={
        <>
          <Spark /> Your guide
        </>
      }
    >
      <p className="mt-2 font-read text-[16.5px] italic leading-[1.45] text-ink">
        {note.before}
        <span className="text-copper-ink underline decoration-copper decoration-1 underline-offset-4">{note.mark}</span>
        {note.after}
      </p>
      {note.nodeId && (
        <div className="mt-3 flex gap-2">
          <button onClick={() => navigate(`/practice/${note.nodeId}`)} className="btn btn-primary">
            Start, {note.minutes ?? 15} min
          </button>
          <button onClick={pressNotToday} className="btn btn-secondary">
            Not today
          </button>
        </div>
      )}
      <p className="mt-3 flex items-center gap-2 rounded-full border border-rule bg-paper px-3.5 py-2 text-[12.5px] text-ink-2">
        <span className="h-1.5 w-1.5 rounded-full bg-verdigris" />
        Best time tonight: 9 to 11 pm, from your notebook
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <Stat label="Due this week" n={due} pill="open" tone="copper" />
        <Stat label="Shaky modules" n={shaky} pill="to fix" tone="verdigris" />
      </div>
      <form
        className="mt-auto flex items-center gap-2 rounded-full border border-rule bg-paper pl-4 pr-1.5 [margin-top:1rem]"
        onSubmit={(e) => {
          e.preventDefault();
          openSheet({ kind: 'ask', nodeId: askNode, draft: q.trim() || undefined });
          setQ('');
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Ask about ${subjectOf(askNode)?.code} ${nodesById.get(askNode)?.code}...`}
          aria-label="Ask a question"
          className="h-10 min-w-0 flex-1 bg-transparent text-[13.5px] text-ink placeholder:text-[var(--ph)] focus:outline-none"
        />
        <button aria-label="Ask" className="grid h-8 w-8 place-items-center rounded-full text-ink-2 hover:bg-sunk hover:text-ink">
          <Icon name="send" size={16} />
        </button>
      </form>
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

function Stat({ label, n, pill, tone }: { label: string; n: number; pill: string; tone: 'copper' | 'verdigris' }) {
  return (
    <div className="rounded-[14px] border border-rule bg-paper p-3">
      <p className="text-[12px] text-ink-3">{label}</p>
      <p className="mt-1 flex items-center gap-2">
        <span className="text-[24px] font-semibold leading-none">{n}</span>
        <span
          className={clsx(
            'rounded-full px-1.5 py-px font-mono text-[11px] font-medium',
            tone === 'copper' ? 'bg-sunk text-ink' : 'bg-verdigris-soft text-verdigris-ink',
          )}
        >
          {pill}
        </span>
      </p>
    </div>
  );
}

// ---------- 4. Where Series 1 marks went ----------

// worst first: copper, then three greys that step down
const SERIES = ['var(--copper)', 'oklch(0.8 0.006 70)', 'oklch(0.67 0.006 70)', 'oklch(0.55 0.006 70)', 'oklch(0.45 0.006 70)'];

function MarksTile({ className }: { className?: string }) {
  const base = marks.map((m) => ({ ...m, lost: m.max - m.got, code: nodesById.get(m.subjectId)?.code ?? m.subjectId }));
  const order = [...base].sort((a, b) => b.lost - a.lost).map((r) => r.subjectId);
  const rows = base.map((r) => ({ ...r, color: SERIES[order.indexOf(r.subjectId)] }));
  const got = rows.reduce((a, r) => a + r.got, 0);
  const max = rows.reduce((a, r) => a + r.max, 0);
  const lost = max - got;
  const worst = [...rows].sort((a, b) => b.lost - a.lost)[0];
  const [hover, setHover] = useState<string | undefined>(worst?.subjectId);

  // Donut of marks LOST: the useful question is where they went.
  const R = 64;
  const C = 2 * Math.PI * R;
  const gap = 10;
  let acc = 0;
  const arcs = rows.map((r) => {
    const len = (r.lost / lost) * C;
    const a = { ...r, dash: Math.max(len - gap, 2), off: -acc };
    acc += len;
    return a;
  });
  const hv = rows.find((r) => r.subjectId === hover);

  return (
    <Tile title="Where Series 1 marks went" className={className}>
      <div className="mt-3 flex items-center gap-4">
        <div className="relative shrink-0">
          <svg width="190" height="190" viewBox="0 0 160 160" className="-rotate-90">
            {arcs.map((a) => (
              <circle
                key={a.subjectId}
                cx="80"
                cy="80"
                r={R}
                fill="none"
                stroke={a.color}
                strokeWidth={hover === a.subjectId ? 22 : 18}
                strokeLinecap="round"
                strokeDasharray={`${a.dash} ${C}`}
                strokeDashoffset={a.off}
                onMouseEnter={() => setHover(a.subjectId)}
                className="cursor-pointer transition-[stroke-width] duration-150"
              />
            ))}
          </svg>
          <span className="absolute inset-0 grid place-items-center text-center">
            <span>
              <span className="block text-[24px] font-semibold leading-none">{lost}</span>
              <span className="text-[12px] text-ink-3">marks lost</span>
            </span>
          </span>
        </div>
        <ul className="space-y-1.5">
          {rows.map((r) => (
            <li key={r.subjectId}>
              <button
                onMouseEnter={() => setHover(r.subjectId)}
                onFocus={() => setHover(r.subjectId)}
                className={clsx('flex items-center gap-2 text-[12.5px]', hover === r.subjectId ? 'text-ink' : 'text-ink-2')}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} />
                <span className="font-mono">{r.code}</span>
                <span className="text-ink-3">−{r.lost}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-auto flex gap-2.5 rounded-[14px] border border-rule bg-paper p-3 text-[12.5px] leading-snug text-ink-2 [margin-top:1rem]">
        <Icon name="file" size={16} className="mt-0.5 shrink-0 text-ink-3" />
        {hv ? (
          <span>
            {hv.code}: {hv.got}/{hv.max}, so {hv.lost} lost.{' '}
            {hv.subjectId === worst?.subjectId ? 'The most of any subject. ' : ''}You scored {got}/{max} overall.
          </span>
        ) : null}
      </p>
    </Tile>
  );
}

// ---------- 5. Due ----------

function DueTile({ className }: { className?: string }) {
  const done = useApp((s) => s.done);
  const toggleDone = useApp((s) => s.toggleDone);
  const rows = deadlines.filter((d) => d.id !== 'd4' && daysUntil(d.due) >= -1).sort((a, b) => a.due.localeCompare(b.due));

  return (
    <Tile title="Due" className={className}>
      <ul className="mt-2">
        {rows.map((d) => {
          const left = daysUntil(d.due);
          const isDone = !!done[d.id];
          const src = messagesById.get(d.sourceMessageId)?.source;
          const status = isDone ? 'Done' : left <= 1 ? 'Soon' : 'Open';
          return (
            <li key={d.id} className="grid grid-cols-[3.75rem_1fr_auto] items-center gap-2.5 border-b border-rule py-2.5 last:border-0">
              <span className="leading-tight">
                <span className="block text-[12.5px] font-semibold">{format(new Date(d.due), 'd MMM')}</span>
                <span className={clsx('block text-[12px]', status === 'Soon' && !isDone ? 'text-copper-ink' : 'text-ink-2')}>{left <= 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`}</span>
              </span>
              <span className="min-w-0">
                <span className={clsx('line-clamp-2 text-[13px] font-medium leading-snug', isDone && 'text-ink-3 line-through')}>{d.title}</span>
                {src && src.kind !== 'native' && <SourceTag kind={src.kind} className="mt-0.5" />}
              </span>
              <button
                onClick={() => toggleDone(d.id)}
                aria-pressed={isDone}
                aria-label={isDone ? `Mark ${d.title} not done` : `Mark ${d.title} done`}
                className="btn btn-secondary h-8 px-3 text-[12px]"
              >
                {isDone ? 'Done' : 'Mark done'}
              </button>
            </li>
          );
        })}
      </ul>
      <Link to="/classroom" className="mt-auto inline-flex items-center gap-1.5 pt-2 text-[13px] font-semibold text-ink-2 hover:text-ink">
        Everything from your class <Icon name="arrow" size={14} />
      </Link>
    </Tile>
  );
}

// ---------- 6. Studying now ----------

function StudyingTile({ className }: { className?: string }) {
  const navigate = useNavigate();
  const studying = circle.filter((c) => presence[c.id]?.state === 'studying');
  const byNode = new Map<ID, typeof studying>();
  studying.forEach((c) => {
    const p = presence[c.id];
    if (p.state !== 'studying') return;
    byNode.set(p.nodeId, [...(byNode.get(p.nodeId) ?? []), c]);
  });
  const [topNode, crowd] = [...byNode.entries()].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
  const online = circle.filter((c) => presence[c.id]?.state === 'online');

  return (
    <Tile
      className={className}
      title={
        <>
          Studying now <span className="font-mono text-[12px] font-medium text-ink-3">{studying.length}</span>
        </>
      }
      action={<span className="text-[12px] text-ink-2 max-lg:hidden">Your circle is in the sidebar</span>}
    >
      <div className="mt-3 grid items-start gap-3 md:grid-cols-[1.1fr_1fr]">
        {topNode && crowd && (
          <div className="flex min-w-0 flex-col rounded-[18px] border border-rule bg-paper p-4">
            <p className="flex items-center gap-2">
              <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-verdigris-soft px-2.5 font-mono text-[11px] text-verdigris-ink"><span className="h-1.5 w-1.5 rounded-full bg-verdigris" />live</span>
              <span className="font-mono text-[12px] text-ink-2">{subjectOf(topNode)?.code} {nodesById.get(topNode)?.code}</span>
            </p>
            <p className="mt-1 text-[17px] font-semibold leading-snug">{nodesById.get(topNode)?.name}</p>
            <p className="mt-1 text-[12.5px] text-ink-2">{crowd.length} on it now, the module you are shakiest on</p>
            <ul className="mt-3 space-y-1.5">
              {crowd.map((c) => {
                const p = presence[c.id];
                return (
                  <li key={c.id} className="flex items-center gap-2.5 rounded-full border border-rule bg-sheet py-1 pl-1 pr-3">
                    <Avatar id={c.id} size={26} />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{peopleById.get(c.id)?.name}</span>
                    <span className="font-mono text-[12px] text-ink-2">{p?.state === 'studying' ? `${p.minutes} min` : ''}</span>
                  </li>
                );
              })}
            </ul>
            <button
              onClick={() => navigate(`/practice/${topNode}`)}
              className="btn btn-secondary mt-3 self-start"
            >
              Join them
            </button>
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-rule pt-3">
              <MiniStat n="3" label="cards last time" />
              <MiniStat n="3/7" label="right so far" />
              <MiniStat n="2d" label="since you practised" />
            </div>
          </div>
        )}
        <WeekStrip online={online.length} studying={studying.length} />
      </div>
    </Tile>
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

// ---------- 7. Asked you ----------

function AskedYouTile({ className }: { className?: string }) {
  const [open, setOpen] = useState<string | undefined>();
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [text, setText] = useState('');
  return (
    <Tile
      className={className}
      title={
        <>
          Asked you <span className="font-mono text-[12px] font-medium text-ink-3">{askedYou.filter((a) => !sent[a.id]).length}</span>
        </>
      }
    >
      <p className="text-[12.5px] text-ink-3">Sent to you because you are solid on these modules.</p>
      <ul className="mt-3 space-y-2.5">
        {askedYou.map((a) => (
          <li key={a.id} className="rounded-[14px] border border-rule bg-paper p-3">
            <p className="flex items-center gap-2 text-[12px] text-ink-3">
              <Avatar id={a.fromId} size={20} />
              <span className="font-semibold text-ink-2">{peopleById.get(a.fromId)?.name.split(' ')[0]}</span>·
              <span className="font-mono">
                {subjectOf(a.nodeId)?.code} {nodesById.get(a.nodeId)?.code}
              </span>
            </p>
            <p className="mt-1.5 text-[13.5px] leading-snug">{a.text}</p>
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
                  className="block w-full resize-none rounded-[10px] border border-rule bg-sheet px-3 py-2 text-[13.5px] text-ink focus:border-verdigris focus:outline-none"
                />
                <div className="mt-2 flex gap-2">
                  <button className="btn btn-primary">Send answer</button>
                  <button type="button" onClick={() => setOpen(undefined)} className="h-8 rounded-full px-3 text-[12.5px] font-semibold text-ink-2">
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button onClick={() => { setOpen(a.id); setText(''); }} className="btn btn-secondary mt-2">
                Answer
              </button>
            )}
          </li>
        ))}
      </ul>
    </Tile>
  );
}

/** Minutes practised each day this week: a score, so plain grey, today ringed. */
function WeekStrip({ online, studying }: { online: number; studying: number }) {
  const mins = [20, 0, 35, 15, 0, 25, 10];
  const days = Array.from({ length: 7 }, (_, i) => addDays(new Date(), i - 6));
  const total = mins.reduce((a, b) => a + b, 0);
  return (
    <div className="flex min-w-0 flex-col rounded-[18px] border border-rule bg-paper p-4">
      <p className="flex items-baseline justify-between gap-2">
        <span className="text-[13.5px] font-semibold">Your week</span>
        <span className="font-mono text-[12px] text-ink-2">{total} min</span>
      </p>
      <div className="mt-3">
        <HatchBars
          height={150}
          bars={days.map((d, i) => ({
            key: String(i),
            label: [format(d, 'EEEEE'), ''] as [string, string],
            value: (mins[i] / 40) * 100,
            top: mins[i] ? String(mins[i]) : undefined,
            tone: 'plain' as const,
            selected: i === 6,
          }))}
        />
      </div>
      <p className="mt-3 text-[12.5px] text-ink-2">
        {studying} studying and {online} online in your circle right now.
      </p>
    </div>
  );
}

function MiniStat({ n, label }: { n: string; label: string }) {
  return (
    <span className="leading-tight">
      <span className="block font-mono text-[16px] font-semibold">{n}</span>
      <span className="block text-[12px] text-ink-2">{label}</span>
    </span>
  );
}

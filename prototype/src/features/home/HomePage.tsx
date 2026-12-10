import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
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
 * Home answers four questions, each fact once:
 *  Now          the guide: what to do next, and a place to ask
 *  How am I     readiness per module, with Series 1 marks as one line
 *  When         what is due beside the month it falls in
 *  Who          who is studying now, and doubts routed to you
 * Marks and practice history live on Me; the countdown lives in the header.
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
          <p className="mt-0.5 text-[13px] text-ink-3">{format(new Date(), 'EEEE d MMMM')} · PCE · S5 CSE B</p>
        </div>
        {exam && (
          <span className="inline-flex h-9 items-center gap-2 rounded-full border border-rule bg-sheet px-3.5 text-[13px]">
            <span className="h-2 w-2 rounded-full bg-ink-2" />
            {exam.name} in {daysUntil(exam.starts)} days
          </span>
        )}
      </header>

      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        <GuideTile />
        <ReadinessTile className="lg:col-span-2" />
        <ComingUpTile className="lg:col-span-2" />
        <CircleTile />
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

/** A quiet section label inside a tile: replaces a box-in-a-box. */
function SubHead({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h3 className="text-[13px] font-semibold text-ink-2">{children}</h3>
      {action}
    </div>
  );
}

// ---------- Now: the guide ----------

function GuideTile({ className }: { className?: string }) {
  const navigate = useNavigate();
  const progress = useApp((s) => s.progress);
  const notes = useApp((s) => s.notes);
  const notToday = useApp((s) => s.notToday);
  const tone = useApp((s) => s.tone);
  const pressNotToday = useApp((s) => s.pressNotToday);
  const openSheet = useApp((s) => s.openSheet);
  const note = pencilNote({ progress, notes, notToday, tone });
  const [q, setQ] = useState('');
  const askNode = note.nodeId ?? 'daa-m3';
  // The countdown is already in the header; the guide starts at the module.
  const lead = note.state === 'nudge' || note.state === 'concern' ? '' : note.before;

  return (
    <Tile
      className={className}
      title={
        <>
          <Spark /> Your guide
        </>
      }
    >
      <p className="mt-2 font-read text-[18px] italic leading-[1.5] text-ink">
        {lead}
        <span className="text-copper-ink underline decoration-copper decoration-1 underline-offset-4">{note.mark.trim()}</span>
        {note.after}
      </p>
      {note.nodeId && (
        <div className="mb-6 mt-4 flex gap-2">
          <button onClick={() => navigate(`/practice/${note.nodeId}`)} className="btn btn-primary">
            Start, {note.minutes ?? 15} min
          </button>
          <button onClick={pressNotToday} className="btn btn-secondary">
            Not today
          </button>
        </div>
      )}
      <form
        className="mt-auto flex items-center gap-2 rounded-full border border-rule bg-paper pl-4 pr-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          openSheet({ kind: 'ask', nodeId: askNode, draft: q.trim() || undefined });
          setQ('');
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ask your class something..."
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

// ---------- How am I doing: readiness, marks as one line ----------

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

  const got = marks.reduce((a, m) => a + m.got, 0);
  const max = marks.reduce((a, m) => a + m.max, 0);
  const worst = [...marks].sort((a, b) => b.max - b.got - (a.max - a.got))[0];
  const selNode = sel ? nodesById.get(sel) : undefined;
  const selState = sel ? progress[sel]?.state ?? 'untouched' : 'untouched';

  return (
    <Tile
      className={className}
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
      <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-[38px] font-semibold leading-none tracking-[-0.03em]">{avg}%</span>
        <span className="text-[13px] text-ink-2">
          right across {mods.length} modules, <span className="text-copper-ink">{shaky} shaky</span>
        </span>
      </p>

      <div className="mt-5 grid grid-cols-[2rem_1fr] gap-2">
        <div className="relative h-[170px] font-mono text-[11px] text-ink-3">
          {[100, 50, 0].map((v) => (
            <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - v}%` }}>
              {v}
            </span>
          ))}
        </div>
        <div className="min-w-0 overflow-x-auto">
          <div className="flex gap-2 sm:gap-5" style={{ minWidth: mods.length * 16 + groups.length * 10 }}>
            {groups.map(([code, gm]) => (
              <div key={code} className="flex min-w-0 flex-col" style={{ flex: gm.length }}>
                <div className="flex h-[170px] items-end gap-1 sm:gap-1.5">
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
                        <span
                          className={clsx(
                            'relative block w-full overflow-hidden rounded-[10px] border transition-colors',
                            st === 'solid' ? 'hatch border-verdigris bg-verdigris-soft' : st === 'shaky' ? 'hatch border-copper bg-copper-soft' : st === 'due' ? 'hatch border-dashed border-verdigris bg-sunk' : 'hatch border-rule bg-sunk',
                            on ? 'ring-2 ring-ink ring-offset-2 ring-offset-[var(--sheet)]' : 'hover:border-ink-3',
                          )}
                          style={{ height: `${Math.max(v, 6)}%` }}
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1.5 flex gap-1 sm:gap-1.5">
                  {gm.map((m) => (
                    <span key={m.id} className="min-w-0 flex-1 text-center font-mono text-[11px] text-ink-3">
                      <span className="max-sm:hidden">{m.code}</span><span className="sm:hidden">{m.code?.replace('M', '')}</span>
                    </span>
                  ))}
                </div>
                <span className="mt-1 text-center font-mono text-[11px] font-semibold text-ink-2">{code}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {selNode && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule pt-3">
          <span className="min-w-0 basis-full text-[13.5px] sm:basis-auto sm:flex-1">
            <span className="font-mono text-[12px] text-ink-3">{subjectOf(sel!)?.code} {selNode.code} </span>
            {selNode.name} <span className="text-ink-3">· {STATE_LABEL[selState].toLowerCase()}</span>
          </span>
          <Link to={`/classroom/${selNode.parentId}#${sel}`} className="text-[13px] font-semibold text-ink-2 hover:text-ink">
            Open module
          </Link>
        </div>
      )}

      <p className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-rule pt-3 text-[13px] text-ink-2 [margin-top:0.75rem]">
        <span>
          Series 1: <span className="font-semibold text-ink">{got}/{max}</span>. Most lost in{' '}
          {nodesById.get(worst.subjectId)?.code} ({worst.max - worst.got} marks).
        </span>
        <Link to="/me#marks" className="font-semibold hover:text-ink">
          All marks
        </Link>
      </p>
    </Tile>
  );
}

// ---------- When: due beside the month ----------

function ComingUpTile({ className }: { className?: string }) {
  return (
    <Tile className={className} title="Coming up">
      <div className="mt-3 grid gap-6 md:grid-cols-[1fr_17rem]">
        <DueList />
        <Month />
      </div>
    </Tile>
  );
}

function DueList() {
  const done = useApp((s) => s.done);
  const toggleDone = useApp((s) => s.toggleDone);
  const rows = deadlines.filter((d) => d.id !== 'd4' && daysUntil(d.due) >= -1).sort((a, b) => a.due.localeCompare(b.due));

  return (
    <div className="flex min-w-0 flex-col">
      <SubHead>Due</SubHead>
      <ul className="mt-1">
        {rows.map((d) => {
          const left = daysUntil(d.due);
          const isDone = !!done[d.id];
          const src = messagesById.get(d.sourceMessageId)?.source;
          const soon = !isDone && left <= 1;
          return (
            <li key={d.id} className="grid grid-cols-[4rem_1fr_auto] items-center gap-3 border-b border-rule py-3 last:border-0">
              <span className="leading-tight">
                <span className="block text-[13px] font-semibold">{format(new Date(d.due), 'd MMM')}</span>
                <span className={clsx('block text-[12px]', soon ? 'text-copper-ink' : 'text-ink-3')}>{left <= 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`}</span>
              </span>
              <span className="min-w-0">
                <span className={clsx('line-clamp-2 text-[14px] font-medium leading-snug', isDone && 'text-ink-3 line-through')}>{d.title}</span>
                {src && src.kind !== 'native' && <SourceTag kind={src.kind} className="mt-1" />}
              </span>
              <button
                onClick={() => toggleDone(d.id)}
                aria-pressed={isDone}
                aria-label={isDone ? `Mark ${d.title} not done` : `Mark ${d.title} done`}
                className="btn btn-tertiary h-8 px-3 text-[12px]"
              >
                {isDone ? 'Done' : 'Mark done'}
              </button>
            </li>
          );
        })}
      </ul>
      <Link to="/classroom" className="mt-auto inline-flex items-center gap-1.5 pt-3 text-[13px] font-semibold text-ink-2 hover:text-ink">
        Everything from your class <Icon name="arrow" size={14} />
      </Link>
    </div>
  );
}

function Month() {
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
    <div className="min-w-0">
      <SubHead
        action={
          <span className="flex items-center gap-1">
            <button onClick={() => setOffset(offset - 1)} aria-label="Previous month" className="grid h-7 w-7 place-items-center rounded-full text-ink-3 hover:bg-sunk hover:text-ink">
              <Icon name="chevron" size={14} className="rotate-180" />
            </button>
            <button onClick={() => setOffset(offset + 1)} aria-label="Next month" className="grid h-7 w-7 place-items-center rounded-full text-ink-3 hover:bg-sunk hover:text-ink">
              <Icon name="chevron" size={14} />
            </button>
          </span>
        }
      >
        {format(month, 'MMMM yyyy')}
      </SubHead>
      <div className="mt-2 grid grid-cols-7 gap-1 text-center">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} className="font-mono text-[11px] text-ink-3">
            {d}
          </span>
        ))}
        {cells.map((d, i) => {
          const phone = Math.floor(i / 7) === todayRow ? '' : 'max-sm:hidden';
          if (!d) return <span key={i} className={phone} />;
          const isToday = isSameDay(d, today);
          const past = d < today && !isToday;
          const isExam = examDays.some((e) => isSameDay(e, d));
          const due = dueOn(d);
          return (
            <span
              key={i}
              title={isExam ? `${exam?.name}` : due.map((x) => x.title).join(', ') || undefined}
              className={clsx(
                'relative grid aspect-square place-items-center rounded-[8px] border text-[12.5px] font-medium',
                phone,
                isToday
                  ? 'border-verdigris bg-verdigris text-paper'
                  : isExam
                    ? 'border-ink-2 font-semibold text-ink'
                    : past
                      ? 'border-transparent text-ink-3 opacity-50'
                      : 'border-transparent text-ink-2',
              )}
            >
              {format(d, 'd')}
              {due.length > 0 && !isToday && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-ink-2" />}
            </span>
          );
        })}
      </div>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-3">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] border border-ink-2" />Exam days</span>
        <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-ink-2" />Something due</span>
      </p>
    </div>
  );
}

// ---------- Who: your circle ----------

function CircleTile({ className }: { className?: string }) {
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
    <Tile className={className} title="Your circle">
      {topNode && crowd && (
        <div className="mt-2">
          <div className="flex items-center gap-3">
            <span className="flex -space-x-2">
              {crowd.map((c) => (
                <span key={c.id} className="rounded-full ring-2 ring-[var(--sheet)]">
                  <Avatar id={c.id} size={28} />
                </span>
              ))}
            </span>
            <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-verdigris-soft px-2.5 font-mono text-[11px] text-verdigris-ink">
              <span className="h-1.5 w-1.5 rounded-full bg-verdigris" />live
            </span>
          </div>
          <p className="mt-2.5 text-[14px] leading-snug">
            {who} are on <span className="font-semibold">{subjectOf(topNode)?.code} {nodesById.get(topNode)?.code}</span> right now.
          </p>
          <button onClick={() => navigate(`/practice/${topNode}`)} className="btn btn-secondary mt-3">
            Join them
          </button>
        </div>
      )}
      <div className="mt-5 border-t border-rule pt-4">
        <AskedYou />
      </div>
    </Tile>
  );
}

function AskedYou() {
  const [open, setOpen] = useState<string | undefined>();
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [text, setText] = useState('');
  return (
    <>
      <SubHead>Asked you · {askedYou.filter((a) => !sent[a.id]).length}</SubHead>
      <ul>
        {askedYou.map((a) => (
          <li key={a.id} className="border-b border-rule py-3 last:border-0">
            <p className="flex items-center gap-2 text-[12px] text-ink-3">
              <Avatar id={a.fromId} size={20} />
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
              <button onClick={() => { setOpen(a.id); setText(''); }} className="mt-1 text-[13px] font-semibold text-ink-2 hover:text-ink">
                Answer
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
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

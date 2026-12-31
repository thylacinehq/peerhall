import { useState } from 'react';
import clsx from 'clsx';
import { api } from '../../data/api';
import type { useAction } from '../../data/api/hooks';
import type { SyllabusIndex } from '../../data/api/syllabus';
import type { SlotInfo, TimetableData } from '../../data/api/types';
import { examPhrase, nextExam, nextPortion, useApp } from '../../data/store';
import type { ID, StudyBlock, Weekday } from '../../data/types';
import { DAY_NAMES, DAY_SHORT, fmtTime } from '../../data/week';
import { showToast } from '../../ui/Toast';
import { slotChangeLine } from './week-setup';

// What the phone's week (TimetablePage) and the laptop's (WideWeek) both use: changing a period, the subject picker,
// copying a day, the form for a study block, and what to say about a free period.

export type Run = ReturnType<typeof useAction>['run'];

/** Changes one period. A change to the shared week is live for everyone at once, so it gets an Undo right there. */
export function useSetSlot(td: TimetableData, run: Run) {
  const { tt } = td;
  const shared = td.editableBy === 'member';
  return (d: Weekday, p: number, slot: ID | null) => {
    const was = tt.grid[d]?.[p] ?? null;
    void run(async () => {
      await api.timetable.setSlot(d, p, slot);
      if (shared && was !== slot) {
        showToast({ text: slotChangeLine(DAY_SHORT[d], fmtTime(tt.periods[p].start), slot ? td.slots[slot]?.code : undefined), undo: () => void run(() => api.timetable.setSlot(d, p, was)) });
      }
    });
  };
}

/**
 * What a free period suggests: the shakiest module in the next exam's portion. Signed in nothing is known to be shaky
 * yet, so there it names a module of the portion without calling it that.
 */
export function freeAdvice(syl: SyllabusIndex): { nodeId?: ID; text: string; button: string } {
  const { progress } = useApp.getState();
  const portion = nextPortion();
  const shaky = portion.find((m) => progress[m]?.state === 'shaky');
  const nodeId = shaky ?? portion[0];
  const code = nodeId ? syl.where(nodeId) : '';
  if (!nodeId) return { text: '15 minutes of study here would help.', button: 'Plan a study block here' };
  return { nodeId, text: `${code} is ${shaky ? 'your shakiest module ' : ''}in the ${examPhrase(nextExam())} portion. 15 minutes here would help.`, button: `Plan ${code} here` };
}

/** The subjects and labs a period can hold, plus "Free". The picked one goes into each period tapped. */
export function Brushes({ td, brush, onBrush }: { td: TimetableData; brush: ID | null; onBrush: (id: ID | null) => void }) {
  const shared = td.editableBy === 'member';
  const slotInfo = (id: ID | null): SlotInfo | undefined => (id ? td.slots[id] : undefined);
  return (
    <div className="mt-2">
      <p className="text-[13px] text-ink-2">
        {shared ? 'Pick a subject, then tap the periods it goes in. Each tap changes the week for your whole class.' : 'Pick a subject, then tap the periods it goes in.'}
      </p>
      <div className="-mx-1 mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Subject to place">
        {[...td.slotOrder, null].map((id) => {
          const info = slotInfo(id);
          const on = brush === id;
          return (
            <button
              key={id ?? 'free'}
              role="radio"
              aria-checked={on}
              onClick={() => onBrush(id)}
              className={clsx(
                'hit h-8 rounded-full border px-3 font-mono text-[12px] font-semibold transition-colors',
                on ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-2 hoverable:text-ink',
              )}
            >
              {info?.code ?? 'Free'}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function CopyDay({ td, run }: { td: TimetableData; run: Run }) {
  const { tt } = td;
  const copyDay = (from: Weekday, to: Weekday[]) => void run(() => api.timetable.copyDay(from, to));
  const [from, setFrom] = useState<Weekday>(tt.days[0]);
  const [to, setTo] = useState<Weekday[]>([]);
  const [done, setDone] = useState('');
  const all: Weekday[] = [1, 2, 3, 4, 5, 6];
  return (
    <div className="mt-4 rounded-[16px] border border-rule bg-paper p-4">
      <p className="text-[13px] font-semibold">Same as another day</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
        Copy
        <select
          value={from}
          onChange={(e) => setFrom(Number(e.target.value) as Weekday)}
          aria-label="Day to copy"
          className="h-9 rounded-full border border-rule bg-sheet px-3 text-[13px] text-ink"
        >
          {tt.days.map((d) => (
            <option key={d} value={d}>
              {DAY_NAMES[d]}
            </option>
          ))}
        </select>
        to
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Days to copy to">
        {all
          .filter((d) => d !== from)
          .map((d) => {
            const on = to.includes(d);
            return (
              <button
                key={d}
                aria-pressed={on}
                onClick={() => setTo(on ? to.filter((x) => x !== d) : [...to, d])}
                className={clsx('hit h-8 rounded-full border px-3 text-[12.5px] font-semibold', on ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-2 hoverable:text-ink')}
              >
                {DAY_SHORT[d]}
              </button>
            );
          })}
        <button
          disabled={!to.length}
          onClick={() => {
            copyDay(from, to);
            setDone(`Copied ${DAY_NAMES[from]} to ${to.map((d) => DAY_SHORT[d]).join(', ')}.`);
            setTo([]);
          }}
          className="btn btn-primary ml-auto"
        >
          Copy
        </button>
      </div>
      {done && (
        <p role="status" className="anim-appear mt-2 text-[12.5px] text-verdigris-ink">
          {done}
        </p>
      )}
    </div>
  );
}

const DAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

/** One study block of the student's own: the day, the time, the module and how long. */
export function BlockForm({ syl, day: first = 1, onAdd, onClose }: { syl: SyllabusIndex; day?: Weekday; onAdd: (b: Omit<StudyBlock, 'id'>) => void; onClose: () => void }) {
  // Modules a block can point at: the exam portion when there is one, else every module of the student's subjects.
  const portion = syl.examPortion.length ? syl.examPortion : syl.subjects().flatMap((s) => syl.modulesOf(s.id).map((m) => m.id));
  const [day, setDay] = useState<Weekday>(first);
  const [start, setStart] = useState('21:00');
  const [minutes, setMinutes] = useState(30);
  const [nodeId, setNodeId] = useState<ID>(portion[0]);
  return (
    <form
      className="anim-appear mt-3 grid grid-cols-2 gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onAdd({ day, start, minutes, nodeId });
        onClose();
      }}
    >
      <select value={day} onChange={(e) => setDay(Number(e.target.value) as Weekday)} aria-label="Day" className="h-10 rounded-full border border-rule bg-paper px-3 text-[13px] text-ink">
        {DAYS.map((d) => (
          <option key={d} value={d}>
            {DAY_NAMES[d]}
          </option>
        ))}
      </select>
      <input type="time" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Start time" className="h-10 rounded-full border border-rule bg-paper px-3 font-mono text-[13px] text-ink" />
      <select value={nodeId} onChange={(e) => setNodeId(e.target.value)} aria-label="Module" className="col-span-2 h-10 rounded-full border border-rule bg-paper px-3 text-[13px] text-ink">
        {portion.map((m) => (
          <option key={m} value={m}>
            {syl.where(m)} · {syl.node(m)?.name}
          </option>
        ))}
      </select>
      <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label="How long" className="h-10 rounded-full border border-rule bg-paper px-3 text-[13px] text-ink">
        {[15, 20, 30, 45, 60].map((m) => (
          <option key={m} value={m}>
            {m} min
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary flex-1 justify-center">
          Add
        </button>
        <button type="button" onClick={() => onClose()} className="btn btn-tertiary">
          Cancel
        </button>
      </div>
    </form>
  );
}

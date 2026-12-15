import { useState } from 'react';
import clsx from 'clsx';
import { api } from '../../data/api';
import { explain } from '../../data/api/errors';
import type { Weekday } from '../../data/types';
import { DAY_NAMES, DAY_SHORT, WEEK_ORDER } from '../../data/week';
import { formatClock } from '../../ui/intl';
import { MAX_PERIODS, buildPeriods, type WeekTemplate } from './week-setup';

const field = 'h-10 rounded-full border border-rule bg-paper px-3 font-mono text-[13px] text-ink';

/**
 * "Set up the week" for a class with no timetable yet: the days, then the bell times from a short template. Writes
 * every period as free; subjects go in afterwards with the same editor as any other change. The times are the
 * class's own wall clock, kept as typed.
 */
export function SetUpWeek({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [t, setT] = useState<WeekTemplate>({ days: [1, 2, 3, 4, 5], count: 6, start: '09:00', length: 50, breaks: [{ after: 3, minutes: 45 }] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<WeekTemplate>) => (setT((x) => ({ ...x, ...patch })), setError(''));
  const built = buildPeriods(t);
  const num = (v: string) => (v === '' ? NaN : Math.round(Number(v)));

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="btn btn-primary mt-3">
        Set up the week
      </button>
    );
  }

  const save = async () => {
    if ('error' in built) return setError(built.error);
    if (!t.days.length) return setError('Pick at least one day.');
    setBusy(true);
    try {
      await api.timetable.setUp({ days: t.days, periods: built.periods });
      onDone();
    } catch (e) {
      setError(explain(e));
      setBusy(false);
    }
  };

  return (
    <form
      className="anim-appear mt-3 max-w-[46ch]"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="text-[13px] font-semibold">Days with classes</p>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Days with classes">
        {WEEK_ORDER.map((d) => {
          const on = t.days.includes(d);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={DAY_NAMES[d]}
              onClick={() => set({ days: on ? t.days.filter((x) => x !== d) : ([...t.days, d] as Weekday[]) })}
              className={clsx('hit h-8 rounded-full border px-3 text-[12.5px] font-semibold', on ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-2 hoverable:text-ink')}
            >
              {DAY_SHORT[d]}
            </button>
          );
        })}
      </div>

      <p className="mt-4 text-[13px] font-semibold">Bell times</p>
      <div className="mt-2 grid grid-cols-2 gap-2 text-[12.5px] text-ink-2">
        <label className="flex flex-col gap-1">
          Periods a day
          <input type="number" inputMode="numeric" min={1} max={MAX_PERIODS} value={Number.isNaN(t.count) ? '' : t.count} onChange={(e) => set({ count: num(e.target.value) })} className={field} />
        </label>
        <label className="flex flex-col gap-1">
          First starts at
          <input type="time" value={t.start} onChange={(e) => set({ start: e.target.value })} className={field} />
        </label>
        <label className="flex flex-col gap-1">
          Each lasts (min)
          <input type="number" inputMode="numeric" min={5} max={240} value={Number.isNaN(t.length) ? '' : t.length} onChange={(e) => set({ length: num(e.target.value) })} className={field} />
        </label>
      </div>

      <p className="mt-4 text-[13px] font-semibold">Breaks</p>
      <ul className="mt-1">
        {t.breaks.map((b, i) => (
          <li key={i} className="mt-1.5 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-2">
            After period
            <input type="number" inputMode="numeric" min={1} aria-label={`Break ${i + 1}: after period`} value={Number.isNaN(b.after) ? '' : b.after} onChange={(e) => set({ breaks: t.breaks.map((x, j) => (j === i ? { ...x, after: num(e.target.value) } : x)) })} className={`${field} w-20`} />
            for
            <input type="number" inputMode="numeric" min={1} aria-label={`Break ${i + 1}: minutes`} value={Number.isNaN(b.minutes) ? '' : b.minutes} onChange={(e) => set({ breaks: t.breaks.map((x, j) => (j === i ? { ...x, minutes: num(e.target.value) } : x)) })} className={`${field} w-20`} />
            min
            <button type="button" onClick={() => set({ breaks: t.breaks.filter((_, j) => j !== i) })} className="hit text-[12px] text-ink-3 hoverable:text-ink">
              Remove
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => set({ breaks: [...t.breaks, { after: 1, minutes: 10 }] })} className="btn btn-tertiary mt-2">
        + Add a break
      </button>

      {'periods' in built ? (
        <p className="mt-3 text-[12.5px] text-ink-3" data-testid="week-preview">
          {built.periods.map((p) => `${formatClock(p.start)} to ${formatClock(p.end)}`).join(', ')}.
        </p>
      ) : null}
      {(error || ('error' in built ? built.error : '')) && (
        <p role="alert" className="mt-2 text-[12.5px] text-bad-ink">
          {error || ('error' in built ? built.error : '')}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="btn btn-primary">
          {busy ? 'Saving' : 'Set it for the class'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn btn-tertiary">
          Cancel
        </button>
      </div>
    </form>
  );
}

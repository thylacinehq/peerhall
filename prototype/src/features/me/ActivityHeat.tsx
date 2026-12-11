import { useState } from 'react';
import clsx from 'clsx';
import { Link } from 'react-router-dom';
import { useSessions } from '../../data/api/hooks';
import { QueryView } from '../../ui/QueryView';
import type { StudySession } from '../../data/types';
import type { Weekday } from '../../data/types';
import { BUCKETS, DAY_NAMES, DAY_SHORT, WEEK_ORDER, heat, heatInsight, step, type HeatRange } from '../../data/week';
import { Segmented, Tile } from '../home/HomePage';

/**
 * When the student studies: days across, four parts of the day down, shaded by minutes.
 * One hue (the same teal as minutes practised on Home), more is stronger. Minutes are
 * written in each cell, so colour is never the only carrier. No streaks, no "you missed".
 */

// Steps of the single-hue ramp, mixed into the tile surface so it works in light and dark.
// Mixed in oklab, not oklch: an oklch mix walks the hue from teal through olive on the way to the warm surface.
const FILL = ['', '32%', '55%', '78%', '100%'];
const fill = (k: number) => (k ? { background: `color-mix(in oklab, var(--verdigris) ${FILL[k]}, var(--sheet))` } : undefined);

export function ActivityHeat({ className }: { className?: string }) {
  const q = useSessions();
  return q.status === 'ready' ? (
    <ActivityHeatBody sessions={q.data} className={className} />
  ) : (
    <Tile id="activity" className={className} title="When you study">
      <QueryView q={q} what="Your study time" loading="Reading your study time">
        {() => null}
      </QueryView>
    </Tile>
  );
}

function ActivityHeatBody({ sessions, className }: { sessions: StudySession[]; className?: string }) {
  const [range, setRange] = useState<HeatRange>('week');
  // Hover previews a cell; a tap or keyboard focus keeps it selected after the pointer leaves.
  const [hover, setHover] = useState<{ b: number; c: number } | undefined>();
  const [picked, setPicked] = useState<{ b: number; c: number } | undefined>();
  const focus = hover ?? picked;
  const now = new Date();
  const grid = heat(sessions, now, range);
  const counts = heat(sessions.map((s) => ({ ...s, minutes: 1 })), now, range);
  const max = Math.max(...grid.flat());
  const total = grid.flat().reduce((a, b) => a + b, 0);
  const todayCol = WEEK_ORDER.indexOf(now.getDay() as Weekday);
  const insight = heatInsight(grid);
  const dayTotals = WEEK_ORDER.map((_, c) => grid.reduce((a, row) => a + row[c], 0));

  const detail = focus
    ? (() => {
        const m = grid[focus.b][focus.c];
        const n = counts[focus.b][focus.c];
        const when = `${DAY_NAMES[WEEK_ORDER[focus.c]]} ${BUCKETS[focus.b].label.toLowerCase()}`;
        const tail = range === 'month' ? ', all four weeks together' : '';
        return m ? `${when}: ${m} min over ${n} session${n === 1 ? '' : 's'}${tail}.` : `${when}: nothing${tail}.`;
      })()
    : undefined;

  return (
    <Tile
      id="activity"
      className={className}
      title="When you study"
      action={
        <Segmented
          value={range}
          onChange={(r) => {
            setRange(r);
            setPicked(undefined);
          }}
          options={[
            { id: 'week', label: 'This week' },
            { id: 'month', label: 'Last 4 weeks' },
          ]}
        />
      }
    >
      <div className="mt-3 grid gap-5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] md:items-start">
        <div className="min-w-0">
          <table className="w-full table-fixed border-separate border-spacing-[3px] text-center" onMouseLeave={() => setHover(undefined)}>
            <caption className="sr-only">
              Minutes studied by day and part of the day, {range === 'week' ? 'this week so far' : 'last four weeks added up by weekday'}.
            </caption>
            <colgroup>
              <col className="w-[66px] sm:w-[92px]" />
              {WEEK_ORDER.map((d) => (
                <col key={d} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <td />
                {WEEK_ORDER.map((d, c) => (
                  <th key={d} scope="col" className={clsx('pb-1 text-[12px] font-semibold', range === 'week' && c === todayCol ? 'text-ink' : 'text-ink-3')}>
                    <abbr title={DAY_NAMES[d]} className="no-underline">
                      {DAY_SHORT[d]}
                    </abbr>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {BUCKETS.map((b, bi) => (
                <tr key={b.id}>
                  <th scope="row" className="pr-1.5 text-left align-middle">
                    <span className="block text-[12px] font-semibold leading-tight text-ink-2">{b.label}</span>
                    <span className="block text-[10.5px] leading-tight text-ink-3 max-sm:hidden">{b.range}</span>
                  </th>
                  {WEEK_ORDER.map((d, c) => {
                    const v = grid[bi][c];
                    const k = step(v, max);
                    const future = range === 'week' && c > todayCol;
                    const on = picked?.b === bi && picked.c === c;
                    return (
                      <td
                        key={d}
                        tabIndex={future ? -1 : 0}
                        onMouseEnter={() => !future && setHover({ b: bi, c })}
                        onFocus={() => setPicked({ b: bi, c })}
                        onClick={() => !future && setPicked({ b: bi, c })}
                        aria-label={future ? `${DAY_NAMES[d]} ${b.label}: later this week` : `${DAY_NAMES[d]} ${b.label}: ${v} minutes`}
                        className={clsx(
                          'h-11 rounded-[8px] font-mono text-[11.5px] font-semibold outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ink',
                          future ? 'border border-dashed border-rule' : k === 0 && 'bg-sunk',
                          k >= 3 ? 'text-paper' : 'text-ink',
                          on && 'ring-2 ring-ink',
                        )}
                        style={fill(k)}
                      >
                        {v > 0 ? v : ''}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr>
                <th scope="row" className="pr-1.5 pt-1 text-left text-[11px] font-medium text-ink-3">
                  Total
                </th>
                {dayTotals.map((t, c) => (
                  <td key={c} className="pt-1 font-mono text-[11px] text-ink-3">
                    {range === 'week' && c > todayCol ? '' : t}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11.5px] text-ink-3" aria-hidden="true">
              Less
              {[0, 1, 2, 3, 4].map((k) => (
                <span key={k} className={clsx('h-3.5 w-3.5 rounded-[3px]', k === 0 && 'bg-sunk')} style={fill(k)} />
              ))}
              More
            </span>
            <span className="text-[11.5px] text-ink-3">Minutes in each cell</span>
          </div>
        </div>

        <div className="min-w-0 rounded-[16px] border border-rule bg-paper p-4">
          {total ? (
            <>
              <p className="text-[12.5px] text-ink-3">{range === 'week' ? 'This week so far' : 'Last 4 weeks'}</p>
              <p className="mt-0.5 text-[26px] font-semibold leading-none tracking-[-0.02em]">
                {Math.floor(total / 60)}h {total % 60}m
              </p>
              {insight && <p className="mt-3 text-[14px] leading-snug text-ink">{insight}</p>}
            </>
          ) : (
            <p className="text-[14px] leading-snug text-ink-2">Nothing yet this week. Minutes you read or practise show up here.</p>
          )}
          <p className="mt-3 min-h-[2.6em] text-[12.5px] leading-snug text-ink-2" aria-live="polite">
            {detail ?? 'Tap a cell for its minutes.'}
          </p>
          <Link to="/classroom/timetable" className="hit mt-2 inline-block text-[13px] font-semibold text-ink-2 hover:text-ink">
            Plan study blocks
          </Link>
        </div>
      </div>
    </Tile>
  );
}

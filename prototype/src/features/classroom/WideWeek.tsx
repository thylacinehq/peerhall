import { BackArrow } from '../../ui/BackArrow';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { api } from '../../data/api';
import { useAction, useQuery } from '../../data/api/hooks';
import type { SyllabusIndex } from '../../data/api/syllabus';
import type { TimetableData } from '../../data/api/types';
import type { ID, StudyBlock, Weekday } from '../../data/types';
import { DAY_NAMES, DAY_SHORT, blocksOn, fmtTime, toMin } from '../../data/week';
import { ErrorBox } from '../../ui/QueryView';
import { Icon } from '../../ui/Icon';
import { SuccessCheck } from '../../ui/Feedback';
import { weekStart } from '../home/calendar-logic';
import { BlockForm, Brushes, CopyDay, freeAdvice, useSetSlot, type Run } from './week-parts';
import { classRuns, nextFree, rowTime, weekColumns } from './week-view';

type Cell = { day: Weekday; period: number };
const NONE: StudyBlock[] = [];
const linkCls = 'hit text-[13px] font-semibold text-ink-2 hoverable:text-ink';

/**
 * The week on a laptop: one card that fills the window. The class's periods on top, the student's own blocks as the
 * last row, and one strip at the bottom about the period that is picked. Until one is, the strip is about the next free
 * period, because that is the one a student can still do something with.
 */
export function WideWeek({ td, syl, editing, run, onDone }: { td: TimetableData; syl: SyllabusIndex; editing: boolean; run: Run; onDone: () => void }) {
  const { tt } = td;
  const shared = td.editableBy === 'member';
  const bq = useQuery(() => api.studyBlocks.list(), [], ['blocks']);
  const blocks = bq.status === 'ready' ? bq.data : NONE;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const [picked, setPicked] = useState<Cell | undefined>();
  const [planned, setPlanned] = useState<Cell | undefined>();
  const [adding, setAdding] = useState<Weekday | undefined>();
  const [brush, setBrush] = useState<ID | null>(td.slotOrder[0] ?? null);
  const setSlot = useSetSlot(td, run);
  // A cell picked while viewing must not carry into editing, where a lit cell reads as a placed one.
  useEffect(() => {
    setPicked(undefined);
    setAdding(undefined);
  }, [editing]);

  // The form opens under the week, which can be below the window's edge.
  const form = useRef<HTMLDivElement>(null);
  useEffect(() => {
    form.current?.scrollIntoView({ block: 'nearest' });
  }, [adding]);

  const today = now.getDay();
  const mins = now.getHours() * 60 + now.getMinutes();
  const cols = weekColumns(tt, blocks, now, weekStart());
  const gapBefore = (i: number) => i > 0 && toMin(tt.periods[i].start) - toMin(tt.periods[i - 1].end) >= 30;
  const gaps = tt.periods.filter((_, i) => gapBefore(i)).length;
  const lit = editing ? undefined : (picked ?? (planned ? undefined : nextFree(tt, blocks, now)));
  const infoAt = (c: Cell) => td.slots[tt.grid[c.day]?.[c.period] ?? ''];

  // A lab that runs over consecutive periods is one tall cell when viewing.
  const spanAt = (day: Weekday, i: number) => {
    const row = tt.grid[day] ?? [];
    const id = row[i];
    if (editing || !id || !td.slots[id]?.lab) return 1;
    if (i > 0 && row[i - 1] === id && !gapBefore(i)) return 0;
    let n = 1;
    while (row[i + n] === id && !gapBefore(i + n)) n++;
    return n;
  };

  return (
    <section aria-labelledby="week-h" className="anim-appear mt-5 rounded-tile border border-rule bg-sheet p-6 first:mt-0">
      <div className="flex items-center gap-4">
        {!editing && <BackArrow to="/classroom" />}
        <h1 id="week-h" className="min-w-0 flex-1 text-[30px] font-semibold leading-[1.2] tracking-[-0.02em]">{editing ? (shared ? 'Edit for the class' : 'Edit your copy') : 'This week'}</h1>
        {editing ? (
          <button type="button" onClick={onDone} className="btn btn-secondary">Done</button>
        ) : (
          <p className="text-[14px] text-ink-2">Tap a period to open it</p>
        )}
      </div>
      {editing && <Brushes td={td} brush={brush} onBrush={setBrush} />}

      <table className="week mt-2" style={{ '--rows': tt.periods.length + 1 } as CSSProperties}>
        <caption className="sr-only">Class timetable, {tt.classLabel}. Periods down, days across.</caption>
        <colgroup>
          <col className="week-time" />
          {cols.map((c) => <col key={c.day} />)}
        </colgroup>
        <thead>
          <tr>
            <th scope="col"><span className="sr-only">Time</span></th>
            {cols.map((c) => (
              <th key={c.day} scope="col">
                <abbr title={DAY_NAMES[c.day]} className="font-bold text-ink no-underline">{DAY_SHORT[c.day]}</abbr> {c.date.getDate()}
                {c.day === today && <span className="week-today">Today</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tt.periods.map((p, i) => [
            gapBefore(i) && (
              <tr key={`gap${i}`}>
                <td className="week-line" />
                {classRuns(cols).map((n, k) => (
                  <td key={k} colSpan={n} className="week-line">
                    {k === 0 && `${gaps === 1 ? 'Lunch' : 'Break'}, ${fmtTime(tt.periods[i - 1].end)} to ${fmtTime(p.start)}`}
                  </td>
                ))}
              </tr>
            ),
            <tr key={i}>
              <th scope="row">{rowTime(p.start)}</th>
              {cols.map((c) => {
                if (!c.classes) return i === 0 ? <td key={c.day} rowSpan={tt.periods.length + gaps}><div className="week-off">No classes</div></td> : null;
                const span = spanAt(c.day, i);
                if (span === 0) return null;
                const info = infoAt({ day: c.day, period: i });
                const end = tt.periods[i + span - 1].end;
                const isNow = c.day === today && mins >= toMin(p.start) && mins < toMin(end);
                const on = lit?.day === c.day && lit.period === i;
                // The name starts with the words on the cell, so voice control can say what it sees.
                const untilEnd = info?.lab && span > 1;
                return (
                  <td key={c.day} rowSpan={span}>
                    <button
                      type="button"
                      aria-label={`${info ? `${info.code} ${untilEnd ? `until ${fmtTime(end)}, ${info.name}` : info.name}, ` : ''}${DAY_NAMES[c.day]} ${fmtTime(p.start)} to ${fmtTime(end)}${info ? '' : ': free period'}${isNow ? ', now' : ''}`}
                      aria-pressed={editing ? undefined : on}
                      title={info?.name}
                      onClick={() => {
                        if (editing) return setSlot(c.day, i, brush);
                        setAdding(undefined);
                        setPlanned(undefined);
                        setPicked({ day: c.day, period: i });
                      }}
                      className="week-cell"
                      data-k={!info ? 'free' : info.lab ? 'lab' : undefined}
                      data-now={isNow || undefined}
                      data-on={on || undefined}
                    >
                      {info ? (
                        <>
                          <b>{info.code}</b>{' '}
                          {untilEnd ? <span>until {fmtTime(end).replace(' ', '\u00a0')}</span> : <span className="week-name">{info.name}</span>}
                        </>
                      ) : (
                        <span>Free</span>
                      )}
                    </button>
                  </td>
                );
              })}
            </tr>,
          ])}
        </tbody>
        {!editing && bq.status !== 'error' && (
          <tbody>
            <tr className="week-own">
              <td colSpan={cols.length + 1}>
                <span className="flex items-center gap-2">
                  <Icon name="lock" size={14} /> Your study blocks, only you see these
                  <button type="button" onClick={() => setAdding(cols[0]?.day ?? 1)} className={`${linkCls} ml-auto`}>Add a block</button>
                </span>
              </td>
            </tr>
            <tr>
              <th scope="row">Yours</th>
              {cols.map((c) => {
                const mine = blocksOn(blocks, c.day);
                return (
                  <td key={c.day}>
                    <div className="week-mine">
                      {mine.map((b) => (
                        <div key={b.id} className="week-cell anim-appear" data-k="mine" title={b.nodeId ? syl.node(b.nodeId)?.name : undefined}>
                          <b>{(b.nodeId && syl.where(b.nodeId)) || 'Study'}</b>
                          <span>{fmtTime(b.start)}<span className="week-len">, {b.minutes} min</span></span>
                          <button type="button" onClick={() => void run(() => api.studyBlocks.remove(b.id))} aria-label={`Remove ${DAY_NAMES[c.day]} ${fmtTime(b.start)} block`} className="week-drop hoverable:text-ink">
                            <Icon name="close" size={13} />
                          </button>
                        </div>
                      ))}
                      {!mine.length && (
                        <button type="button" onClick={() => setAdding(c.day)} aria-label={`Add a study block on ${DAY_NAMES[c.day]}`} className="week-cell" data-k="add">
                          <Icon name="plus" size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
          </tbody>
        )}
      </table>

      {editing ? (
        <CopyDay td={td} run={run} />
      ) : bq.status === 'error' ? (
        <ErrorBox what="Your study blocks" error={bq.error} retry={bq.retry} />
      ) : adding !== undefined ? (
        <div ref={form} className="week-form">
          <BlockForm key={adding} syl={syl} day={adding} onAdd={(b) => void run(() => api.studyBlocks.add(b))} onClose={() => setAdding(undefined)} />
        </div>
      ) : planned ? (
        <div className="week-pick" role="status">
          <div>
            <h2 className="flex items-center gap-2 text-[18px] font-bold leading-tight tracking-[-0.01em]"><SuccessCheck /> Planned for {DAY_NAMES[planned.day]} at {fmtTime(tt.periods[planned.period].start)}</h2>
            <p className="mt-1 text-[14.5px] text-ink-2">It is in your study blocks.</p>
          </div>
        </div>
      ) : lit ? (
        <Strip td={td} syl={syl} at={lit} onPlanned={() => (setPicked(undefined), setPlanned(lit))} />
      ) : null}
    </section>
  );
}

/** What the picked period is, and the one thing to do with it. */
function Strip({ td, syl, at, onPlanned }: { td: TimetableData; syl: SyllabusIndex; at: Cell; onPlanned: () => void }) {
  const { run, error } = useAction();
  const info = td.slots[td.tt.grid[at.day]?.[at.period] ?? ''];
  const p = td.tt.periods[at.period];
  const advice = freeAdvice(syl);
  const when = `${DAY_NAMES[at.day]} at ${fmtTime(p.start)}`;
  return (
    <div className="week-pick">
      <div key={`${at.day}-${at.period}`} className="anim-fade min-w-0" aria-live="polite">
        <h2 className="text-[18px] font-bold leading-tight tracking-[-0.01em]">{info ? info.name : `${when} is free`}</h2>
        <p className="mt-1 text-[14.5px] text-ink-2">
          {!info ? advice.text : `${when}. ${info.subjectId ? '' : info.lab ? 'Lab block. Bring the record book.' : 'Not a module subject, so there is nothing to revise here.'}`}
        </p>
        {error && <p role="alert" className="mt-1 text-[13px] text-bad-ink">{error}</p>}
      </div>
      {info?.subjectId ? (
        <div className="flex items-center gap-6">
          <Link to={`/notes?node=${info.subjectId}`} className={linkCls}>Read notes</Link>
          <Link to={`/classroom/${info.subjectId}`} className="btn btn-secondary h-[46px] px-7 text-[15px]">Open {info.code}</Link>
        </div>
      ) : !info ? (
        <button
          type="button"
          onClick={() =>
            void run(async () => {
              await api.studyBlocks.add({ day: at.day, start: p.start, minutes: 15, nodeId: advice.nodeId });
              onPlanned();
            })
          }
          className="btn btn-primary h-[46px] px-7 text-[15px]"
        >
          {advice.button}
        </button>
      ) : null}
    </div>
  );
}

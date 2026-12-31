import { BackArrow } from '../../ui/BackArrow';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import clsx from 'clsx';
import { formatDate } from '../../ui/intl';
import { api } from '../../data/api';
import { useAction, useQuery } from '../../data/api/hooks';
import { useSyllabus, type SyllabusIndex } from '../../data/api/syllabus';
import type { SlotInfo, TimetableData } from '../../data/api/types';
import type { ID, Weekday } from '../../data/types';
import { DAY_NAMES, DAY_SHORT, blocksOn, endOf, fmtTime, timetableStamp, toMin } from '../../data/week';
import { Crumbs } from '../../ui/Crumbs';
import { Icon } from '../../ui/Icon';
import { QueryView } from '../../ui/QueryView';
import { Segmented, Tile } from '../../ui/Tile';
import { Sheet } from '../../ui/Sheet';
import { SuccessCheck } from '../../ui/Feedback';
import { useWide } from '../home/HomeAside';
import { SetUpWeek } from './SetUpWeek';
import { WideWeek } from './WideWeek';
import { BlockForm, Brushes, CopyDay, freeAdvice, useSetSlot, type Run } from './week-parts';
import '../../ui/frame.css';
import '../home/home.css';
import './class.css';

/**
 * The class week. Anyone in the class can set it for everyone; anyone can also change their own copy
 * (the class's stays as it was). Personal study blocks sit underneath and are never shared. A laptop draws it as one
 * card that fills the window (WideWeek), with who set it and the edit button in the sidebar; a phone keeps it all here.
 * ?edit opens it ready to change, because that button is outside this page.
 */
export function TimetablePage() {
  const q = useQuery(() => api.timetable.get(), [], ['timetable']);
  const syl = useSyllabus();
  const box = 'w-full px-4 pb-14 pt-5 lg:p-[var(--gut)]';
  if (q.status !== 'ready' || syl.status !== 'ready') {
    return (
      <div className={box}>
        <div className="flex items-center gap-3">
          <BackArrow to="/classroom" />
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">Timetable</h1>
        </div>
        <QueryView q={q.status === 'ready' ? syl : q} what="The timetable" loading="Reading your class week">
          {() => null}
        </QueryView>
      </div>
    );
  }
  return <TimetableBody td={q.data} syl={syl.data} box={box} />;
}

function TimetableBody({ td, syl, box }: { td: TimetableData; syl: SyllabusIndex; box: string }) {
  const { tt, edited } = td;
  const wide = useWide();
  const [params, setParams] = useSearchParams();
  const mode = params.has('edit') && td.editableBy !== 'none' ? 'edit' : 'view';
  const setMode = (m: 'view' | 'edit') => setParams(m === 'edit' ? { edit: '' } : {}, { replace: true });
  const { run, error } = useAction();
  const setBy = td.setByName;
  // With a server there is one shared week: an edit changes it for everyone, and the labels say so.
  const shared = td.editableBy === 'member';
  const set = tt.periods.length > 0 && tt.days.length > 0;

  return (
    <div className={box}>
      {!(wide && set) && (
      <>
      <Crumbs items={[{ label: td.collegeShort }, { label: tt.classLabel, to: '/classroom' }, { label: 'Timetable' }]} />
      <header className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <BackArrow to="/classroom" />
          <div className="min-w-0">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">Timetable</h1>
          <p className="mt-0.5 text-[13px] text-ink-2">
            {timetableStamp(tt, setBy, (iso) => formatDate(new Date(iso), { day: 'numeric', month: 'short' }))}
          </p>
          </div>
        </div>
        {td.editableBy !== 'none' && (
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { id: 'view', label: 'Week' },
              { id: 'edit', label: shared ? 'Edit for the class' : 'Edit my copy' },
            ]}
          />
        )}
      </header>
      </>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-[14px] border border-rule bg-sheet px-4 py-2.5 text-[13px] text-bad-ink">
          {error}
        </p>
      )}

      {edited && (
        <p className="anim-appear mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] border border-rule bg-sheet px-4 py-2.5 text-[13px] text-ink-2">
          <Icon name="lock" size={14} className="text-ink-3" />
          <span className="min-w-0 flex-1">Your changes are only on your phone. The class timetable is unchanged.</span>
          <button onClick={() => void run(() => api.timetable.reset())} className="hit font-semibold text-ink hoverable:underline">
            Undo my changes
          </button>
        </p>
      )}

      {wide && set ? (
        <WideWeek td={td} syl={syl} editing={mode === 'edit'} run={run} onDone={() => setMode('view')} />
      ) : (
        <div className="mt-4 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <WeekGrid td={td} syl={syl} mode={mode} run={run} onSetUp={() => setMode('edit')} />
          <MyBlocks syl={syl} />
        </div>
      )}
    </div>
  );
}

// ---------- The grid ----------

/** The phone's week, and on any screen the way to set one up when the class has none. */
function WeekGrid({ td, syl, mode, run, onSetUp }: { td: TimetableData; syl: SyllabusIndex; mode: 'view' | 'edit'; run: Run; onSetUp: () => void }) {
  const { tt } = td;
  const slotInfo = (id: ID | null | undefined): SlotInfo | undefined => (id ? td.slots[id] : undefined);
  const isLab = (id: ID) => !!td.slots[id]?.lab;
  const shared = td.editableBy === 'member';
  const setSlot = useSetSlot(td, run);
  const [brush, setBrush] = useState<ID | null>(td.slotOrder[0] ?? null);
  const [picked, setPicked] = useState<{ day: Weekday; period: number } | undefined>();
  const now = new Date();
  const today = now.getDay() as Weekday;
  const mins = now.getHours() * 60 + now.getMinutes();
  const days = tt.days;
  const editing = mode === 'edit';
  // A cell picked while viewing must not carry into editing, where an inverted cell reads as a placed one.
  useEffect(() => setPicked(undefined), [mode]);

  // A lab that runs over consecutive periods is one tall cell when viewing.
  const spanAt = (day: Weekday, i: number) => {
    const row = tt.grid[day] ?? [];
    const id = row[i];
    if (editing || !id || !isLab(id)) return 1;
    if (i > 0 && row[i - 1] === id) return 0;
    let n = 1;
    while (row[i + n] === id) n++;
    return n;
  };

  const pick = picked ? { ...picked, slot: tt.grid[picked.day]?.[picked.period] ?? null } : undefined;

  // A new class has no periods or days until someone in it sets them. Say so instead of drawing an empty grid.
  if (!tt.periods.length || !days.length) {
    return (
      <Tile title="This week">
        <p className="text-[14px] font-semibold text-ink">No timetable yet</p>
        <p className="mt-1 max-w-[46ch] text-[13px] leading-relaxed text-ink-2">
          {td.editableBy === 'none'
            ? 'Anyone in your class can set the week for everyone. When someone does, it shows here.'
            : 'Anyone in your class can set the week for everyone. Pick the days and bell times, then fill in the subjects.'}
        </p>
        {td.editableBy !== 'none' && <SetUpWeek onDone={onSetUp} />}
      </Tile>
    );
  }

  return (
    <Tile title={editing ? (shared ? 'Edit for the class' : 'Edit your copy') : 'This week'} className="max-sm:px-3" action={!editing && <span className="text-[12px] text-ink-3">Tap a period</span>}>
      {editing && <Brushes td={td} brush={brush} onBrush={setBrush} />}

      <div className="mt-3 min-w-0">
        <table className="w-full table-fixed border-separate border-spacing-[3px] text-center">
          <caption className="sr-only">Class timetable, {tt.classLabel}. Periods down, days across.</caption>
          <colgroup>
            <col className="w-[38px] sm:w-[64px]" />
            {days.map((d) => (
              <col key={d} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="sr-only">
                Time
              </th>
              {days.map((d) => (
                <th key={d} scope="col" className={clsx('pb-1 text-[12px] font-semibold', d === today ? 'text-ink' : 'text-ink-3')}>
                  <abbr title={DAY_NAMES[d]} className="no-underline">
                    {DAY_SHORT[d]}
                  </abbr>
                  {d === today && (
                    <>
                      <span className="mx-auto mt-1 block h-1 w-1 rounded-full bg-ink" aria-hidden="true" />
                      <span className="sr-only">today</span>
                    </>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tt.periods.map((p, i) => {
              const gapBefore = i > 0 && toMin(p.start) - toMin(tt.periods[i - 1].end) >= 30;
              return [
                gapBefore && (
                  <tr key={`gap${i}`}>
                    <td />
                    <td colSpan={days.length} className="py-1 text-[11.5px] text-ink-3">
                      Lunch, {fmtTime(tt.periods[i - 1].end)} to {fmtTime(p.start)}
                    </td>
                  </tr>
                ),
                <tr key={i}>
                  <th scope="row" className="pr-1 text-right align-top font-mono text-[10.5px] font-medium leading-tight text-ink-3 sm:text-[11.5px]">
                    {p.start.replace(/^0/, '')}
                  </th>
                  {days.map((d) => {
                    const span = spanAt(d, i);
                    if (span === 0) return null;
                    const id = tt.grid[d]?.[i] ?? null;
                    const info = slotInfo(id);
                    const end = tt.periods[i + span - 1].end;
                    const isNow = d === today && mins >= toMin(p.start) && mins < toMin(end);
                    const on = picked?.day === d && picked.period === i;
                    const label = `${info ? `${info.code}, ` : ''}${DAY_NAMES[d]} ${fmtTime(p.start)} to ${fmtTime(end)}: ${info ? info.name : 'free period'}${isNow ? ', now' : ''}`;
                    return (
                      <td key={d} rowSpan={span} className="p-0 align-top">
                        <button
                          aria-label={label}
                          aria-pressed={editing ? undefined : on}
                          onClick={() => (editing ? setSlot(d, i, brush) : setPicked(on ? undefined : { day: d, period: i }))}
                          className={clsx(
                            'grid w-full place-items-center rounded-[10px] border font-mono text-[11.5px] font-semibold transition-colors sm:text-[12.5px]',
                            span > 1 ? 'h-full min-h-[92px]' : 'h-11',
                            !info && 'hatch border-dashed border-rule text-ink-3',
                            info && !on && 'border-rule bg-paper text-ink',
                            info?.lab && !on && 'bg-sunk',
                            on && 'border-ink bg-ink text-paper',
                            isNow && !on && 'ring-2 ring-ink ring-offset-2 ring-offset-[var(--sheet)]',
                            editing && 'hoverable:border-ink-3',
                          )}
                        >
                          <span className="truncate px-0.5">{info?.code ?? (editing ? '+' : '')}</span>
                        </button>
                      </td>
                    );
                  })}
                </tr>,
              ];
            })}
          </tbody>
        </table>
        <p className="mt-2 text-[11.5px] text-ink-3">
          {fmtTime(tt.periods[0].start)} to {fmtTime(tt.periods[tt.periods.length - 1].end)}. Hatched periods are free.
        </p>
      </div>

      {editing ? (
        <CopyDay td={td} run={run} />
      ) : pick ? (
        // On a phone the detail would open under the grid, half behind the tab bar: it rises as a sheet instead.
        <Sheet title={`${DAY_SHORT[pick.day]} · ${fmtTime(tt.periods[pick.period].start)} to ${fmtTime(tt.periods[pick.period].end)}`} onClose={() => setPicked(undefined)}>
          <div className="px-5 pb-6 pt-2">
            <PeriodDetail td={td} syl={syl} day={pick.day} period={pick.period} slot={pick.slot} />
          </div>
        </Sheet>
      ) : null}
    </Tile>
  );
}

function PeriodDetail({ td, syl, day, period, slot }: { td: TimetableData; syl: SyllabusIndex; day: Weekday; period: number; slot: ID | null }) {
  const { run, error } = useAction();
  const [added, setAdded] = useState(false);
  const info = slot ? td.slots[slot] : undefined;
  const p = td.tt.periods[period];
  const advice = freeAdvice(syl);

  return (
    <div aria-live="polite">
      <p className="mt-1 text-[15px] font-semibold leading-snug">{info ? info.name : 'Free period'}</p>
      {info?.subjectId ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Link to={`/classroom/${info.subjectId}`} className="btn btn-secondary">
            Open {info.code}
          </Link>
          <Link to={`/notes?node=${info.subjectId}`} className="btn btn-tertiary">
            Read notes
          </Link>
        </div>
      ) : !info ? (
        added ? (
          <p role="status" className="anim-fade mt-2 flex items-center gap-1.5 text-[13px] text-ink">
            <SuccessCheck /> Planned. It is in your study blocks.
          </p>
        ) : (
          <div className="mt-2">
            <p className="text-[13px] text-ink-2">
              {advice.text}
            </p>
            <button
              onClick={() =>
                void run(async () => {
                  await api.studyBlocks.add({ day, start: p.start, minutes: 15, nodeId: advice.nodeId });
                  setAdded(true);
                })
              }
              className="btn btn-primary mt-3"
            >
              {advice.button}
            </button>
            {error && <p role="alert" className="mt-2 text-[12.5px] text-bad-ink">{error}</p>}
          </div>
        )
      ) : (
        <p className="mt-2 text-[13px] text-ink-2">{info.lab ? 'Lab block. Bring the record book.' : 'Not a module subject, so there is nothing to revise here.'}</p>
      )}
    </div>
  );
}

// ---------- Personal study blocks ----------

function MyBlocks({ syl }: { syl: SyllabusIndex }) {
  const q = useQuery(() => api.studyBlocks.list(), [], ['blocks']);
  return (
    <QueryView q={q} what="Your study blocks" loading="Reading your study blocks">
      {(blocks) => <MyBlocksBody blocks={blocks} syl={syl} />}
    </QueryView>
  );
}

function MyBlocksBody({ blocks, syl }: { blocks: import('../../data/types').StudyBlock[]; syl: SyllabusIndex }) {
  const { run, error } = useAction();
  const addBlock = (b: Omit<import('../../data/types').StudyBlock, 'id'>) => void run(() => api.studyBlocks.add(b));
  const removeBlock = (id: ID) => void run(() => api.studyBlocks.remove(id));
  const [adding, setAdding] = useState(false);
  const order: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

  return (
    <Tile
      title="Your study blocks"
      action={
        <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-3">
          <Icon name="lock" size={12} /> Only you
        </span>
      }
    >
      {blocks.length ? (
        <ul className="mt-2 divide-y divide-rule">
          {order.flatMap((d) =>
            blocksOn(blocks, d).map((b) => {
              const n = b.nodeId ? syl.node(b.nodeId) : undefined;
              return (
                <li key={b.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-[4.5rem] shrink-0 font-mono text-[12px] leading-tight text-ink-2">
                    {DAY_SHORT[d]}
                    <br />
                    {fmtTime(b.start)}
                  </span>
                  <span className="min-w-0 flex-1 text-[13.5px] leading-snug">
                    {n ? (
                      <>
                        <span className="font-mono text-[12px] text-ink-3">{syl.subjectOf(n.id)?.code} {n.code} </span>
                        {n.name}
                      </>
                    ) : (
                      'Study'
                    )}
                    <span className="block text-[12px] text-ink-3">
                      {b.minutes} min, until {fmtTime(endOf(b))}
                    </span>
                  </span>
                  <button onClick={() => removeBlock(b.id)} aria-label={`Remove ${DAY_NAMES[d]} ${fmtTime(b.start)} block`} className="hit grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 hoverable:text-ink">
                    <Icon name="close" size={14} />
                  </button>
                </li>
              );
            }),
          )}
        </ul>
      ) : (
        <p className="mt-2 text-[13px] text-ink-2">Nothing planned. Tap a free period, or add a block for the evening.</p>
      )}

      {adding ? (
        <BlockForm syl={syl} onAdd={addBlock} onClose={() => setAdding(false)} />
      ) : (
        <button onClick={() => setAdding(true)} className="btn btn-secondary mt-3 self-start">
          + Add a block
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[12.5px] text-bad-ink">
          {error}
        </p>
      )}
    </Tile>
  );
}

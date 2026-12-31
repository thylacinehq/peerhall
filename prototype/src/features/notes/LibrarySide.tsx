import { useState } from 'react';
import clsx from 'clsx';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';
import { Icon } from '../../ui/Icon';
import { plural } from '../../ui/plural';
import { Sheet } from '../../ui/Sheet';
import { ElectiveRow } from '../classroom/ElectivePicks';
import type { Circle, NotesBundle } from './data';
import { CIRCLE_IDS, type SetFilter } from './filter';
import { circleLabel } from './library-text';
import type { LibraryView } from './LibraryViews';

/** Where to look (your class, your college, everyone on the syllabus), in one sheet. */
export function WhereSheet({ circle, board, onPick, onClose }: { circle: Circle; board: string | null; onPick: (c: Circle) => void; onClose: () => void }) {
  return (
    <Sheet title="Where to look" onClose={onClose}>
      <div className="grid gap-1 px-3 py-3" role="radiogroup" aria-label="Where to look">
        {CIRCLE_IDS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={circle === c}
            data-autofocus={circle === c ? '' : undefined}
            onClick={() => {
              onPick(c);
              onClose();
            }}
            className={clsx('press flex min-h-[52px] items-center justify-between rounded-[12px] px-3 text-left text-[14px] hoverable:bg-paper', circle === c ? 'font-semibold text-ink' : 'text-ink-2')}
          >
            {circleLabel(c, board)}
            {circle === c && <Icon name="check" size={16} />}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/** Whose files these are, under the big number: the class or college by name, where there is one. */
const placeName = (c: Circle) =>
  c === 'class' ? (REAL ? realClass.label : 'S5 CSE B') : c === 'college' ? (REAL ? realClass.college : 'Periyar College of Engineering') : '';

const some = (n: number) => (n ? `${n}` : 'none yet');

/** The column beside Notes: how much there is, whose files to show, and the syllabus to narrow it by. */
export function LibrarySide({ b, circle, board, node, topic, term, view, set, files, pages, mine, saved, counts, earlier, word }: {
  b: NotesBundle;
  circle: Circle;
  board: string | null;
  node?: string;
  topic?: string;
  term?: number;
  view: LibraryView;
  set: SetFilter;
  files: number;
  pages: number;
  mine: number;
  saved: number;
  counts: Map<string, number>;
  earlier: { stage: number; list: unknown[] }[];
  word: string;
}) {
  const { syl } = b;
  const [where, setWhere] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [stages, setStages] = useState(false);
  const here = view === 'class' && !term ? syl.subjectOf(node)?.id : undefined;
  // How often a topic came in past papers shows only under the picked module, so ask for that one.
  const asked = useQuery(() => (node ? api.pastQuestions.list({ nodeId: node }) : Promise.resolve([])), [node]);
  const timesAsked = (m: string, tp: string) => (asked.status === 'ready' ? asked.data.filter((p) => p.nodeId === m && p.topic === tp).length : 0);
  const show = (v: LibraryView) => set({ v: v === 'class' ? null : v, term: null });
  const pick = (n: string | null, tp: string | null = null) => set({ node: n, topic: tp, term: null, v: null });
  const place = placeName(circle);
  const early = earlier.reduce((n, e) => n + e.list.length, 0);
  const openStages = stages || !!term;

  return (
    <>
      <section aria-label="What you are looking at" className="now-card">
        <p className="flex justify-between gap-3 text-[13px] font-semibold">
          <span>{circleLabel(circle, board)}</span>
          <button type="button" onClick={() => setWhere(true)} aria-haspopup="dialog" aria-label="Change where to look" className="hit rounded-[4px] hoverable:underline">
            Change
          </button>
        </p>
        <p className="now-code">{plural(files, 'file')}</p>
        <p className="text-[14.5px] leading-snug">{[plural(pages, 'page'), place].filter(Boolean).join(', ')}</p>
      </section>

      <section aria-labelledby="show-h" className="home-side-card">
        <h2 id="show-h" className="mb-1 text-[13px] text-ink-2">Show</h2>
        {(
          [
            ['class', 'Class', `${files}`],
            ['mine', 'Mine', some(mine)],
            ['saved', 'Saved', some(saved)],
          ] as const
        ).map(([v, name, n]) => {
          const on = view === v && !term;
          return (
            <button key={v} type="button" onClick={() => show(v)} aria-pressed={on} data-on={on || undefined} className="note-row">
              <span className="min-w-0 flex-1 truncate">{name}</span>
              <span>{n}</span>
            </button>
          );
        })}
        {early > 0 && (
          <>
            <button type="button" onClick={() => setStages(!openStages)} aria-expanded={openStages} className="note-row">
              <span className="min-w-0 flex-1 truncate">Earlier {word.toLowerCase()}s</span>
              <span>{plural(early, 'file')}</span>
            </button>
            {openStages &&
              earlier.map((e) => (
                <button key={e.stage} type="button" onClick={() => set({ node: null, topic: null, v: null, term: `${e.stage}` })} aria-pressed={term === e.stage} data-sub="" data-on={term === e.stage || undefined} className="note-row !pl-6">
                  <span className="min-w-0 flex-1 truncate">{word} {e.stage}</span>
                  <span>{e.list.length}</span>
                </button>
              ))}
          </>
        )}
      </section>

      <nav aria-label="Browse by subject" className="home-side-card home-side-ask">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h2 className="text-[18px] font-bold leading-tight tracking-[-0.01em]">Subjects</h2>
          <button type="button" onClick={() => pick(null)} aria-pressed={view === 'class' && !node && !topic && !term} className="hit text-[13px] font-semibold hoverable:underline">
            All {files}
          </button>
        </div>
        {syl.subjects().map((s) => {
          const ex = open[s.id] ?? here === s.id;
          const on = here === s.id && node === s.id && !topic;
          return (
            <div key={s.id}>
              <div className="note-row" data-on={on || undefined}>
                <button type="button" onClick={() => (pick(s.id), setOpen({ ...open, [s.id]: true }))} aria-pressed={on} className="flex min-h-9 min-w-0 flex-1 items-center text-left">
                  <b className="min-w-[42px] shrink-0 pr-2 font-bold">{s.code}</b>
                  <span className="min-w-0 flex-1 truncate text-ink-2">{s.name}</span>
                  <span className="shrink-0 pl-2 text-[13px] font-normal text-ink-2">{counts.get(s.id) ?? 'none'}</span>
                </button>
                <button type="button" onClick={() => setOpen({ ...open, [s.id]: !ex })} aria-expanded={ex} aria-label={`${ex ? 'Hide' : 'Show'} ${s.code} modules`} className="note-fold hit">
                  <Icon name="down" size={14} className="transition-transform duration-150" />
                </button>
              </div>
              {ex &&
                syl.modulesOf(s.id).map((m) => {
                  const n = counts.get(m.id);
                  const mOn = here === s.id && node === m.id;
                  // In the exam portion with nothing on it yet: hatched, so the gap is seen.
                  const gap = !n && syl.examPortion.includes(m.id);
                  return (
                    <div key={m.id}>
                      <button type="button" onClick={() => pick(m.id)} aria-pressed={mOn && !topic} data-sub="" data-on={(mOn && !topic) || undefined} title={m.name} className="note-row">
                        <span className="min-w-0 flex-1 truncate">{[m.code, m.name].filter(Boolean).join(' ')}</span>
                        <span className={clsx(gap && 'hatch rounded px-1')} title={gap ? 'In the exam portion, no files yet' : undefined}>
                          {n ?? 'none'}
                          {gap && <span className="sr-only">, in the exam portion</span>}
                        </span>
                      </button>
                      {mOn &&
                        (m.topics ?? []).map((tp) => {
                          const times = timesAsked(m.id, tp);
                          return (
                            <button key={tp} type="button" onClick={() => pick(m.id, tp)} aria-pressed={topic === tp} data-sub="" data-topic="" data-on={topic === tp || undefined} title={tp} className="note-row">
                              <span className="min-w-0 flex-1 truncate">{tp}</span>
                              {times > 1 && <span title={`Asked ${times} times in past papers`} className="shrink-0 text-[12px]">asked {times}x</span>}
                              <span>{counts.get(`${m.id}|${tp}`) ?? 'none'}</span>
                            </button>
                          );
                        })}
                    </div>
                  );
                })}
            </div>
          );
        })}
        <ElectiveRow />
      </nav>
      {where && <WhereSheet circle={circle} board={board} onPick={(c) => set({ in: c })} onClose={() => setWhere(false)} />}
    </>
  );
}

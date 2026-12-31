import type { ReactNode, RefObject } from 'react';
import { Link } from 'react-router';
import clsx from 'clsx';
import { REAL } from '../../data/mode';
import type { SyllabusIndex } from '../../data/api/syllabus';
import { useApp } from '../../data/store';
import { SuccessCheck } from '../../ui/Feedback';
import { Icon } from '../../ui/Icon';
import { PracticeTick } from '../../ui/ModuleTicks';
import { pagesText, whereTag, type PageTag } from './data';
import { moduleChip } from './library-text';
import { SURE, type Fixes } from './look';
import { runPagesText, type PageRun } from './page-runs';

export interface ReaderSideProps {
  fileId: string;
  syl: SyllabusIndex;
  page: number;
  total: number;
  /** The placed range the page sits in, and the topic it shows (a hand fix included). */
  here?: PageTag;
  topic?: string;
  runs: PageRun[];
  hereRun: number;
  runList: RefObject<HTMLOListElement>;
  fixed: Fixes;
  shared: Record<number, boolean>;
  fixing: boolean;
  local: boolean;
  /** Shown when no page of the file has a place. */
  unplaced?: string;
  onFix: (open: boolean) => void;
  onMove: (t: PageTag, to: string, kind?: 'topic' | 'module') => void;
  onPage: (p: number) => void;
  /** Opens the ask sheet. Absent where it would do nothing, or while the tutor's own ask box is on screen. */
  onAsk?: () => void;
}

/** "Module 3" for a module coded M3; any other code is shown as it is. */
const moduleName = (code: string | undefined) => (code ?? '').replace(/^M(\d+)$/, 'Module $1');

/**
 * Beside the page on a laptop: where you are, what else is in the file, and what to do when this page does not make
 * sense or sits under the wrong topic. On a phone and a tablet the same two parts follow the page.
 */
export function ReaderSide(p: ReaderSideProps) {
  const { here, syl } = p;
  const state = useApp((s) => (here ? s.progress[here.nodeId]?.state : undefined));
  const subject = syl.subjectOf(here?.nodeId)?.code;
  const title = p.topic ?? (here ? whereTag(syl, here) : `Page ${p.page}`);
  const module = here ? [subject, moduleName(syl.node(here.nodeId)?.code)].filter(Boolean).join(' ') : '';
  return (
    <>
      <section aria-label="You are reading" className="now-card">
        <p className="flex justify-between gap-3 text-[13px] font-semibold">
          <span>You are reading</span>
          <span>page {p.page} of {p.total}</span>
        </p>
        <h2 key={title} title={title} data-long={title.length > 15 || undefined} className="now-code anim-fade line-clamp-3">{title}</h2>
        <p className="text-[14.5px] leading-snug">{module ? `${module}${state === 'shaky' ? ', which you marked shaky' : ''}` : 'This page has no place on the syllabus yet.'}</p>
        <div aria-hidden="true" className="read-track">
          <i className="transition-transform duration-300" style={{ transform: `scaleX(${p.page / p.total})` }} />
        </div>
      </section>
      <section aria-labelledby="in-file-h" className="home-side-card read-list">
        <h2 id="in-file-h" className="mb-1 text-[13px] text-ink-2">In this file</h2>
        <RunRows {...p} />
        {p.unplaced && <p className="text-[13.5px] text-ink-2">{p.unplaced}</p>}
      </section>
      {here && (
        <section aria-labelledby="stuck-h" className="home-side-card home-side-ask">
          <h2 id="stuck-h" className="text-[18px] font-bold leading-tight tracking-[-0.01em]">{REAL ? 'Is this the right topic?' : 'Stuck on this page?'}</h2>
          <p className="mt-2 text-[14px] leading-normal text-ink-2"><Sure {...p} here={here} title={title} /></p>
          <Actions {...p} here={here} />
        </section>
      )}
    </>
  );
}

function RunRows({ syl, runs, hereRun, runList, fixed, onPage }: ReaderSideProps) {
  const progress = useApp((s) => s.progress);
  // Notes on one module do not repeat its name on every row.
  const several = new Set(runs.map((r) => r.nodeId)).size > 1;
  if (!runs.length) return null;
  return (
    <ol ref={runList} data-page-runs="" className="-mx-2 px-2">
      {runs.map((run, i) => {
        const t = run.tags[0];
        const on = i === hereRun;
        const name = run.topic ?? whereTag(syl, t);
        return (
          <li key={t.from}>
            <button onClick={() => onPage(t.from)} aria-current={on || undefined} data-on={on || undefined} title={name} className="note-row min-h-10">
              <PracticeTick state={progress[run.nodeId]?.state ?? 'untouched'} size="sm" />
              <span key={name} className="anim-fade min-w-0 flex-1 truncate pl-1">{name}</span>
              {isShaky(run, fixed) && <span title="Peerhall is not sure about these pages" className="shrink-0 text-[12.5px] font-semibold text-copper-ink">check</span>}
              <span className="font-mono !text-[12px]">{several && `${syl.node(run.nodeId)?.code ?? ''} `}{runPagesText(run)}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

const isShaky = (run: PageRun, fixed: Fixes) => run.tags.some((x) => x.conf < SURE && !fixed[x.from]);

/** How sure the placement is, or who fixed it. */
function Sure({ here, title, fixed, shared }: { here: PageTag; title: string; fixed: Fixes; shared: Record<number, boolean> }): ReactNode {
  if (fixed[here.from]) {
    return (
      <span className="flex items-center gap-1.5">
        <SuccessCheck className="shrink-0 text-ink-2" /> {shared[here.from] ? 'Fixed by you. Your class sees it too.' : 'Fixed by you, saved on this device.'}
      </span>
    );
  }
  const pct = `${Math.round(here.conf * 100)}% sure`;
  return here.conf < SURE ? (
    <>Peerhall is only <b className="font-semibold text-copper-ink">{pct}</b> this page is about {title}.</>
  ) : (
    <>Peerhall is {pct} this page is about {title}.</>
  );
}

function Actions({ fileId, syl, page, here, topic, fixing, local, onFix, onMove, onAsk }: ReaderSideProps & { here: PageTag }) {
  const mod = syl.node(here.nodeId);
  return (
    <>
      {fixing && !local && (
        <div className="anim-appear mt-3 rounded-card border border-rule bg-paper p-3">
          <p className="text-[13px] font-semibold">Move {pagesText(here)} to:</p>
          <p className="mt-2.5 text-[12px] text-ink-2">Another module</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {syl
              .modulesOf(syl.subjectOf(here.nodeId)?.id ?? '')
              .filter((m) => m.id !== here.nodeId)
              .map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title={m.name}
                  onClick={() => onMove(here, moduleChip(m.code, m.name, 40), 'module')}
                  className="hit inline-flex h-9 items-center rounded-full border border-dashed border-rule px-3 text-[12.5px] text-ink-2 hoverable:border-ink-3"
                >
                  {moduleChip(m.code, m.name)}
                </button>
              ))}
          </div>
          <p className="mt-3 text-[12px] text-ink-2">Topics in {whereTag(syl, here)}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {(mod?.topics ?? []).map((tp) => (
              <button
                key={tp}
                type="button"
                disabled={tp === topic}
                aria-pressed={tp === topic}
                onClick={() => onMove(here, tp)}
                className={clsx(
                  'hit inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-left text-[12.5px]',
                  tp === topic ? 'cursor-default border-ink bg-sunk text-ink' : 'border-rule hoverable:border-ink-3',
                )}
              >
                {tp === topic && <Icon name="check" size={14} />}
                {tp}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {onAsk && (
          <button onClick={onAsk} className="btn btn-primary">
            Ask about this page
          </button>
        )}
        {local ? (
          <Link to={`/notes/${fileId}/review?page=${page}`} className="btn btn-tertiary">
            Wrong topic?
          </Link>
        ) : (
          <button onClick={() => onFix(!fixing)} aria-expanded={fixing} className="btn btn-tertiary">
            {fixing ? 'Cancel' : 'Wrong topic?'}
          </button>
        )}
      </div>
    </>
  );
}

/** Phone and tablet: the same two parts under the page, with the file's topics as a strip to swipe. */
export function ReaderBelow(p: ReaderSideProps) {
  const { here, syl, runs, hereRun, runList, fixed } = p;
  const progress = useApp((s) => s.progress);
  const title = p.topic ?? (here ? whereTag(syl, here) : '');
  return (
    <aside data-reader-rail="" aria-label="About this page" className="flex min-w-0 flex-col gap-4">
      {here && (
        <section className="flex flex-col rounded-tile border border-rule bg-sheet p-5">
          <p className="label-caps text-ink-3">This page</p>
          <p key={`${here.from}-${title}`} className="anim-appear mt-2 text-[15px] font-semibold leading-snug">
            {[...new Set([whereTag(syl, here), title])].join(' · ')}
          </p>
          {progress[here.nodeId]?.state === 'shaky' && (
            <p className="mt-1.5 text-[13px] text-ink">
              You marked {whereTag(syl, here)} as <b className="font-semibold text-copper-ink">shaky</b>. These pages are the ones to read.
            </p>
          )}
          <p className="mt-1 text-[12.5px] text-ink-2"><Sure {...p} here={here} title={title} /></p>
          <Actions {...p} here={here} />
        </section>
      )}
      {/* Never shrinks inside the rail: a shrunk card with overflow-hidden is what cut the list off (issues #4, #5). */}
      <section className="min-w-0 shrink-0 overflow-hidden rounded-tile border border-rule bg-sheet p-5">
        <p className="label-caps text-ink-3">In this file</p>
        <ol ref={runList} data-page-runs="" className="-mx-5 mt-3 flex snap-x gap-2 overflow-x-auto px-5 pb-1">
          {runs.map((run, i) => {
            const t = run.tags[0];
            const on = i === hereRun;
            return (
              <li key={t.from} className="w-[15rem] shrink-0 snap-start">
                <button
                  onClick={() => p.onPage(t.from)}
                  aria-current={on || undefined}
                  className={clsx('press flex min-h-14 w-full items-center gap-2.5 rounded-[14px] border px-3 py-2 text-left', on ? 'border-ink-2 bg-paper' : 'border-rule hoverable:border-ink-3 hoverable:bg-paper')}
                >
                  <PracticeTick state={progress[run.nodeId]?.state ?? 'untouched'} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span key={run.topic} className="anim-fade block truncate text-[13px] font-medium">{run.topic}</span>
                    <span className="block truncate font-mono text-[12px] text-ink-2">{runPagesText(run)} · {whereTag(syl, t)}</span>
                  </span>
                  {isShaky(run, fixed) && (
                    <span title="Peerhall is not sure about these pages" className="rounded-full border border-dashed border-copper px-2 py-0.5 text-[12px] text-copper-ink">check</span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
        {p.unplaced && <p className="mt-2 text-[13px] text-ink-2">{p.unplaced}</p>}
      </section>
    </aside>
  );
}

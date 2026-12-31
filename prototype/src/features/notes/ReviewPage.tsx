import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import clsx from 'clsx';
import { isLocalId, useLocalFiles } from '../../data/local-files';
import type { LocalFile } from '../../data/local-db';
import { modulesOf, nodesById } from '../../data/store';
import { applyFix, confirmAll, confirmRange, counts, isUnread, isUnsure, labelsCsv, reviewOrder, runEnd, type Fix, type PlacedPage } from '../../placement/review';
import { PageHeader } from '../../ui/Bento';
import { Icon } from '../../ui/Icon';
import { StateView } from '../../ui/StateView';
import { Sheet } from '../../ui/Sheet';
import { Segmented, Tile } from '../../ui/Tile';
import { Thumb } from './Thumb';
import { showToast } from '../../ui/Toast';
import { SuccessCheck } from '../../ui/Feedback';
import { plural } from '../../ui/plural';
import { IconBtn } from './ReaderToolbar';
import { NoSide, SideSlot, useMinWidth } from './SideSlot';
import '../../ui/frame.css';
import '../home/home.css';
import './notes.css';

/**
 * Page by page: where each page of a file added on this device was placed, how sure the reader is,
 * and a quick way to fix it. Unsure pages come first; confident ones fold away until asked for. One tap, All correct,
 * accepts every page. Fixing takes a range, because notes stay on one topic for many pages. The pages you check or fix
 * become labels you can download.
 */

const LEVEL: Record<PlacedPage['confidence'], string> = { high: 'High', medium: 'Medium', low: 'Low' };

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ReviewPage() {
  const { fileId = '' } = useParams();
  const load = useLocalFiles((s) => s.load);
  const ready = useLocalFiles((s) => s.ready);
  const f = useLocalFiles((s) => s.files.find((x) => x.id === fileId));
  useEffect(() => {
    void load();
  }, [load]);

  if (!f) {
    return (
      <>
      <NoSide />
      {isLocalId(fileId) && !ready ? (
        <StateView kind="loading" variant="page" label="Opening your file" />
      ) : (
        <StateView
          kind="not-found"
          what={isLocalId(fileId) ? 'removed' : 'link'}
          body="Only files you added on this device can be checked here. This one is not on this device."
          primary={{ label: 'Back to notes', to: '/notes' }}
        />
      )}
      </>
    );
  }
  return <Review f={f} />;
}

function Review({ f }: { f: LocalFile }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const setPages = useLocalFiles((s) => s.setPages);
  const wide = useMinWidth(1280);
  const [view, setView] = useState<'look' | 'all'>('look');
  const [fixing, setFixing] = useState<number | null>(() => Number(params.get('page')) || null);
  const [saveError, setSaveError] = useState(false);
  const mods = modulesOf(f.subjectId);
  const subject = nodesById.get(f.subjectId);
  const c = counts(f.pages);
  const title = f.name.replace(/\.pdf$/i, '');

  const commit = (next: PlacedPage[]) => {
    setSaveError(false);
    setPages(f.id, next).catch(() => setSaveError(true));
  };
  // Every placement change can be taken back: the toast holds the pages as they were.
  const change = (next: PlacedPage[], text: string) => {
    const before = useLocalFiles.getState().files.find((x) => x.id === f.id)?.pages ?? f.pages;
    commit(next);
    showToast({ text, undo: () => commit(before) });
  };
  // "Looks right" says Checked for a beat before the row leaves the To check list.
  const [leaving, setLeaving] = useState<number | null>(null);
  const looksRight = (page: number) => {
    setLeaving(page);
    window.setTimeout(() => {
      setLeaving(null);
      // Read the pages now, not at the tap: a fix made inside the beat must not be undone by it.
      const latest = useLocalFiles.getState().files.find((x) => x.id === f.id)?.pages ?? f.pages;
      change(confirmRange(latest, page, page), `Checked p ${page}`);
    }, 260);
  };

  // To check: unsure pages open, the rest folded behind one line until asked for (tester: "so many steps").
  const [more, setMore] = useState(false);
  const { rows, folded, foldMedium } = useMemo(() => {
    if (view === 'all') return { rows: [...f.pages], folded: 0, foldMedium: false };
    const open = reviewOrder(f.pages).filter((p) => !p.checked);
    const rest = open.filter((p) => !isUnsure(p));
    const shownRows = more ? open : open.filter(isUnsure);
    return { rows: shownRows, folded: more ? 0 : rest.length, foldMedium: rest.some((p) => p.confidence === 'medium') };
  }, [f.pages, view, more]);
  const toLook = f.pages.length - c.checked;
  // Photo pages have no placement to accept: they stay on the list until someone places them.
  const toAccept = f.pages.filter((p) => !p.checked && !isUnread(p)).length;
  const allCorrect = () => change(confirmAll(f.pages), `Marked ${plural(toAccept, 'page')} correct`);
  const save = () => {
    const name = `${title}-labels.csv`;
    download(name, labelsCsv(f.name, f.subjectId, f.pages));
    // Downloads are silent on most systems: say it happened, and name the file.
    showToast({ text: 'Downloaded', detail: name });
  };
  const labelsNote = (
    <details className="mt-1 text-[13px] text-ink-2">
      <summary className="hit inline-flex min-h-9 cursor-pointer items-center underline decoration-dotted underline-offset-[3px]">What are labels?</summary>
      <p className="anim-appear mt-1 max-w-read leading-snug">
        Pages you check or fix become labels: a page range with its module and topic. The rest are only the reader's guess, so they are left out. Pages with no text, such as photos, are never guessed.
      </p>
    </details>
  );
  // The one way to accept every page. The toast can take it back. Once all are checked, labels are the next thing.
  const accept = toAccept > 0 && (
    <button onClick={allCorrect} className="btn btn-primary">
      <Icon name="check" size={16} /> All correct
    </button>
  );
  const saveLabels = (
    <button onClick={save} disabled={c.checked === 0} className={clsx('btn', toAccept > 0 ? 'btn-tertiary disabled:cursor-not-allowed disabled:opacity-50' : 'btn-primary')}>
      {c.checked === 0 ? 'Download labels (check a page first)' : 'Download labels (CSV)'}
    </button>
  );
  const saveFailed = saveError && (
    <p role="alert" className="mt-3 text-[13px] text-copper-ink">
      This browser could not save your change. It may be out of space.
    </p>
  );
  const sure = [
    ['High', c.high, false],
    ['Medium', c.medium, false],
    ['Low', c.low, true],
    ['No text', c.noText, true],
  ] as const;
  const where = (p: PlacedPage) => (p.module ? `${subject?.code ?? ''} ${p.module}` : '');

  const openFile = (
    <Link to={`/notes/${f.id}`} className="btn btn-secondary">
      <Icon name="file" size={15} /> Open the file
    </Link>
  );
  return (
    <div className="px-4 pb-24 pt-5 sm:px-6 lg:p-[var(--gut)]">
      {wide ? (
        <>
          <SideSlot label="Where it stands">
            <section aria-label="Checked so far" className="now-card">
              <p className="flex justify-between gap-3 text-[13px] font-semibold">
                <span>You are checking</span>
                <span>{plural(f.pages.length, 'page')}</span>
              </p>
              <p className="now-code">{toLook ? `${toLook} to check` : 'All checked'}</p>
              <p title={title} className="truncate text-[14.5px] leading-snug">{[subject?.code, title].filter(Boolean).join(', ')}</p>
              <div className="read-track" role="img" aria-label={`${c.checked} of ${f.pages.length} pages checked`}>
                <i className="transition-transform duration-300" style={{ transform: `scaleX(${c.checked / f.pages.length})` }} />
              </div>
            </section>
            <section aria-labelledby="sure-h" className="home-side-card">
              <h2 id="sure-h" className="mb-1 text-[13px] text-ink-2">How sure Peerhall is</h2>
              <ul>
                {sure.map(([k, n, shaky]) => (
                  <li key={k} className="flex min-h-9 items-center justify-between text-[14.5px]">
                    <span className={shaky && n ? 'font-semibold text-copper-ink' : undefined}>{k}</span>
                    <span className="text-[13px] text-ink-2">{n || 'none'}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="labels-h" className="home-side-card home-side-ask">
              <h2 id="labels-h" className="text-[18px] font-bold leading-tight tracking-[-0.01em]">Labels</h2>
              <p className="mt-2 text-[14px] leading-normal text-ink-2">Only checked pages become labels.</p>
              {labelsNote}
              <div className="mt-3">{saveLabels}</div>
            </section>
          </SideSlot>
          <section className="note-list mb-5">
            <div className="flex items-center gap-3">
              <IconBtn icon="chevron" label="Back to notes" tip="Back to notes" flip onClick={() => navigate('/notes')} />
              <div className="min-w-0 flex-1">
                <h1 className="text-[18px] font-semibold tracking-[-0.015em]">Check placements</h1>
                <p className="truncate text-[13px] text-ink-2">{title}, only on this device</p>
              </div>
              {openFile}
              {accept}
            </div>
            {saveFailed}
          </section>
        </>
      ) : (
      <>
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => navigate('/notes')} className="btn btn-tertiary -ml-2">
          <Icon name="chevron" size={16} className="rotate-180" /> Notes
        </button>
      </div>
      <div className="mt-2">
        <PageHeader
          title="Check placements"
          sub={
            <>
              <span className="break-all text-ink-2">{title}</span> · {subject?.code} · {f.pages.length} pages · only on this device
            </>
          }
          pill={openFile}
        />
      </div>

        <Tile className="mt-4" title="Where it stands">
          <ul className="mt-3 flex flex-wrap gap-2 text-[13px]" aria-label="How sure the reader is">
            {sure.map(([k, n, shaky]) => (
              <li key={k} className={clsx('inline-flex h-8 items-center gap-2 rounded-full border px-3', shaky ? 'border-dashed border-copper text-copper-ink' : 'border-rule text-ink', n === 0 && 'opacity-50')}>
                {k} <span className="font-mono text-[13px] font-medium">{n}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[14px]">
            <b className="font-mono font-semibold">{c.checked}</b> of <b className="font-mono font-semibold">{f.pages.length}</b> checked. Only checked pages become labels.
          </p>
          {labelsNote}
          {/* Checked pages fill in ink, not teal: progress is not the next thing to press. */}
          <span className="mt-3 flex h-2 w-full gap-[2px]" role="img" aria-label={`${c.checked} of ${f.pages.length} pages checked`}>
            {f.pages.map((p) => (
              <span key={p.page} title={`p ${p.page}`} className={clsx('h-full flex-1 rounded-[1px] transition-colors duration-200', p.checked ? 'bg-ink-2' : 'bg-rule')} />
            ))}
          </span>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {accept}
            {saveLabels}
          </div>
          {saveFailed}
        </Tile>
      </>
      )}

        <Tile
          className={wide ? undefined : 'mt-4'}
          title={
            <>
              Pages <span className="font-mono text-[12px] font-medium text-ink-3">{rows.length + folded}</span>
            </>
          }
          action={
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { id: 'look', label: `To check ${toLook}` },
                { id: 'all', label: `All pages ${f.pages.length}` },
              ]}
            />
          }
        >
          {rows.length === 0 && folded === 0 ? (
            <div className="anim-appear mt-3 rounded-[18px] border border-rule bg-sunk/40">
              <StateView kind="empty" compact title={`All ${plural(f.pages.length, 'page')} checked`} body="Your labels are ready. Switch to All pages to change one." />
            </div>
          ) : rows.length === 0 ? null : (
            <ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {rows.map((p) => (
                <li key={p.page} className={clsx('flex gap-3 rounded-[18px] border border-rule bg-paper p-3', leaving === p.page && 'anim-exit')}>
                  <Link to={`/notes/${f.id}?page=${p.page}`} aria-label={`Open page ${p.page}`} className="hit shrink-0 self-start">
                    <Thumb fileId={f.id} page={p.page} label={`Page ${p.page}`} />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[12.5px]">p {p.page}</span>
                      {p.checked || leaving === p.page ? (
                        <span className="inline-flex items-center gap-1 text-[12px] text-ink">
                          <SuccessCheck size={13} /> Checked
                        </span>
                      ) : p.needsVision ? (
                        <span className="rounded-full border border-dashed border-copper px-2 py-0.5 text-[12px] text-copper-ink">No text</span>
                      ) : (
                        <span
                          className={clsx(
                            'rounded-full border px-2 py-0.5 text-[12px]',
                            p.confidence === 'high' && 'border-rule text-ink',
                            p.confidence === 'medium' && 'border-rule text-ink-2',
                            p.confidence === 'low' && 'border-dashed border-copper text-copper-ink',
                          )}
                        >
                          {LEVEL[p.confidence]}
                        </span>
                      )}
                      {p.textUnreadable && !p.checked && (
                        <span className="rounded-full border border-dashed border-copper px-2 py-0.5 text-[12px] text-copper-ink">Text unreadable</span>
                      )}
                    </span>
                    <span className="mt-1 block text-[13.5px] leading-snug">
                      {p.needsVision && !p.checked ? (
                        <span className="text-ink-2">Needs a photo reader. It is not placed.</span>
                      ) : p.module ? (
                        <>
                          <span className="font-mono text-[12.5px] text-ink-2">{where(p)}</span> {p.topic ?? <span className="text-ink-2">module only</span>}
                        </>
                      ) : (
                        <span className="text-ink-2">Not on the syllabus</span>
                      )}
                    </span>
                    <span className="mt-2 flex flex-wrap gap-2">
                      {!p.checked && !(p.needsVision && !p.module) && (
                        <button onClick={() => looksRight(p.page)} disabled={leaving === p.page} className="btn btn-secondary h-8 px-3 text-[12.5px]">
                          Looks right
                        </button>
                      )}
                      <button onClick={() => setFixing(p.page)} className="btn btn-secondary h-8 px-3 text-[12.5px]">
                        Fix
                      </button>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {folded > 0 && (
            <button onClick={() => setMore(true)} className="btn btn-tertiary mt-3 -ml-2">
              {rows.length === 0 ? `All ${plural(folded, 'page')}` : `${plural(folded, 'more page', 'more pages')}`} placed with {foldMedium ? 'medium or high' : 'high'} confidence, show
            </button>
          )}
        </Tile>

      {fixing !== null && (
        <FixSheet
          pages={f.pages}
          start={fixing}
          modules={mods.map((m) => ({ code: m.code ?? '', name: m.name, topics: m.topics ?? [] }))}
          subjectCode={subject?.code ?? ''}
          onClose={() => setFixing(null)}
          onApply={(from, to, fix) => {
            const range = from === to ? `p ${from}` : `pages ${from}-${to}`;
            change(applyFix(f.pages, from, to, fix), fix === 'off' ? `Marked ${range} as not on the syllabus` : `Moved ${range} to ${fix.topic ?? `${subject?.code ?? ''} ${fix.module}`.trim()}`);
            setFixing(null);
          }}
        />
      )}
    </div>
  );
}

/** Pick a range, then a module, then a topic. The topic tap applies the fix. */
function FixSheet({
  pages,
  start,
  modules,
  subjectCode,
  onClose,
  onApply,
}: {
  pages: PlacedPage[];
  start: number;
  modules: { code: string; name: string; topics: string[] }[];
  subjectCode: string;
  onClose: () => void;
  onApply: (from: number, to: number, fix: Fix) => void;
}) {
  const total = pages.length;
  const first = pages.find((p) => p.page === start);
  // Notes stay on one topic for many pages, so the range starts as the whole run this page sits in.
  const [from, setFrom] = useState(Math.min(total, Math.max(1, start)));
  const [to, setTo] = useState(runEnd(pages, start));
  const [mod, setMod] = useState<string>(first?.module ?? modules[0]?.code ?? '');
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const n = hi - lo + 1;
  const clamp = (v: string) => Math.min(total, Math.max(1, Math.round(Number(v)) || 1));
  const topics = modules.find((m) => m.code === mod)?.topics ?? [];

  return (
    <Sheet title={`Fix ${n === 1 ? `page ${lo}` : `pages ${lo} to ${hi}`}`} onClose={onClose}>
      <div className="space-y-5 px-5 py-4">
        <div>
          <p className="text-[13px] font-semibold">Pages</p>
          <div className="mt-1.5 flex items-center gap-2 text-[13.5px]">
            <label className="flex items-center gap-2">
              <span className="text-ink-2">From</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={total}
                value={from}
                onChange={(e) => setFrom(clamp(e.target.value))}
                aria-label="First page"
                className="h-11 w-20 rounded-field border border-rule bg-sunk px-3 font-mono text-[14px] outline-none focus:border-ink-2"
              />
            </label>
            <label className="flex items-center gap-2">
              <span className="text-ink-2">to</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={total}
                value={to}
                onChange={(e) => setTo(clamp(e.target.value))}
                aria-label="Last page"
                className="h-11 w-20 rounded-field border border-rule bg-sunk px-3 font-mono text-[14px] outline-none focus:border-ink-2"
              />
            </label>
            <span className="font-mono text-[12px] text-ink-3">of {total}</span>
          </div>
          <p className="mt-1.5 text-[12.5px] text-ink-2">Starts at the end of the run that has the same placement. Change it if the notes switch topic sooner.</p>
        </div>

        <div>
          <p className="text-[13px] font-semibold">Module</p>
          <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup" aria-label="Module">
            {modules.map((m) => (
              <button
                key={m.code}
                role="radio"
                aria-checked={mod === m.code}
                onClick={() => setMod(m.code)}
                title={m.name}
                className={clsx(
                  'hit inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[13px]',
                  mod === m.code ? 'border-ink bg-sunk text-ink' : 'border-rule text-ink-2 hoverable:border-ink-3',
                )}
              >
                {mod === m.code && <Icon name="check" size={14} className="anim-digit" />}
                <span className="font-mono text-[12px]">{subjectCode} {m.code}</span>
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[12.5px] text-ink-2">{modules.find((m) => m.code === mod)?.name}</p>
        </div>

        <div>
          <p className="text-[13px] font-semibold">Topic</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {topics.map((t) => (
              <button
                key={t}
                onClick={() => onApply(lo, hi, { module: mod, topic: t })}
                className="hit inline-flex h-9 items-center rounded-full border border-rule px-3.5 text-[13px] hoverable:border-ink-3"
              >
                {t}
              </button>
            ))}
            <button
              onClick={() => onApply(lo, hi, { module: mod, topic: null })}
              className="hit inline-flex h-9 items-center rounded-full border border-dashed border-rule px-3.5 text-[13px] text-ink-2 hoverable:border-ink-3"
            >
              Module only
            </button>
          </div>
        </div>

        <div className="border-t border-rule pt-4">
          <button onClick={() => onApply(lo, hi, 'off')} className="btn btn-secondary">
            Not on the syllabus
          </button>
          <p className="mt-1.5 text-[12.5px] text-ink-2">Covers, blank pages, and pages from another subject.</p>
        </div>
      </div>
    </Sheet>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import clsx from 'clsx';
import { isLocalId, useLocalFiles } from '../../data/local-files';
import type { LocalFile } from '../../data/local-db';
import { modulesOf, nodesById } from '../../data/store';
import { applyFix, confirmRange, counts, labelsCsv, reviewOrder, runEnd, type Fix, type PlacedPage } from '../../placement/review';
import { PageHeader } from '../../ui/Bento';
import { Icon } from '../../ui/Icon';
import { StateView } from '../../ui/StateView';
import { Sheet } from '../../ui/Sheet';
import { Segmented, Tile } from '../home/HomePage';
import { Thumb } from './Thumb';

/**
 * Page by page: where each page of a file added on this device was placed, how sure the reader is,
 * and a quick way to fix it. Pages are listed least sure first. Fixing takes a range, because notes
 * stay on one topic for many pages. The pages you check or fix become labels you can download.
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
      isLocalId(fileId) && !ready ? (
        <StateView kind="loading" variant="page" label="Opening your file" />
      ) : (
        <StateView
          kind="not-found"
          what={isLocalId(fileId) ? 'removed' : 'link'}
          body="Only files you added on this device can be checked here. This one is not on this device."
          primary={{ label: 'Back to notes', to: '/notes' }}
        />
      )
    );
  }
  return <Review f={f} />;
}

function Review({ f }: { f: LocalFile }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const setPages = useLocalFiles((s) => s.setPages);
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

  const rows = useMemo(() => {
    const ordered = reviewOrder(f.pages);
    return view === 'all' ? [...f.pages] : ordered.filter((p) => !p.checked);
  }, [f.pages, view]);
  const toLook = f.pages.length - c.checked;
  const where = (p: PlacedPage) => (p.module ? `${subject?.code ?? ''} ${p.module}` : '');

  return (
    <div className="mx-auto max-w-[78rem] px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-6">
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
          pill={
            <Link to={`/notes/${f.id}`} className="btn btn-secondary">
              <Icon name="file" size={15} /> Open the file
            </Link>
          }
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3 lg:items-start">
        <Tile className="lg:col-span-3" title="Where it stands">
          <ul className="mt-3 flex flex-wrap gap-2 text-[13px]" aria-label="How sure the reader is">
            {(
              [
                ['High', c.high, 'border-verdigris text-verdigris-ink'],
                ['Medium', c.medium, 'border-rule text-ink'],
                ['Low', c.low, 'border-dashed border-copper text-copper-ink'],
                ['No text', c.noText, 'border-dashed border-copper text-copper-ink'],
              ] as const
            ).map(([k, n, tone]) => (
              <li key={k} className={clsx('inline-flex h-8 items-center gap-2 rounded-full border px-3', tone)}>
                {k} <span className="font-mono text-[13px] font-medium">{n}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[14px]">
            <span className="font-mono">{c.checked}</span> of <span className="font-mono">{f.pages.length}</span> pages checked.
            Pages you check or fix become labels. The rest are only the reader's guess, so they are left out. Pages with no text, such as photos, are never guessed.
          </p>
          <span className="mt-3 flex h-2 w-full gap-[2px]" role="img" aria-label={`${c.checked} of ${f.pages.length} pages checked`}>
            {f.pages.map((p) => (
              <span key={p.page} className={clsx('h-full flex-1 rounded-[1px]', p.checked ? 'bg-verdigris' : 'bg-rule')} />
            ))}
          </span>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              onClick={() => download(`${title}-labels.csv`, labelsCsv(f.name, f.subjectId, f.pages))}
              disabled={c.checked === 0}
              className="btn btn-primary"
            >
              Download labels (CSV)
            </button>
            <button onClick={() => commit(confirmRange(f.pages, 1, f.pages.length))} disabled={toLook === 0} className="btn btn-secondary">
              Mark every page as checked
            </button>
          </div>
          {saveError && (
            <p role="alert" className="mt-3 text-[13px] text-copper-ink">
              This browser could not save your change. It may be out of space.
            </p>
          )}
        </Tile>

        <Tile
          className="lg:col-span-3"
          title={
            <>
              Pages <span className="font-mono text-[12px] font-medium text-ink-3">{rows.length}</span>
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
          {rows.length === 0 ? (
            <div className="mt-3 rounded-[18px] border border-rule bg-sunk/40 p-6 text-center">
              <p className="text-[14px] text-ink-2">Every page is checked. Download the labels, or switch to all pages to change one.</p>
            </div>
          ) : (
            <ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {rows.map((p) => (
                <li key={p.page} className="flex gap-3 rounded-[18px] border border-rule bg-paper p-3">
                  <Link to={`/notes/${f.id}?page=${p.page}`} aria-label={`Open page ${p.page}`} className="hit shrink-0 self-start">
                    <Thumb fileId={f.id} page={p.page} label={`Page ${p.page}`} />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[12.5px]">p {p.page}</span>
                      {p.checked ? (
                        <span className="inline-flex items-center gap-1 text-[12px] text-verdigris-ink">
                          <Icon name="check" size={13} /> Checked
                        </span>
                      ) : p.needsVision ? (
                        <span className="rounded-full border border-dashed border-copper px-2 py-0.5 text-[11.5px] text-copper-ink">No text</span>
                      ) : (
                        <span
                          className={clsx(
                            'rounded-full border px-2 py-0.5 text-[11.5px]',
                            p.confidence === 'high' && 'border-verdigris text-verdigris-ink',
                            p.confidence === 'medium' && 'border-rule text-ink-2',
                            p.confidence === 'low' && 'border-dashed border-copper text-copper-ink',
                          )}
                        >
                          {LEVEL[p.confidence]}
                        </span>
                      )}
                      {p.textUnreadable && !p.checked && (
                        <span className="rounded-full border border-dashed border-copper px-2 py-0.5 text-[11.5px] text-copper-ink">Text unreadable</span>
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
                        <button onClick={() => commit(confirmRange(f.pages, p.page, p.page))} className="btn btn-secondary h-8 px-3 text-[12.5px]">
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
        </Tile>
      </div>

      {fixing !== null && (
        <FixSheet
          pages={f.pages}
          start={fixing}
          modules={mods.map((m) => ({ code: m.code ?? '', name: m.name, topics: m.topics ?? [] }))}
          subjectCode={subject?.code ?? ''}
          onClose={() => setFixing(null)}
          onApply={(from, to, fix) => {
            commit(applyFix(f.pages, from, to, fix));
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
                className="h-10 w-20 rounded-field border border-rule bg-sunk px-3 font-mono text-[14px] outline-none focus:border-verdigris"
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
                className="h-10 w-20 rounded-field border border-rule bg-sunk px-3 font-mono text-[14px] outline-none focus:border-verdigris"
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
                  mod === m.code ? 'border-verdigris bg-paper text-ink' : 'border-rule text-ink-2 hoverable:border-ink-3',
                )}
              >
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
                className="hit inline-flex h-9 items-center rounded-full border border-rule px-3.5 text-[13px] hoverable:border-verdigris"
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

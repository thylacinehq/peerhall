import { useRef, useState } from 'react';
import clsx from 'clsx';
import { REAL } from '../../data/mode';
import { useApp } from '../../data/store';
import type { Circle } from '../../data/seed-notes';
import { Icon } from '../../ui/Icon';
import { CIRCLES, circleName, inFiles, radioKey, scopeCount, useScopeCounts, useSearchState } from './state';

// The real build searches the pages of shared files and of files on this device. Messages and notices are not indexed
// there, so its copy does not promise them.
const WHAT: Record<Circle, string> = REAL
  ? {
      class: 'Files your class shared, and files on this device.',
      college: 'Adds files shared with your whole college.',
      ktu: 'Adds files other colleges chose to share.',
    }
  : {
      class: 'Files, answers and messages from S5 CSE B and its teachers.',
      college: 'Adds the rest of Periyar College: notices and old series papers.',
      ktu: 'Adds what other colleges chose to share: notes, papers, answers.',
    };

/**
 * Laptop sidebar for search: the one place scope is chosen (the in-page row hides at this width), and the recent
 * searches, each one forgettable, because hostel laptops are shared.
 */
export function SearchSidebar() {
  const { q, circle, set } = useSearchState();
  const counts = useScopeCounts();
  const recent = useApp((s) => s.recent);
  const forget = useApp((s) => s.forgetRecent);
  const [forgotten, setForgotten] = useState(false);
  const opts = useRef<(HTMLButtonElement | null)[]>([]);
  const at = Math.max(0, CIRCLES.indexOf(circle));
  const pick = (c: Circle) => set({ in: c });

  return (
    <aside className="flex h-full w-[272px] shrink-0 flex-col border-r border-rule bg-sunk">
      <header className="border-b border-rule px-4 pb-3 pt-4">
        <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.01em]">Search</h2>
        <p className="mt-0.5 text-[12px] text-ink-3">{REAL ? 'Every page of every file shared with you' : 'Every page, past question and answer'}</p>
      </header>
      <div className="flex-1 overflow-y-auto px-4 pb-6 pt-4">
        <p id="scope-h" className="label-caps text-ink-3">Where to look</p>
        <div role="radiogroup" aria-labelledby="scope-h" className="mt-2 space-y-1.5">
          {CIRCLES.map((c, i) => {
            const on = c === circle;
            return (
              <button
                key={c}
                ref={(el) => (opts.current[i] = el)}
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                onClick={() => pick(c)}
                onKeyDown={(e) => {
                  const n = radioKey(e.key, at, CIRCLES.length);
                  if (n === undefined) return;
                  e.preventDefault();
                  pick(CIRCLES[n]);
                  opts.current[n]?.focus();
                }}
                className={clsx(
                  'press press-wide relative flex min-h-[56px] w-full items-start gap-3 overflow-hidden rounded-[14px] border px-3 py-2.5 text-left',
                  on ? 'border-ink-2 bg-paper' : 'border-transparent hoverable:bg-[var(--fill)]',
                )}
              >
                {on && <span aria-hidden="true" className="anim-fade absolute inset-y-2 left-0 w-[3px] rounded-full bg-ink" />}
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold">{circleName(c)}</span>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-2">{WHAT[c]}</span>
                </span>
                <span key={counts ? counts.matches[c] : 'none'} className="anim-fade shrink-0 pt-0.5 text-right font-mono text-[12px] tabular-nums text-ink-2">
                  {counts && q.trim() ? (
                    <>
                      <span className="block">{scopeCount(counts.matches[c])}</span>
                      {inFiles(counts.files[c]) && <span className="block text-ink-3">{inFiles(counts.files[c])}</span>}
                    </>
                  ) : (
                    '–'
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-6 flex items-baseline justify-between gap-2">
          <h3 className="label-caps text-ink-3">Recent</h3>
          {recent.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                forget();
                setForgotten(true);
                window.setTimeout(() => setForgotten(false), 1500);
              }}
              className="hit text-[12.5px] text-ink-2 hoverable:text-ink hoverable:underline"
            >
              Forget all
            </button>
          ) : forgotten ? (
            <span role="status" className="anim-fade text-[12.5px] text-ink-2">Forgotten</span>
          ) : null}
        </div>
        {recent.length ? (
          <ul className="mt-1.5">
            {recent.map((r) => (
              <li key={r} className="group flex items-center rounded-[12px] hoverable:bg-paper">
                <button type="button" onClick={() => set({ q: r, kind: null, exact: null })} className="press flex min-h-10 min-w-0 flex-1 items-center gap-2.5 px-2 text-left text-[13.5px]">
                  <Icon name="search" size={14} className="shrink-0 text-ink-3" />
                  <span className="truncate">{r}</span>
                </button>
                <button
                  type="button"
                  onClick={() => forget(r)}
                  aria-label={`Forget "${r}"`}
                  className="hit grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 hoverable:text-ink [@media(pointer:fine)]:opacity-0 [@media(pointer:fine)]:focus-visible:opacity-100 [@media(pointer:fine)]:group-hover:opacity-100"
                >
                  <Icon name="close" size={13} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1.5 text-[12.5px] text-ink-3">Searches you run show up here. Only on this device.</p>
        )}

        <p className="mt-6 text-[12px] leading-snug text-ink-3">
          {REAL ? 'Messages and notices are not searched yet.' : 'Private groups and direct messages never show up in search.'} Press <kbd className="rounded border border-rule px-1 font-mono text-[12px]">/</kbd> anywhere to search.
        </p>
      </div>
    </aside>
  );
}

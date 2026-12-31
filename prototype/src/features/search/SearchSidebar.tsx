import { useRef, useState } from 'react';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';
import { useApp } from '../../data/store';
import type { Circle } from '../../data/seed-notes';
import { Icon } from '../../ui/Icon';
import { CIRCLES, circleName, countOnly, inFiles, radioKey, scopeCount, useScopeCounts, useSearchState } from './state';
import '../../ui/frame.css';
import './search.css';

// The real build searches the pages of shared files and of files on this device. Messages and notices are not indexed
// there, so its copy does not promise them.
const WHAT: Record<Circle, string> = REAL
  ? {
      class: 'Files your class shared, and files on this device',
      college: 'Your class, and files shared with your whole college',
      ktu: 'Your class, your college, and files other colleges chose to share',
    }
  : {
      class: 'S5 CSE B and its teachers',
      college: 'Your class, college notices and old series papers',
      ktu: 'Your class, your college and what others shared',
    };

/** What a circle is, beside its name, until there is a count to show. */
const who = (c: Circle) =>
  c === 'ktu' ? 'every college' : REAL ? (c === 'class' ? realClass.label : realClass.college) : c === 'class' ? 'S5 CSE B' : 'Periyar';

/**
 * Laptop sidebar for search: where it is looking now, the one place that is changed (the in-page row hides at this
 * width), and the recent searches, each one forgettable, because hostel laptops are shared.
 */
export function SearchSidebar() {
  const { q, circle, set } = useSearchState();
  const published = useScopeCounts();
  const counts = q.trim() ? published : null;
  const recent = useApp((s) => s.recent);
  const forget = useApp((s) => s.forgetRecent);
  const [forgotten, setForgotten] = useState(false);
  const opts = useRef<(HTMLButtonElement | null)[]>([]);
  const at = Math.max(0, CIRCLES.indexOf(circle));
  const pick = (c: Circle) => set({ in: c });
  const name = circleName(circle);
  const files = counts && inFiles(counts.files[circle]);

  return (
    <aside aria-label="Where to search" className="home-side">
      <div>
        <div className="now-card">
          <p className="flex justify-between gap-3 text-[13px] font-semibold">
            <span>Searching in</span>
            {counts && <span className="tabular-nums">{scopeCount(counts.matches[circle])}</span>}
          </p>
          <p className="search-where" data-long={name.length > 14 || undefined}>{name}</p>
          <p className="text-[14.5px] leading-snug">{files ? `${WHAT[circle]}, ${files}` : WHAT[circle]}</p>
        </div>
      </div>

      <div className="home-side-card">
        <p className="mb-1 flex justify-between gap-3 text-[13px] text-ink-2">
          <span id="scope-h">Where to look</span>
          {counts && <span aria-hidden="true">{REAL ? 'Pages' : 'Matches'}</span>}
        </p>
        <div role="radiogroup" aria-labelledby="scope-h">
          {CIRCLES.map((c, i) => (
            <button
              key={c}
              ref={(el) => (opts.current[i] = el)}
              type="button"
              role="radio"
              aria-checked={c === circle}
              tabIndex={c === circle ? 0 : -1}
              onClick={() => pick(c)}
              onKeyDown={(e) => {
                const n = radioKey(e.key, at, CIRCLES.length);
                if (n === undefined) return;
                e.preventDefault();
                pick(CIRCLES[n]);
                opts.current[n]?.focus();
              }}
              className="press press-wide search-row"
            >
              <span className="min-w-0 truncate">{circleName(c)}</span>
              {counts ? (
                <span className="shrink-0 text-[13px] font-normal tabular-nums text-ink-2">
                  <span aria-hidden="true">{countOnly(counts.matches[c])}</span>
                  <span className="sr-only">{scopeCount(counts.matches[c])}</span>
                </span>
              ) : (
                <span className="min-w-0 truncate text-[13px] font-normal text-ink-2">{who(c)}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      <section aria-labelledby="recent-h" className="home-side-card home-side-ask">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="recent-h" className="text-[18px] font-bold leading-tight tracking-[-0.01em]">Recent</h2>
          {recent.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                forget();
                setForgotten(true);
                window.setTimeout(() => setForgotten(false), 1500);
              }}
              className="hit text-[13px] text-ink-2 hoverable:text-ink"
            >
              Forget all
            </button>
          ) : forgotten ? (
            <span role="status" className="anim-fade text-[13px] text-ink-2">Forgotten</span>
          ) : null}
        </div>
        {recent.length ? (
          <ul className="mt-2">
            {recent.map((r) => (
              <li key={r} className="group flex items-center">
                <button type="button" onClick={() => set({ q: r, kind: null, exact: null })} className="press search-row min-w-0 flex-1">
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
          <p className="mt-2 text-[13px] text-ink-2">Searches you run show up here. Only on this device.</p>
        )}
      </section>
    </aside>
  );
}

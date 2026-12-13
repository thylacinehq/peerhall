import { Fragment } from 'react';
import { Link } from 'react-router';

/** Where you are in the tree: PCE / S5 CSE B / DAA / M3. Every page below Today shows it. */
export function Crumbs({ items }: { items: { label: string; to?: string; title?: string }[] }) {
  return (
    <nav aria-label="You are here" className="flex min-w-0 flex-wrap items-center gap-x-1.5 font-mono text-[12px] text-ink-3">
      {items.map((it, i) => (
        <Fragment key={i}>
          {i > 0 && <span aria-hidden="true">/</span>}
          {it.to ? (
            <Link to={it.to} title={it.title} className="hoverable:text-verdigris-ink hoverable:underline">
              {it.label}
            </Link>
          ) : (
            <span title={it.title} className="text-ink-2" aria-current="page">
              {it.label}
            </span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}

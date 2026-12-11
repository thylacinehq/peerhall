import type { ReactNode } from 'react';
import clsx from 'clsx';
import type { Query } from '../data/api/hooks';
import { explain } from '../data/api/errors';

/**
 * What a screen shows while an async read is out: real progress in the same cell bar the PDF reader
 * uses, and a plain error with a way to try again. Demo reads are settled and never get here.
 */
export function LoadingBar({ done, total, label, what }: { done: number; total: number; label: string; what: string }) {
  const CELLS = 16;
  // Before the first report there is no fraction; the next cell pulses so the bar still moves.
  const filled = total > 0 ? Math.round((done / total) * CELLS) : 0;
  return (
    <div className="anim-appear flex flex-col items-center gap-2.5 px-4 py-10" role="status" aria-live="polite">
      <span className="flex h-2 w-48 gap-[2px]" aria-hidden="true">
        {Array.from({ length: CELLS }, (_, i) => (
          <span key={i} className={clsx('h-full flex-1 rounded-[1px] transition-colors duration-200', i < filled ? 'bg-verdigris' : i === filled ? 'anim-cell-wait bg-verdigris' : 'bg-rule')} />
        ))}
      </span>
      <span className="text-[13px] text-ink-2">
        {label || what}
        {total > 0 && <span className="ml-1.5 font-mono text-[12px] text-ink-3">{done} of {total}</span>}
      </span>
    </div>
  );
}

export function ErrorBox({ what, error, retry }: { what: string; error: Error; retry: () => void }) {
  const signedOut = error.name === 'NotSignedIn' || error.name === 'NoClass';
  return (
    <div className="anim-appear mx-auto flex max-w-[24rem] flex-col items-center gap-2 px-4 py-10 text-center" role="alert">
      <p className="text-[14px] font-semibold text-ink">{what} did not load</p>
      <p className="text-[13px] text-ink-2">{signedOut ? error.message : `${explain(error)} Nothing you saved is lost.`}</p>
      <button onClick={retry} className="btn btn-secondary mt-1">
        Try again
      </button>
    </div>
  );
}

/** Renders `children(data)` once the query is ready. `what` names the thing being read ("The timetable"). */
export function QueryView<T>({ q, what, loading, children }: { q: Query<T>; what: string; loading?: string; children: (data: T) => ReactNode }) {
  if (q.status === 'loading') return <LoadingBar done={q.done} total={q.total} label={q.label} what={loading ?? `Opening ${what.toLowerCase()}`} />;
  if (q.status === 'error') return <ErrorBox what={what} error={q.error} retry={q.retry} />;
  return <>{children(q.data)}</>;
}

import type { ReactNode } from 'react';
import type { Query } from '../data/api/hooks';
import { explain } from '../data/api/errors';
import { StateView } from './StateView';

/**
 * What a screen shows while an async read is out: real progress when the read reports counts, a
 * delayed skeleton when it does not, and a plain error (or offline notice) with a way to try again.
 * Demo reads are settled and never get here.
 */
export function LoadingBar({ done, total, label, what }: { done: number; total: number; label: string; what: string }) {
  return <StateView kind="progress" done={done} total={total} label={label || what} />;
}

const NETWORK = /could not reach the server|failed to fetch|networkerror|load failed/i;

export function ErrorBox({ what, error, retry }: { what: string; error: Error; retry: () => void }) {
  const signedOut = error.name === 'NotSignedIn' || error.name === 'NoClass';
  const msg = explain(error);
  if (signedOut) return <StateView kind="not-allowed" why={error.name === 'NoClass' ? 'not-member' : 'expired'} body={error.message} />;
  if (NETWORK.test(msg)) return <StateView kind="offline" title={`${what} did not load`} body="Could not reach the server. Nothing you saved is lost." onRetry={retry} />;
  return <StateView kind="error" title={`${what} did not load`} body={`${msg} Nothing you saved is lost.`} onRetry={retry} />;
}

/** Renders `children(data)` once the query is ready. `what` names the thing being read ("The timetable"). */
export function QueryView<T>({ q, what, loading, children }: { q: Query<T>; what: string; loading?: string; children: (data: T) => ReactNode }) {
  if (q.status === 'loading') {
    const label = q.label || loading || `Opening ${what.toLowerCase()}`;
    return q.total > 0 ? <StateView kind="progress" done={q.done} total={q.total} label={label} /> : <StateView kind="loading" variant="page" label={label} />;
  }
  if (q.status === 'error') return <ErrorBox what={what} error={q.error} retry={q.retry} />;
  return <>{children(q.data)}</>;
}

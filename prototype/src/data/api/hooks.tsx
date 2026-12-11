import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { explain } from './errors';
import { api } from './index';
import type { Report, Settled, Topic } from './types';

export type Query<T> =
  | { status: 'loading'; done: number; total: number; label: string }
  | { status: 'ready'; data: T }
  | { status: 'error'; error: Error; retry: () => void };

const isSettled = <T,>(p: Promise<T>): p is Settled<T> => 'value' in p;

const NONE = Symbol('none');

/**
 * Runs an async read and tracks it. A demo read is already settled, so it is returned from the same
 * render with no loading frame and no stale frame when `deps` change. `topics` re-run the read when
 * local data changes (a block added). `deps` must list everything `load` closes over.
 */
export function useQuery<T>(load: (report: Report) => Promise<T>, deps: unknown[], topics: Topic[] = []): Query<T> {
  const loadRef = useRef(load);
  loadRef.current = load;
  const [attempt, setAttempt] = useState(0);
  const [bump, setBump] = useState(0);
  const [state, setState] = useState<Query<T>>({ status: 'loading', done: 0, total: 0, label: '' });

  const topicKey = topics.join();
  useEffect(() => {
    const offs = topics.map((t) => api.subscribe(t, () => setBump((n) => n + 1)));
    return () => offs.forEach((off) => off());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicKey]);

  // Demo: read synchronously. Supabase is never asked here; that would be a second network read.
  const peeked = useMemo<T | typeof NONE>(() => {
    if (api.backend !== 'demo') return NONE;
    const p = loadRef.current(() => {});
    return isSettled(p) ? p.value : NONE;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, bump]);

  useEffect(() => {
    if (peeked !== NONE) return;
    let live = true;
    setState((s) => (s.status === 'ready' ? s : { status: 'loading', done: 0, total: 0, label: '' }));
    loadRef.current((done, total, label) => {
      if (live) setState((s) => (s.status === 'loading' ? { status: 'loading', done, total, label } : s));
    }).then(
      (data) => live && setState({ status: 'ready', data }),
      (error: Error) => live && setState({ status: 'error', error, retry: () => setAttempt((n) => n + 1) }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, bump, attempt, peeked === NONE]);

  return peeked !== NONE ? { status: 'ready', data: peeked as T } : state;
}

/** The write side: runs an action and lets the caller see it fail instead of swallowing the error. */
export function useAction() {
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(explain(e));
    }
  }, []);
  return { run, error, clear: () => setError(null) };
}

/** The student's study sessions, re-read when one is recorded. */
export const useSessions = () => useQuery(() => api.sessions.list(), [], ['sessions']);

import { useEffect, useState } from 'react';
import { api, supabaseClient } from '../../data/api';
import { READ_STALL_MS } from '../../data/api/hooks';
import type { ServerHit } from '../../data/api/types';
import { SUBJECTS } from '../../data/seed-student';
import { subjectOf } from '../../data/store';
import type { ID } from '../../data/types';
import { SERVER_LIMIT } from './state';

/**
 * The server's page search (search_all), for the files classmates and other colleges shared. This device's own index
 * only holds the files added here, so without this a word plainly in a classmate's PDF finds nothing.
 * The demo has no server: `pages` answers null and the state stays 'off'.
 */

export type ServerSearch =
  | { status: 'off' }
  | { status: 'loading'; q: string }
  | { status: 'ready'; q: string; hits: ServerHit[] }
  | { status: 'error'; q: string; retry: () => void };

/** Wait this long after the last keystroke before asking the server. */
export const SERVER_DEBOUNCE_MS = 300;

/** Answers kept for this page load, so widening the circle or going back does not ask again. */
const answers = new Map<string, ServerHit[]>();
const CACHE_MAX = 40;
// Keyed by the class's subjects as well as the words, and dropped when someone signs in or out, so the next person on
// a shared tab (or the same person after changing class) never sees the last one's results.
const keyOf = (query: string) => `${currentSubjects().join(',')}|${query}`;
supabaseClient?.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') answers.clear();
});

/**
 * Asks the server for `q` after the debounce, reporting each state. Returns a cancel for when the query changes.
 * Kept out of the hook so it can be tested without a renderer.
 */
export function runServerSearch(
  q: string,
  fetch: (q: string) => Promise<ServerHit[] | null>,
  report: (s: ServerSearch) => void,
  retry: () => void,
  delay = SERVER_DEBOUNCE_MS,
): () => void {
  const query = q.trim();
  if (!query) {
    report({ status: 'off' });
    return () => {};
  }
  const key = keyOf(query);
  const known = answers.get(key);
  if (known) {
    report({ status: 'ready', q: query, hits: known });
    return () => {};
  }
  let live = true;
  let stall: ReturnType<typeof setTimeout> | undefined;
  report({ status: 'loading', q: query });
  const timer = setTimeout(() => {
    // An answer that never comes is a failure the student can retry, not a line that says "searching" for ever.
    stall = setTimeout(() => {
      if (live) report({ status: 'error', q: query, retry });
      live = false;
    }, READ_STALL_MS);
    fetch(query).then(
      (hits) => {
        if (!live) return;
        clearTimeout(stall);
        if (hits === null) return report({ status: 'off' });
        if (answers.size >= CACHE_MAX) answers.delete(answers.keys().next().value as string);
        answers.set(key, hits);
        report({ status: 'ready', q: query, hits });
      },
      () => {
        if (!live) return;
        clearTimeout(stall);
        report({ status: 'error', q: query, retry });
      },
    );
  }, delay);
  return () => {
    live = false;
    clearTimeout(timer);
    clearTimeout(stall);
  };
}

/** Forgets the kept answers (tests, and after this person shares a new file). */
export const forgetServerAnswers = () => answers.clear();

/** The subjects of the class's current stage, as the server knows them. */
export const currentSubjects = (): ID[] => [...SUBJECTS];

/** True for a node (a subject or one of its modules) in the class's current stage. */
export function inCurrentStage(nodeId?: ID): boolean {
  if (!nodeId) return false;
  const id = subjectOf(nodeId)?.id ?? nodeId;
  return SUBJECTS.includes(id);
}

const ask = (q: string) => api.search.pages(q, SERVER_LIMIT, { subjects: currentSubjects(), kinds: ['page'] });

export function useServerSearch(q: string): ServerSearch {
  const on = api.backend === 'supabase';
  const [state, setState] = useState<ServerSearch>({ status: 'off' });
  const [attempt, setAttempt] = useState(0);
  // A file shared or removed changes what the server would answer.
  useEffect(() => (on ? api.subscribe('files', () => (forgetServerAnswers(), setAttempt((n) => n + 1))) : undefined), [on]);
  useEffect(() => (on ? runServerSearch(q, ask, setState, () => setAttempt((n) => n + 1)) : undefined), [on, q, attempt]);
  return on ? state : OFF;
}

const OFF: ServerSearch = { status: 'off' };

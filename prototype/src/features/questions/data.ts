import { useCallback, useRef, useState } from 'react';
import { api } from '../../data/api';
import { explain } from '../../data/api/errors';
import { useQuery } from '../../data/api/hooks';
import type { ClassQuestion, QuestionsApi } from '../../data/api/questions-types';
import { settled } from '../../data/api/types';
import { nodesById } from '../../data/store';
import type { ID } from '../../data/types';
import { boardShort } from '../notes/library-text';

/** The questions backend, or undefined where there is none: every part that needs it is then left out. */
export const questionsApi = (): QuestionsApi | undefined => api.questions;

/** The syllabus's own short name: from the tree, else what the server calls it. Null while unknown. */
export function useBoard(): string | null {
  const own = boardShort([...nodesById.values()]);
  const q = useQuery(() => (own ? settled('') : api.files.reach().then((r) => r.label, () => '')), [own]);
  return own ?? ((q.status === 'ready' && q.data) || null);
}

/**
 * Whether this person may mark an answer as checked. The adapter says so with `canCheck`; without it nobody is offered
 * the button. The server decides again either way.
 */
export function useCanCheck(): boolean {
  const q = useQuery(() => (questionsApi() as { canCheck?: () => Promise<boolean> } | undefined)?.canCheck?.().catch(() => false) ?? settled(false), []);
  return q.status === 'ready' && q.data;
}

/** A read this screen can change ahead of the server. A new read replaces the changes. */
export function useEditable<T>(data: T | undefined): [T | undefined, (fn: (t: T) => T) => void] {
  const [local, setLocal] = useState<{ base: T; value: T } | null>(null);
  const base = useRef(data);
  base.current = data;
  const edit = useCallback((fn: (t: T) => T) => {
    setLocal((was) => {
      const b = base.current;
      if (b === undefined) return was;
      return { base: b, value: fn(was && was.base === b ? was.value : b) };
    });
  }, []);
  return [local && local.base === data ? local.value : data, edit];
}

/** Shows a change, sends it, and takes it back when the server refuses. The reason, null when it went through, or
 *  undefined when the same change is still on its way and nothing was done. */
export async function attempt(busy: Set<string>, key: string, apply: () => void, undo: () => void, send: () => Promise<unknown>): Promise<string | null | undefined> {
  if (busy.has(key)) return undefined;
  busy.add(key);
  apply();
  try {
    await send();
    return null;
  } catch (e) {
    undo();
    return explain(e);
  } finally {
    busy.delete(key);
  }
}

/**
 * A change shown at once and taken back, with the reason, when the server refuses. One at a time per key, so a double
 * tap cannot send "on" and "off" together. The message stays beside the thing it is about (`key`).
 */
export function useOptimistic() {
  const busy = useRef(new Set<string>());
  const [problem, setProblem] = useState<{ key: string; text: string } | null>(null);
  const run = useCallback(async (key: string, apply: () => void, undo: () => void, send: () => Promise<unknown>): Promise<boolean> => {
    if (!busy.current.has(key)) setProblem(null);
    const why = await attempt(busy.current, key, apply, undo, send);
    if (why) setProblem({ key, text: why });
    return why === null;
  }, []);
  return { run, problem, clear: useCallback(() => setProblem(null), []) };
}

const PAGE = 100;
/** The first `want` questions, however many pages of the server's that takes. "Helped most" is one page there. */
export async function readQuestions(a: QuestionsApi, o: { reach?: ClassQuestion['reach']; subjectId?: ID; needs?: boolean; sort?: 'new' | 'helped' }, want: number): Promise<ClassQuestion[]> {
  const rows: ClassQuestion[] = [];
  while (rows.length < want) {
    const limit = Math.min(PAGE, want - rows.length);
    const next = await a.list({ ...o, limit, before: rows.length ? rows[rows.length - 1].at : undefined });
    const have = new Set(rows.map((r) => r.id));
    rows.push(...next.filter((r) => !have.has(r.id)));
    if (next.length < limit || o.sort === 'helped') break;
  }
  return rows;
}

import { useSearchParams } from 'react-router';
import type { Circle } from './data';

export const CIRCLE_IDS: Circle[] = ['class', 'college', 'ktu'];

/** What the Notes list is narrowed to. It lives in the address, so a link or the back button brings it back. */
export function useNotesFilter() {
  const [params, setParams] = useSearchParams();
  const circle = (params.get('in') as Circle) || 'class';
  const node = params.get('node') ?? undefined;
  const topic = params.get('topic') ?? undefined;
  /** An earlier stage picked under "Earlier semesters". */
  const term = Number(params.get('term')) || undefined;
  const set = (next: { in?: Circle; node?: string | null; topic?: string | null; term?: string | null; v?: string | null }) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v === null || v === undefined) p.delete(k);
      else p.set(k, v);
    }
    setParams(p, { replace: true });
  };
  return { circle, node, topic, term, set };
}
export type SetFilter = ReturnType<typeof useNotesFilter>['set'];

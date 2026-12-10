import { useSearchParams } from 'react-router-dom';
import type { Circle } from '../../data/seed-notes';
import type { Kind } from '../../data/search';

/** Search state lives in the URL (q, in, kind), so back, refresh and shared links all work. */

export const CIRCLE_LABEL: Record<Circle, string> = { class: 'Your class', college: 'Your college', ktu: 'All KTU' };

export function useSearchState() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const circle = (params.get('in') as Circle) || 'class';
  const kind = (params.get('kind') as Kind | null) ?? undefined;
  const set = (next: { q?: string; in?: Circle; kind?: Kind | null }) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v === null || v === undefined || v === '') p.delete(k);
      else p.set(k, v);
    }
    setParams(p, { replace: true });
  };
  return { q, circle, kind, set };
}

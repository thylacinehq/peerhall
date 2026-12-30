import { useState, type ReactNode } from 'react';
import { plural } from '../../ui/plural';
import type { SyllabusIndex } from '../../data/api/syllabus';

/** The library's card grid: as many columns as fit, so a wider screen shows more files, not wider cards. */
export const CARD_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-4';

/** The folded row's words: "2 files from other terms". Neutral, because the scheme's own word for a term is not in the data here. */
export const otherTermsLabel = (n: number) => `${plural(n, 'file')} from other terms`;

/**
 * Files on a subject from another stage (an S5 file in an S6 class), folded into one row under the list. They are
 * not hidden or deleted: the row opens in place to list them, and search finds them as before.
 */
export function OtherTerms<T extends { f: { id: string; nodeId: string } }>({
  list,
  card,
  label = otherTermsLabel,
}: {
  list: T[];
  syl?: SyllabusIndex;
  card: (x: T, i: number) => ReactNode;
  /** The row's words. Files from another scheme (#12) use the same fold with their own words. */
  label?: (n: number) => string;
}) {
  const [open, setOpen] = useState(false);
  if (list.length === 0) return null;
  return (
    <div className="mt-3">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="hit min-h-9 text-left text-[13.5px] text-ink-2 hoverable:text-ink">
        {label(list.length)}. <b className="font-semibold text-ink">{open ? 'Hide' : 'Show'} {list.length === 1 ? 'it' : 'them'}</b>
      </button>
      {open && <ul className={`anim-appear mt-3 ${CARD_GRID}`}>{list.map((x, i) => card(x, i))}</ul>}
    </div>
  );
}

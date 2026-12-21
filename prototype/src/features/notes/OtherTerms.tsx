import { useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { Icon } from '../../ui/Icon';
import { plural } from '../../ui/plural';
import type { SyllabusIndex } from '../../data/api/syllabus';

/** The folded row's words: "2 files from other terms". Neutral, because the scheme's own word for a term is not in the data here. */
export const otherTermsLabel = (n: number) => `${plural(n, 'file')} from other terms`;

/**
 * Files on a subject from another stage (an S5 file in an S6 class), folded into one row under All files. They are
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
  label?: (n: number, open: boolean) => string;
}) {
  const [open, setOpen] = useState(false);
  if (list.length === 0) return null;
  return (
    <div className="mt-3 border-t border-rule pt-3">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="press flex min-h-11 w-full items-center gap-2 rounded-[12px] px-3 text-left text-[13.5px] text-ink-2 hoverable:bg-paper"
      >
        <Icon name="down" size={14} className={clsx('shrink-0 transition-transform duration-150', !open && '-rotate-90')} />
        <span className="min-w-0 flex-1 truncate">{label(list.length, open)}</span>
      </button>
      {open && (
        <ul className="anim-appear mt-2 grid grid-cols-1 items-start gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map((x, i) => card(x, i))}</ul>
      )}
    </div>
  );
}

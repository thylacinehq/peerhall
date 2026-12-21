/**
 * Search shows the student's own scheme by default (#12). Page hits from files written for another scheme are held
 * back behind one quiet "N from the <scheme> scheme: show" row; hits with no scheme are shown (unknown is not other).
 * Kept apart from SearchPage so the page itself changes in a few lines.
 */
import clsx from 'clsx';
import type { Group } from '../../data/search';
import type { LocalFile } from '../../data/local-db';
import type { Resource } from '../../data/types';
import { otherSchemesLabel } from '../../data/scheme';
import { Icon } from '../../ui/Icon';

/** The scheme of a group's file, resolved the way the result card resolves the file. Undefined for every other kind. */
export function groupScheme(g: Group, locals: LocalFile[], demoFiles: Resource[]): string | undefined {
  if (g.kind !== 'page') return undefined;
  const d = g.hits[0]?.doc;
  if (!d) return undefined;
  const local = locals.find((x) => x.id === d.ref);
  if (local && !local.serverId) return local.tags?.scheme?.value ?? undefined;
  const id = local?.serverId ?? d.ref;
  return d.file?.scheme ?? demoFiles.find((x) => x.id === id)?.scheme ?? local?.tags?.scheme?.value ?? undefined;
}

/** The quiet row under the results: how many hits were held back, and one tap to show them. */
export function SchemeToggle({ n, schemes, open, onToggle }: { n: number; schemes: string[]; open: boolean; onToggle: () => void }) {
  if (n === 0) return null;
  return (
    <div className="mt-3 border-t border-rule pt-3">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="press flex min-h-11 w-full items-center gap-2 rounded-[12px] px-3 text-left text-[13.5px] text-ink-2 hoverable:bg-paper"
      >
        <Icon name="down" size={14} className={clsx('shrink-0 transition-transform duration-150', !open && '-rotate-90')} />
        <span className="min-w-0 flex-1 truncate">
          {otherSchemesLabel(n, schemes)}: {open ? 'hide' : 'show'}
        </span>
      </button>
    </div>
  );
}

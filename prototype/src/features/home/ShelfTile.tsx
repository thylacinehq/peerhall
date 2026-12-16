import { Link } from 'react-router';
import { nextPortion } from '../../data/store';
import { Icon } from '../../ui/Icon';
import { api } from '../../data/api';
import { useLegal } from '../../data/legal';
import { pagesPhrase } from '../../data/shelf';
import { ROLE_LABEL } from '../../data/tags';
import { useShelfStore } from '../reveal/useShelf';
import { Tile } from '../../ui/Tile';

/**
 * "Read next": up to three page ranges for this student, each with the reason it is there. The picks come
 * from data/shelf.ts, scored on this device. Without the `personalise` consent only the class's exam date
 * and portion are used; the line at the bottom says so and offers the switch.
 */
export default function ShelfTile({ className, portionOnly }: { className?: string; portionOnly?: boolean }) {
  const all = useShelfStore((s) => s.picks);
  // Exam eve: only pages in the next exam's portion, the same list the reveal and Home read. Nothing else is worth
  // reading tonight. An exam whose portion is not known yet filters nothing.
  const portion = portionOnly ? nextPortion() : [];
  const picks = portion.length && all ? all.filter((p) => portion.includes(p.candidate.moduleId)) : all;
  const personalise = useLegal((s) => s.optional.personalise);
  if (!picks || picks.length === 0) return null;
  return (
    <Tile className={className} reveal="tile:shelf" title="Read next" action={<Link to="/notes" className="hit text-[13px] font-semibold text-ink-2 hoverable:text-ink">All notes</Link>}>
      <ol className="mt-3 divide-y divide-rule">
        {picks.map((p, i) => {
          const c = p.candidate;
          return (
            <li key={`${c.fileId}-${c.from}`}>
              <Link to={`/notes/${c.fileId}?page=${c.from}`} className="press press-wide group -mx-2 flex min-w-0 gap-3 rounded-[14px] px-2 py-3 hoverable:bg-ink/[0.04]">
                <span aria-hidden="true" className="mt-0.5 w-5 shrink-0 font-mono text-[13px] font-semibold text-ink-3">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-[15px] font-semibold leading-snug">{c.moduleLabel}</span>
                    <span className="font-mono text-[12.5px] text-ink-2">{pagesPhrase(c)}</span>
                    <span className="rounded-full border border-rule px-2 text-[11.5px] leading-5 text-ink-2">{c.role === 'notes' && c.form === 'slides' ? 'Slides' : ROLE_LABEL[c.role].replace(/^./, (x) => x.toUpperCase())}</span>
                    {p.slot === 'explore' && <span className="rounded-full border border-rule px-2 text-[12px] leading-5 text-ink-2 underline decoration-dotted underline-offset-2">Try something new</span>}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-ink-3 group-hover:text-ink-2">{c.title.replace(/\.pdf$/i, '')}</span>
                  <span className="mt-1 block text-[13.5px] leading-snug text-ink-2">{p.reasons.join(' ')}</span>
                </span>
                <Icon name="chevron" size={15} className="mt-1 shrink-0 self-center text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 max-lg:hidden" />
              </Link>
            </li>
          );
        })}
      </ol>
      {!personalise && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-rule pt-3">
          <p className="max-w-read text-[12.5px] leading-snug text-ink-2">Picked from your class's exam date. Peerhall can also use what you open and practise to choose. Only you see it.</p>
          <button
            onClick={() => {
              useLegal.getState().setOptional('personalise', true);
              void api.consent.setOptional('personalise', true).catch(() => {});
            }}
            className="btn btn-secondary px-3 text-[12.5px]"
          >
            Use my practice too
          </button>
        </div>
      )}
    </Tile>
  );
}

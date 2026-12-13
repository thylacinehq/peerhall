import clsx from 'clsx';
import type { ReactNode } from 'react';
import type { ItemId } from '../data/reveal';
import { NewNote } from '../features/reveal/Reveal';

/** Every bento tile. Title is sentence case, 17px semibold. Lives here so Home can load as its own chunk. */
export function Tile({ id, title, action, className, reveal, children }: { id?: string; title: ReactNode; action?: ReactNode; className?: string; reveal?: ItemId; children: ReactNode }) {
  return (
    <section id={id} className={clsx('flex min-w-0 scroll-mt-5 flex-col rounded-tile border border-rule bg-sheet p-5 lg:p-6', className)}>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="flex items-center gap-2 whitespace-nowrap text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
        {action}
      </div>
      {reveal && <NewNote id={reveal} />}
      {children}
    </section>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex self-start rounded-full border border-rule bg-paper p-1">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={clsx(
            'hit h-7 whitespace-nowrap rounded-full px-3 text-[12.5px] font-semibold transition-colors',
            value === o.id ? 'bg-ink text-paper' : 'text-ink-3 hoverable:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Presence dot. Never colour alone: the row beside it says the word. Studying is solid ink with the one ambient
 * halo on the page; away is a hollow ring (copper means "not sure", nothing else).
 */
export function Dot({ state }: { state: 'studying' | 'online' | 'away' | 'offline' }) {
  return (
    <span
      aria-hidden="true"
      className={clsx(
        'absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--sheet)]',
        state === 'studying' ? 'anim-halo bg-ink' : state === 'online' ? 'bg-c-3' : state === 'away' ? 'bg-sheet shadow-[inset_0_0_0_1.5px_var(--ink-3)]' : 'bg-rule',
      )}
    />
  );
}

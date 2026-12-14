import { NEW_NOTE, unseen, type ItemId } from '../../data/reveal';
import { useReveal, useRevealBoot } from './useReveal';
import { useShelfSync } from './useShelf';

/** The one-time note beside something that has just appeared. Gone for good once dismissed. */
export function NewNote({ id, className = '' }: { id: ItemId; className?: string }) {
  const rec = useReveal((s) => s.rec);
  const seen = useReveal((s) => s.seen);
  if (!rec || unseen(rec, [id]).length === 0) return null;
  return (
    <p className={`anim-appear mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink ${className}`}>
      <span>{NEW_NOTE[id]}</span>
      <button onClick={() => seen(id)} className="hit font-semibold text-ink-2 hoverable:text-ink">
        Got it
      </button>
    </p>
  );
}

/** A small "New" mark for a tab or tile heading. */
export function NewChip({ id }: { id: ItemId }) {
  const rec = useReveal((s) => s.rec);
  if (!rec || unseen(rec, [id]).length === 0) return null;
  return <span className="anim-appear rounded-full bg-sunk px-1.5 font-mono text-[10px] font-semibold uppercase leading-[16px] text-ink">New</span>;
}

/** Loads this account's calm-start record. Renders nothing. */
export function RevealBoot() {
  useRevealBoot();
  useShelfSync();
  return null;
}


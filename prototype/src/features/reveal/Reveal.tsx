import { useNavigate } from 'react-router';
import { NEW_NOTE, unseen, type ItemId } from '../../data/reveal';
import { useApp } from '../../data/store';
import { Icon } from '../../ui/Icon';
import { useDaily, useReveal, useRevealBoot } from './useReveal';
import { useShelfSync } from './useShelf';

/** The one-time note beside something that has just appeared. Gone for good once dismissed. */
export function NewNote({ id, className = '' }: { id: ItemId; className?: string }) {
  const rec = useReveal((s) => s.rec);
  const seen = useReveal((s) => s.seen);
  if (!rec || unseen(rec, [id]).length === 0) return null;
  return (
    <p className={`anim-appear mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-verdigris-ink ${className}`}>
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
  return <span className="anim-appear rounded-full bg-verdigris-soft px-1.5 font-mono text-[10px] font-semibold uppercase leading-[16px] text-verdigris-ink">New</span>;
}

/** The first week's one suggestion for today. Replaces the generic guide until the guide has something to say. */
export function DailyCard({ className = '' }: { className?: string }) {
  const { suggestion, done } = useDaily();
  const did = useReveal((s) => s.did);
  const openSheet = useApp((s) => s.openSheet);
  const navigate = useNavigate();
  if (!suggestion) return null;
  const go = () => {
    // Opening a place counts as doing it; practice and asking are noticed by the app itself.
    if (suggestion.id === 'openNotes') did('openedNotes');
    if (suggestion.id === 'exam') did('openedClassroom');
    if (suggestion.id === 'timetable') did('openedTimetable');
    if (suggestion.id === 'search') did('searched');
    if (suggestion.action === 'ask') openSheet({ kind: 'ask', nodeId: 'daa-m3' });
    else if (suggestion.to) navigate(suggestion.to);
  };
  return (
    <section aria-labelledby="daily-h" className={`anim-appear rounded-tile border border-rule bg-sheet p-5 lg:p-6 ${className}`}>
      <p className="label-caps text-ink-3">{done ? 'Done for today' : 'For today'}</p>
      <h2 id="daily-h" className="mt-1 text-[19px] font-semibold leading-snug tracking-[-0.01em]">
        {suggestion.title}
      </h2>
      {done ? (
        <p className="mt-1 flex items-center gap-2 text-[14px] text-ink-2">
          <Icon name="check" size={15} className="text-verdigris" /> Nice. There is a new one tomorrow.
        </p>
      ) : (
        <>
          <p className="mt-1 max-w-read text-[14px] text-ink-2">{suggestion.body}</p>
          <button onClick={go} className="btn btn-primary mt-4">
            {suggestion.cta}
          </button>
        </>
      )}
    </section>
  );
}


/** Loads this account's calm-start record. Renders nothing. */
export function RevealBoot() {
  useRevealBoot();
  useShelfSync();
  return null;
}

/** In Me: the switch for people who want every tab and tile from the start. */
export function ShowEverything() {
  const rec = useReveal((s) => s.rec);
  const showAll = useReveal((s) => s.showAll);
  const restart = useReveal((s) => s.restart);
  if (!rec) return null;
  const on = rec.showAll || rec.legacy;
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
      <div className="min-w-0 max-w-read">
        <p id="show-all-l" className="text-[14px] font-semibold">Show everything</p>
        <p className="text-[12.5px] text-ink-2">Every tab and tile, even the ones with nothing in them yet. Otherwise things appear as you use Peerhall.</p>
      </div>
      <div className="flex items-center gap-3">
        {rec.legacy && (
          <button onClick={restart} className="hit text-[13px] font-semibold text-ink-2 hoverable:text-ink">
            Start the calm first week
          </button>
        )}
        <button
          role="switch"
          aria-checked={on}
          aria-labelledby="show-all-l"
          disabled={rec.legacy}
          onClick={() => showAll(!rec.showAll)}
          className={`hit relative h-7 w-12 shrink-0 rounded-full border transition-colors ${on ? 'border-verdigris bg-verdigris' : 'border-rule bg-sunk'} disabled:opacity-60`}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-paper transition-all ${on ? 'left-[26px]' : 'left-0.5'}`} />
        </button>
      </div>
    </div>
  );
}

import { useReveal } from '../reveal/useReveal';
import { Switch } from '../../ui/Switch';

// Lives with Me (a lazy chunk), not in reveal/Reveal.tsx, so the switch never rides in the first load.
/** In Me: the switch for people who want every tab and tile from the start. */
export function ShowEverything() {
  const rec = useReveal((s) => s.rec);
  const showAll = useReveal((s) => s.showAll);
  const restart = useReveal((s) => s.restart);
  if (!rec) return null;
  const on = rec.showAll || rec.legacy;
  return (
    <div className="mt-5 flex items-start justify-between gap-4 border-t border-rule pt-4">
      <div className="min-w-0 max-w-read">
        <p id="show-all-l" className="text-[14px] font-semibold">Show everything</p>
        <p className="text-[12.5px] text-ink-2">Every tab and tile, even the ones with nothing in them yet. Otherwise things appear as you use Peerhall.</p>
        {rec.legacy && (
          <button onClick={restart} className="hit mt-1.5 text-[13px] font-semibold text-ink-2 hoverable:text-ink">
            Start the calm first week
          </button>
        )}
      </div>
      <Switch on={on} onChange={(next) => showAll(next)} labelledBy="show-all-l" disabled={rec.legacy} title={rec.legacy ? 'Your account started before the calm first week, so everything is already shown.' : undefined} />
    </div>
  );
}

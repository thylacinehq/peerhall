import { useReveal } from '../reveal/useReveal';
import { SwitchRow } from './MeParts';

// Lives with Me (a lazy chunk), not in reveal/Reveal.tsx, so the switch never rides in the first load.
/** In Me: the switch for people who want every tab and tile from the start. */
export function ShowEverything() {
  const rec = useReveal((s) => s.rec);
  const showAll = useReveal((s) => s.showAll);
  const restart = useReveal((s) => s.restart);
  if (!rec) return null;
  return (
    <SwitchRow
      id="show-all-l"
      title="Show everything"
      body={rec.legacy ? 'Your account started before the calm first week, so everything is already shown.' : 'Every tab and tile, even the empty ones.'}
      on={rec.showAll || rec.legacy}
      whenOn="The whole of Peerhall at once"
      whenOff="Things appear as you use them"
      onChange={(next) => showAll(next)}
      disabled={rec.legacy}
    >
      {rec.legacy && (
        <button onClick={restart} className="hit mt-1.5 text-[13px] font-semibold text-ink-2 hoverable:text-ink">
          Start the calm first week
        </button>
      )}
    </SwitchRow>
  );
}

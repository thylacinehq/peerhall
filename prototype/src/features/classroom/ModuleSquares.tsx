import { useApp } from '../../data/store';
import type { KNode, ModuleState } from '../../data/types';
import { STATE_LABEL } from '../../ui/ModuleTicks';
import './class.css';

const SHAPE: Record<ModuleState, string | undefined> = { solid: 'full', shaky: 'half', due: undefined, untouched: 'none' };

/** One small square per module: full is solid, half (copper) is shaky, a plain outline is due, dashed is not started. */
export function ModuleSquares({ mods, className = '' }: { mods: KNode[]; className?: string }) {
  const progress = useApp((s) => s.progress);
  const state = (m: KNode) => progress[m.id]?.state ?? 'untouched';
  return (
    <span className={`side-squares ${className}`} role="img" aria-label={mods.map((m) => `${m.code} ${STATE_LABEL[state(m)].toLowerCase()}`).join(', ')}>
      {mods.map((m) => (
        <i key={m.id} data-k={SHAPE[state(m)]} />
      ))}
    </span>
  );
}

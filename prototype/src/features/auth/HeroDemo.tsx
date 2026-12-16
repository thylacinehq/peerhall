import { useEffect, useState } from 'react';
import { Icon } from '../../ui/Icon';
import { FILLED_AT, frameAt, holdAt, RUNGS, SCENES, STATIC_FRAME, type Frame } from './demoTimeline';

const TICK = 50;

/**
 * Drives the timeline off a clock that starts on a filled frame, stops while the tab is hidden or while the student
 * is typing in the sign-in card (motion beside a field is a distraction), and never starts under reduced motion.
 */
function useFrame(): Frame {
  const [frame, setFrame] = useState<Frame>(() => (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? STATIC_FRAME : frameAt(FILLED_AT)));
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq || mq.matches) {
      setFrame(STATIC_FRAME);
      return;
    }
    let elapsed = FILLED_AT;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const typing = !!document.activeElement?.closest('[data-hold-demo]');
      if (typing) elapsed = holdAt(elapsed);
      else if (!document.hidden) elapsed += Math.min(now - last, 250);
      last = now;
      const next = frameAt(elapsed);
      setFrame((p) => (p.scene === next.scene && p.typed === next.typed && p.shown === next.shown && p.rung === next.rung && p.leaving === next.leaving ? p : next));
    }, TICK);
    return () => window.clearInterval(id);
  }, []);
  return frame;
}

/**
 * A search that plays itself. Decorative: the page's own search box sits right below it, so this is hidden
 * from assistive tech and carries one plain sentence instead. It reserves its full height so nothing moves.
 */
export function HeroDemo() {
  const f = useFrame();
  const scene = SCENES[f.scene];
  const typing = f.typed < scene.query.length;
  return (
    <div className="mt-7 max-w-[30rem]">
      <p className="sr-only">A sample search, not real results: searching for dijkstra finds a page of a classmate's notes, a past paper question and a class notice.</p>
      <div aria-hidden="true" className="select-none rounded-tile border border-rule bg-sheet p-3.5 sm:p-4" data-testid="hero-demo">
        {/* Real visitors see this, so it says plainly that it is made up. */}
        <p className="mb-2 font-mono text-[10.5px] uppercase tracking-wide text-ink-3" data-testid="hero-demo-sample">
          Sample
        </p>
        <div className="flex h-10 items-center gap-2.5 rounded-full border border-rule bg-paper px-4">
          <Icon name="search" size={15} className="shrink-0 text-ink-3" />
          <span className="font-mono text-[14px] text-ink">
            {scene.query.slice(0, f.typed)}
            <span className={`ml-px inline-block h-[1.05em] w-[2px] translate-y-[3px] bg-ink ${typing || f.typed === 0 ? 'opacity-100' : 'hero-caret'}`} />
          </span>
        </div>

        <ol className="mt-3 flex flex-wrap gap-1.5">
          {RUNGS.map((r, i) => (
            <li
              key={r.id}
              className={`rounded-full border px-2.5 py-[3px] text-[11.5px] font-semibold transition-colors duration-300 ${
                ''
              } ${i <= f.rung ? 'border-ink-3 bg-sunk text-ink' : 'border-rule text-ink-3'}`}
            >
              {r.label}
            </li>
          ))}
        </ol>

        <ul className={`mt-2 transition-opacity duration-300 ${f.leaving ? 'opacity-0' : 'opacity-100'}`}>
          {scene.results.map((r, i) => {
            const on = i < f.shown;
            return (
              <li key={`${f.scene}-${i}`} className="relative flex h-[72px] gap-3 border-t border-rule py-2 first:border-t-0 sm:h-[54px]">
                <span
                  className={`mt-0.5 w-[3.4rem] shrink-0 font-mono text-[10.5px] uppercase tracking-wide text-ink-3 transition-opacity duration-300 ${on ? 'opacity-100' : 'opacity-0'}`}
                >
                  {r.kind}
                </span>
                <div className={`min-w-0 flex-1 transition-[opacity,transform] duration-300 ease-out ${on ? 'translate-y-0 opacity-100' : 'translate-y-1.5 opacity-0'}`}>
                  <span className="block truncate text-[13.5px] font-semibold leading-snug text-ink">{r.title}</span>
                  <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-ink-2">
                    {r.path}{r.source && ` · ${r.source}`}
                    {r.chip && <span className="ml-1.5 whitespace-nowrap rounded-full bg-sunk px-2 py-px text-[11px] font-semibold text-ink">{r.chip}</span>}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

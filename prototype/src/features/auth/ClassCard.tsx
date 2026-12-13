import { useEffect, useState } from 'react';
import type { ClassPreview } from '../../data/api/types';
import { Skel } from '../../ui/Skeleton';
import { groupCode } from './joinSteps';

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** 0 to n over 600ms on first show, in whole steps. Big numbers and reduced motion show the number at once. */
function useCountUp(n: number): number {
  const [v, setV] = useState(() => (n > 999 || reduced() ? n : 0));
  useEffect(() => {
    if (n > 999 || reduced()) return setV(n);
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 600);
      setV(Math.round(n * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [n]);
  return v;
}

/**
 * The class a code points at, like an admission slip: college first, then programme, term and group, then how many
 * are in it, and the code in the footer so the student can see which link they opened. `dim` while joining.
 */
export function ClassCard({ c, code, dim = false }: { c: ClassPreview; code?: string; dim?: boolean }) {
  const detail = [c.programme, c.termLabel, c.groupName].filter(Boolean);
  const count = useCountUp(c.memberCount);
  return (
    <div className={`rounded-tile border border-rule bg-sheet p-5 text-left transition-opacity duration-200 ${dim ? 'opacity-60' : ''}`} data-testid="class-card">
      <p className="label-caps text-ink-3">Your class</p>
      <h2 className="mt-1.5 text-[20px] font-semibold leading-tight tracking-[-0.015em]">{c.institution}</h2>
      {detail.length > 0 && (
        <dl className="mt-3 grid gap-1.5 text-[14px]">
          {c.programme && <Line k="Programme" v={c.programme} />}
          {c.termLabel && <Line k="Term" v={c.termLabel} />}
          {c.groupName && <Line k="Group" v={c.groupName} />}
        </dl>
      )}
      {(c.memberCount > 0 || code) && (
        <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-rule pt-3 text-[13px] text-ink-2">
          {c.memberCount > 0 ? (
            <p>
              <span className="sr-only">{c.memberCount}</span>
              <span aria-hidden="true" className="font-mono text-[13px] tabular-nums text-ink">
                {count}
              </span>{' '}
              {c.memberCount === 1 ? 'person' : 'people'} in this class
            </p>
          ) : (
            <span />
          )}
          {code && <span className="font-mono text-[13px] text-ink-3">{groupCode(code)}</span>}
        </div>
      )}
    </div>
  );
}

/** The same box while the class loads, bars at the heights of the real rows, so nothing jumps when it lands. */
export function ClassCardSkeleton() {
  return (
    <div className="rounded-tile border border-rule bg-sheet p-5">
      <Skel w="30%" h={13} />
      <Skel w="70%" h={20} className="mt-2" />
      <div className="mt-3 grid gap-2.5">
        <Skel w="40%" h={14} />
        <Skel w="55%" h={14} />
        <Skel w="30%" h={14} />
      </div>
      <div className="mt-3 border-t border-rule pt-3">
        <Skel w="35%" h={13} />
      </div>
    </div>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-3">
      <dt className="w-24 shrink-0 text-ink-3">{k}</dt>
      <dd className="min-w-0 text-ink">{v}</dd>
    </div>
  );
}

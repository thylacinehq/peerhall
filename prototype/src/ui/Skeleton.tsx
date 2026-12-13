import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

/**
 * Skeletons are the real layout's boxes with `.skel` bars (sweep 1.6s, static under reduced motion).
 * Give a bar the height of the line it stands for, so nothing moves when the content lands.
 */
export function Skel({ w = '100%', h = 12, r = 6, className = '', style }: { w?: number | string; h?: number | string; r?: number; className?: string; style?: CSSProperties }) {
  return <span aria-hidden="true" className={`skel block ${className}`} style={{ width: w, height: h, borderRadius: r, ...style }} />;
}

/**
 * Skeleton to content as an in-place crossfade: both sit in one grid cell, so the swap never jumps.
 * `label` is what a screen reader hears while it loads ("Loading your class").
 */
export function SkeletonSwap({ ready, skeleton, label, children, className = '' }: { ready: boolean; skeleton: ReactNode; label: string; children: ReactNode; className?: string }) {
  // The skeleton stays for one fade after the content lands, then leaves so it cannot hold the cell open.
  const [ghost, setGhost] = useState(!ready);
  useEffect(() => {
    if (!ready) return setGhost(true);
    const t = window.setTimeout(() => setGhost(false), 180);
    return () => window.clearTimeout(t);
  }, [ready]);
  return (
    <div className={`grid ${className}`} aria-busy={!ready}>
      {!ready && <span className="sr-only" role="status">{label}</span>}
      {(ghost || !ready) && (
        <div aria-hidden="true" className={`col-start-1 row-start-1 ${ready ? 'anim-exit pointer-events-none' : ''}`}>
          {skeleton}
        </div>
      )}
      {ready && <div className="anim-appear col-start-1 row-start-1">{children}</div>}
    </div>
  );
}

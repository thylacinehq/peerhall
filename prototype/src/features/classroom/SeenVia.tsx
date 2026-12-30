import { Suspense, lazy, useState } from 'react';

// The names sheet loads on the tap: Home draws this link, and Home is in the first download.
const WhoSheet = lazy(() => import('./SeenViaSheet').then((m) => ({ default: m.WhoSheet })));

/** "seen via 3 classmates". Tapping it names them. Shows nothing when only one person has seen it, or when `wide` (not a class notice: the people are not classmates). */
export function SeenVia({ itemId, count, title, wide }: { itemId: string; count: number; title?: string; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  if (count <= 1) return null;
  if (wide) return <span className="text-[12px] text-ink-3">posted by {count} people</span>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="hit text-[12px] text-ink-3 underline decoration-dotted underline-offset-2 hoverable:text-ink">
        seen via {count} classmates
      </button>
      {open && <Suspense fallback={null}><WhoSheet itemId={itemId} title={title} onClose={() => setOpen(false)} /></Suspense>}
    </>
  );
}

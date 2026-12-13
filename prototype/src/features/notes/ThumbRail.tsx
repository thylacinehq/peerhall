import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Thumb, THUMB_W } from './Thumb';

const GAP = 10;
const LABEL = 20;

/**
 * Page thumbnails down the side of the reader. Only the rows near the screen hold a Thumb (and so a
 * canvas), so a 300-page file costs the same as a 3-page one.
 */
export function ThumbRail({ fileId, total, page, aspect, onPage, className }: { fileId: string; total: number; page: number; aspect: number; onPage: (p: number) => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [h, setH] = useState(600);
  const rowH = Math.round(THUMB_W / Math.min(Math.max(aspect, 0.4), 2.5)) + LABEL + GAP;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setH(el.clientHeight);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Keep the current page's row on screen.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const y = (page - 1) * rowH;
    if (y < el.scrollTop || y + rowH > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, y - el.clientHeight / 2 + rowH / 2);
  }, [page, rowH]);

  const first = Math.max(0, Math.floor(top / rowH) - 2);
  const last = Math.min(total - 1, Math.ceil((top + h) / rowH) + 2);
  const rows = [];
  for (let i = first; i <= last; i++) {
    const p = i + 1;
    rows.push(
      <button
        key={p}
        type="button"
        onClick={() => onPage(p)}
        aria-label={`Go to page ${p}`}
        aria-current={p === page ? 'page' : undefined}
        style={{ top: i * rowH, height: rowH - GAP }}
        className={clsx('absolute left-1/2 flex -translate-x-1/2 flex-col items-center gap-1 rounded-[6px] p-1 [&_[role=img]]:transition-colors', p === page ? '[&_[role=img]]:border-ink [&_[role=img]]:border-2' : 'hoverable:[&_[role=img]]:border-ink-3')}
      >
        <span className="overflow-hidden" style={{ height: rowH - GAP - LABEL - 8 }}>
          <Thumb fileId={fileId} page={p} label={`Page ${p}`} />
        </span>
        <span className={clsx('font-mono text-[11px]', p === page ? 'text-ink' : 'text-ink-2')}>{p}</span>
      </button>,
    );
  }
  return (
    <div ref={box} onScroll={(e) => setTop(e.currentTarget.scrollTop)} className={clsx('relative overflow-y-auto overflow-x-hidden', className)} role="group" aria-label="Page thumbnails">
      <div className="relative" style={{ height: total * rowH, width: THUMB_W + 16 }}>
        {rows}
      </div>
    </div>
  );
}

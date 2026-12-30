import { canvasPixelRatio } from './pixel-ratio';
import { memo, useEffect, useRef, useState } from 'react';
import { warmReader } from './pdf-early';

/** Width of a review thumbnail, in CSS px. */
export const THUMB_W = 96;

/**
 * A small picture of one PDF page, drawn with pdf.js the first time it scrolls into view. The
 * document is the same one the viewer opens, so the bytes are read once.
 */
export const Thumb = memo(function Thumb({ fileId, page, label }: { fileId: string; page: number; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [aspect, setAspect] = useState(3 / 4);
  const [state, setState] = useState<'wait' | 'done' | 'fail'>('wait');

  useEffect(() => {
    const el = box.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);

  useEffect(() => {
    if (!seen) return;
    let live = true;
    let task: { cancel: () => void } | null = null;
    (async () => {
      try {
        const lib = await warmReader();
        const doc = await lib.openPdf(fileId);
        const pg = await doc.getPage(page);
        if (!live) return;
        const base = pg.getViewport({ scale: 1 });
        const dpr = canvasPixelRatio(3);
        const vp = pg.getViewport({ scale: (THUMB_W * dpr) / base.width });
        const c = document.createElement('canvas');
        c.width = Math.round(vp.width);
        c.height = Math.round(vp.height);
        c.style.width = '100%';
        c.style.height = '100%';
        c.className = 'block rounded-[3px] bg-white';
        const t = pg.render({ canvas: c, viewport: vp });
        task = t;
        await t.promise;
        if (!live) return;
        setAspect(base.width / base.height);
        box.current?.replaceChildren(c);
        setState('done');
      } catch {
        if (live) setState('fail');
      }
    })();
    return () => {
      live = false;
      task?.cancel();
    };
  }, [seen, fileId, page]);

  return (
    <div
      ref={box}
      role="img"
      aria-label={label}
      style={{ width: THUMB_W, aspectRatio: String(aspect) }}
      className="grid shrink-0 place-items-center overflow-hidden rounded-[3px] border border-rule bg-sunk"
    >
      {state === 'fail' && <span className="font-mono text-[12px] text-ink-3">p {page}</span>}
    </div>
  );
});

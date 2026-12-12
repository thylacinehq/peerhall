import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import type { Resource } from '../../data/types';
import { isLocalId } from '../../data/local-db';
import { fetchPdf, pageShape, parsed, previewUrl, warmReader } from './pdf-early';

/**
 * One page of the original PDF, drawn by pdf.js onto a canvas. The file is shown as it is, never
 * reformatted. pdf.js is pulled in with a dynamic import the first time a viewer opens, so it costs
 * Home nothing. Only the current page is drawn; the next one is parsed in the background.
 *
 * A cold open starts three downloads at once (pdf.js, its worker, the file) and shows a small
 * picture of the page straight away, so the reader has something to read while they finish.
 */

type PdfModule = typeof import('./pdf');
type Doc = import('./pdf').PDFDocumentProxy;

type Phase =
  | { step: 'loading'; reader: boolean; loaded: number; total: number; fileDone: boolean }
  | { step: 'page' }
  | { step: 'ready' }
  | { step: 'error'; why: string };

const LOADING: Phase = { step: 'loading', reader: false, loaded: 0, total: 0, fileDone: false };

/** Widest a page is drawn, in CSS px. Portrait pages stop at reading width; slides may go wider. */
const MAX_PORTRAIT = 640;
const MAX_LANDSCAPE = 960;

/** Shape to reserve before the file is parsed, so the layout does not jump when it lands. */
function guessAspect(f: Resource, page = 1) {
  const known = pageShape(f.id, page);
  if (known) return known;
  if (f.kind === 'slides') return 16 / 9;
  if (f.id === 'r-daa-dp-photos') return 4 / 3;
  return 595 / 842;
}

export function PdfPage({ f, page }: { f: Resource; page: number }) {
  const measureRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const libRef = useRef<PdfModule | null>(null);
  const shownRef = useRef<{ fileId: string; page: number } | null>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [phase, setPhase] = useState<Phase>(LOADING);
  const [width, setWidth] = useState(0);
  const [aspect, setAspect] = useState(() => guessAspect(f, page));
  const [attempt, setAttempt] = useState(0);
  // The preview is only for the first page shown; turning pages keeps the last page until the next is drawn.
  const [preview, setPreview] = useState<'loading' | 'shown' | 'none'>('loading');
  const [firstPage, setFirstPage] = useState(page);

  // Track the space the page may use; re-draw when it changes.
  useEffect(() => {
    const el = measureRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      setWidth(Math.floor(e.contentRect.width));
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);

  // Fetch pdf.js, its worker and the file together, reporting each.
  useEffect(() => {
    let live = true;
    let stop = () => {};
    setDoc(null);
    setPhase(LOADING);
    setPreview('loading');
    setFirstPage(page);
    setAspect(guessAspect(f, page));
    hostRef.current?.replaceChildren();
    shownRef.current = null;
    const bump = (patch: Partial<Extract<Phase, { step: 'loading' }>>) => {
      if (live) setPhase((p) => (p.step === 'loading' ? { ...p, ...patch } : p));
    };
    if (!parsed.has(f.id)) {
      const o = fetchPdf(f.id, (loaded, total) => bump({ loaded, total }));
      stop = o.stop;
      o.bytes.then(() => bump({ fileDone: true })).catch(() => {});
    } else bump({ fileDone: true });
    warmReader()
      .then((m) => {
        if (!live) return null;
        libRef.current = m;
        bump({ reader: true });
        return m.openPdf(f.id);
      })
      .then((d) => {
        if (live && d) setDoc(d);
      })
      .catch((err: unknown) => {
        if (!live) return;
        const name = (err as { name?: string })?.name;
        setPhase({
          step: 'error',
          why:
            name === 'MissingPDFException' || name === 'ResponseException'
              ? 'The file is not on the server.'
              : name === 'InvalidPDFException'
                ? 'The file is damaged or is not a PDF.'
                : 'The connection dropped while it was loading.',
        });
      });
    return () => {
      live = false;
      stop();
    };
    // `page` only picks the first preview; a page turn must not refetch the file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, attempt]);

  // Draw the current page at the current width, crisp on high-density screens.
  useEffect(() => {
    if (!doc || !width) return;
    let live = true;
    let task: { cancel: () => void } | null = null;
    const host = hostRef.current;
    const turned = shownRef.current !== null && (shownRef.current.fileId !== f.id || shownRef.current.page !== page);
    (async () => {
      try {
        const pg = await doc.getPage(Math.min(page, doc.numPages));
        if (!live || !host) return;
        const base = pg.getViewport({ scale: 1 });
        const ratio = base.width / base.height;
        setAspect(ratio);
        const cssW = Math.min(width, ratio < 1 ? MAX_PORTRAIT : MAX_LANDSCAPE);
        const cssH = cssW / ratio;
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const vp = pg.getViewport({ scale: (cssW * dpr) / base.width });
        const c = document.createElement('canvas');
        c.width = Math.round(cssW * dpr);
        c.height = Math.round(cssH * dpr);
        c.style.width = `${cssW}px`;
        c.style.height = `${cssH}px`;
        c.className = clsx('block rounded-[4px] bg-white shadow-[0_12px_40px_oklch(0_0_0/0.5)]', turned && 'anim-appear');
        c.setAttribute('role', 'img');
        c.setAttribute('aria-label', `Page ${page} of ${f.title}`);
        if (!host.firstChild) setPhase({ step: 'page' });
        const t = pg.render({ canvas: c, viewport: vp });
        task = t;
        await t.promise;
        if (!live) return;
        host.replaceChildren(c);
        shownRef.current = { fileId: f.id, page };
        setPhase({ step: 'ready' });
        // Drop the page's parsed drawing commands now it is on the canvas; turning back re-parses it.
        pg.cleanup();
        // Parse the next page now so turning to it only has to draw.
        if (page < doc.numPages) doc.getPage(page + 1).catch(() => {});
      } catch (err) {
        if (!live) return;
        const Cancelled = libRef.current?.RenderingCancelledException;
        if (Cancelled && err instanceof Cancelled) return;
        setPhase({ step: 'error', why: 'This page could not be drawn.' });
      }
    })();
    return () => {
      live = false;
      task?.cancel();
    };
  }, [doc, page, width, f]);

  const cssW = width ? Math.min(width, aspect < 1 ? MAX_PORTRAIT : MAX_LANDSCAPE) : undefined;
  const waiting = phase.step !== 'ready' && !shownRef.current;
  const covered = phase.step === 'error' || (waiting && preview !== 'shown');

  return (
    <div className="mt-4 rounded-[18px] bg-paper p-2 sm:p-6">
      <div ref={measureRef} className="w-full">
        <div className="relative mx-auto" style={{ width: cssW, aspectRatio: String(aspect) }}>
          {waiting && preview !== 'none' && page === firstPage && !isLocalId(f.id) && (
            <img
              key={`${f.id}-${page}`}
              src={previewUrl(f.id, page)}
              alt=""
              aria-hidden="true"
              decoding="async"
              {...{ fetchpriority: 'high' }}
              onLoad={() => setPreview('shown')}
              onError={() => setPreview('none')}
              className="absolute inset-0 h-full w-full rounded-[4px] bg-white shadow-[0_12px_40px_oklch(0_0_0/0.5)]"
            />
          )}
          <div ref={hostRef} className="relative" />
          {covered && (
            <div className="absolute inset-0 grid place-items-center rounded-[4px] border border-rule bg-sheet px-4">
              {phase.step === 'error' ? (
                <ErrorState why={phase.why} onRetry={() => setAttempt((a) => a + 1)} />
              ) : (
                <LoadProgress phase={phase} page={page} />
              )}
            </div>
          )}
          {waiting && !covered && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
              <div className="rounded-full border border-rule bg-sheet px-3.5 py-2 shadow-[0_6px_20px_oklch(0_0_0/0.35)]">
                <LoadProgress phase={phase} page={page} compact />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 24 cells: 16 for the file's bytes, 4 for the reader, 4 for drawing. The next cell pulses.
 * The file and the reader download together; the label names whichever is still coming.
 */
function LoadProgress({ phase, page, compact }: { phase: Phase; page: number; compact?: boolean }) {
  const CELLS = 24;
  let filled = 0;
  let label = 'Opening the PDF reader';
  let detail = '';
  if (phase.step === 'loading') {
    const frac = phase.fileDone ? 1 : phase.total > 0 ? Math.min(1, phase.loaded / phase.total) : 0;
    filled = Math.round(frac * 16) + (phase.reader ? 4 : 0);
    const kb = (n: number) => Math.max(1, Math.round(n / 1024));
    if (!phase.fileDone) {
      label = 'Fetching the file';
      detail = phase.total > 0 ? `${kb(phase.loaded)} of ${kb(phase.total)} KB` : phase.loaded > 0 ? `${kb(phase.loaded)} KB` : '';
    }
  } else if (phase.step === 'page') {
    filled = 20;
    label = `Drawing page ${page}`;
  } else if (phase.step === 'ready') filled = CELLS;
  if (compact) label = phase.step === 'page' ? 'Sharpening the page' : 'Preview. Sharpening the page';
  return (
    <div className={clsx('anim-appear flex items-center', compact ? 'gap-2.5' : 'flex-col gap-2.5')} role="status" aria-live="polite">
      <span className={clsx('flex gap-[2px]', compact ? 'h-1.5 w-20' : 'h-2 w-48')} aria-hidden="true">
        {Array.from({ length: CELLS }, (_, i) => (
          <span
            key={i}
            className={clsx('h-full flex-1 rounded-[1px] transition-colors duration-200', i < filled ? 'bg-verdigris' : i === filled ? 'anim-cell-wait bg-verdigris' : 'bg-rule')}
          />
        ))}
      </span>
      <span className={clsx('text-ink-2', compact ? 'text-[12px]' : 'text-[13px]')}>
        {label}
        {!compact && detail && <span className="ml-1.5 font-mono text-[12px] text-ink-3">{detail}</span>}
      </span>
    </div>
  );
}

function ErrorState({ why, onRetry }: { why: string; onRetry: () => void }) {
  return (
    <div className="anim-appear flex max-w-[22rem] flex-col items-center gap-2 text-center" role="alert">
      <p className="text-[14px] font-semibold text-ink">This PDF did not open</p>
      <p className="text-[13px] text-ink-2">{why} The topic list for this file still works, and you can still ask about this page.</p>
      <button onClick={onRetry} className="btn btn-secondary mt-1">
        Try again
      </button>
    </div>
  );
}

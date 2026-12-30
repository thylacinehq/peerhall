import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import type { Resource } from '../../data/types';
import { StateView } from '../../ui/StateView';
import { fetchPdf, pageShape, parsed, warmReader } from './pdf-early';

/**
 * Opening a PDF for the reader: pdf.js, its worker and the file are fetched together, each reported,
 * and the parsed document is handed on. Drawing lives in PageViewport. pdf.js is pulled in with a
 * dynamic import the first time a viewer opens, so it costs Home nothing.
 */

export type PdfModule = typeof import('./pdf');
export type Doc = import('./pdf').PDFDocumentProxy;

export type Phase =
  | { step: 'loading'; reader: boolean; loaded: number; total: number; fileDone: boolean }
  | { step: 'page' }
  | { step: 'ready' }
  | { step: 'error'; cause: PdfCause };

export type PdfCause = 'missing' | 'corrupt' | 'password' | 'too-big' | 'network' | 'draw';

/** Sorts a pdf.js or fetch failure into the few causes a student can act on. */
export function pdfCause(err: unknown): PdfCause {
  const name = (err as { name?: string } | null)?.name ?? '';
  const msg = (err as { message?: string } | null)?.message ?? '';
  if (name === 'PasswordException') return 'password';
  if (name === 'MissingPDFException' || name === 'ResponseException') return 'missing';
  if (name === 'InvalidPDFException' || name === 'FormatError') return 'corrupt';
  if (name === 'RangeError' || /out of memory|allocation|too large/i.test(msg)) return 'too-big';
  return 'network';
}

export const LOADING: Phase = { step: 'loading', reader: false, loaded: 0, total: 0, fileDone: false };

/** Shape to reserve before the file is parsed, so the layout does not jump when it lands. */
export function guessAspect(f: Resource, page = 1) {
  const known = pageShape(f.id, page);
  if (known) return known;
  if (f.kind === 'slides') return 16 / 9;
  if (f.id === 'r-daa-dp-photos') return 4 / 3;
  return 595 / 842;
}

/** Fetches pdf.js, its worker and the file together, reporting each, and returns the parsed document. */
export function usePdfDoc(f: Resource, attempt: number) {
  const libRef = useRef<PdfModule | null>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [phase, setPhase] = useState<Phase>(LOADING);
  useEffect(() => {
    let live = true;
    let stop = () => {};
    setDoc(null);
    setPhase(LOADING);
    const bump = (patch: Partial<Extract<Phase, { step: 'loading' }>>) => {
      if (live) setPhase((p) => (p.step === 'loading' ? { ...p, ...patch } : p));
    };
    if (!parsed.has(f.id)) {
      // Told at most every 100 ms: a fast link hands over far more pieces than there are frames.
      let told = -Infinity;
      const o = fetchPdf(f.id, (loaded, total) => {
        const now = performance.now();
        if (loaded !== total && now - told < 100) return;
        told = now;
        bump({ loaded, total });
      });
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
        setPhase({ step: 'error', cause: pdfCause(err) });
      });
    return () => {
      live = false;
      stop();
    };
  }, [f, attempt]);
  return { doc, phase, setPhase, libRef };
}

/**
 * 24 cells: 16 for the file's bytes, 4 for the reader, 4 for drawing. The next cell pulses.
 * The file and the reader download together; the label names whichever is still coming.
 */
export function LoadProgress({ phase, page, compact }: { phase: Phase; page: number; compact?: boolean }) {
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
            className={clsx('h-full flex-1 rounded-[1px] transition-colors duration-200', i < filled ? 'bg-ink-2' : i === filled ? 'anim-cell-wait bg-ink-2' : 'bg-rule')}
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

const PDF_COPY: Record<PdfCause, { title: string; body: string }> = {
  missing: { title: 'This PDF did not open', body: 'The file is not on the server. It may have been moved or removed.' },
  corrupt: { title: 'This PDF did not open', body: 'The file looks damaged, or it is not a PDF.' },
  password: { title: 'This PDF is locked', body: 'It needs a password. Remove the password, then add the file again.' },
  'too-big': { title: 'Too big for this device', body: 'This file needs more memory than is free right now. Close other tabs and try again.' },
  network: { title: 'The connection dropped', body: 'The file did not finish loading.' },
  draw: { title: 'This page could not be drawn', body: 'Try again, or go to another page.' },
};

export function ErrorState({ cause, onRetry }: { cause: PdfCause; onRetry: () => void }) {
  const c = PDF_COPY[cause];
  const retry = cause === 'password' || cause === 'corrupt' ? undefined : onRetry;
  return (
    <StateView
      kind={cause === 'network' ? 'offline' : 'error'}
      compact
      title={c.title}
      body={`${c.body} The topic list for this file still works, and you can still ask about this page.`}
      onRetry={retry}
      secondary={{ label: 'Back to notes', to: '/notes' }}
    />
  );
}

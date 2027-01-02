import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import type { Resource } from '../../data/types';
import { ErrorState, LOADING, LoadProgress, guessAspect, usePdfDoc, type Doc, type Phase, type PdfCause } from './PdfPage';
import { PageViewport, type ViewportApi } from './PageViewport';
import { ReaderToolbar } from './ReaderToolbar';
import { FindBar, usePageBlank } from './FindBar';
import { ThumbRail } from './ThumbRail';
import { RIcon } from './reader-icons';
import { clamp, clampZoom, frameHeight, type FitMode, type View, type ZoomPref } from './reader-math';
import { loadPrefs, savePrefs, type ReaderPrefs } from './reader-prefs';
import { REAL } from '../../data/mode';
import { features } from '../../data/features';
import { supabaseClient } from '../../data/api';
import { checkTeam } from './explain/team';

// "Explain this page" loads only when it is opened.
const ExplainLayer = lazy(() => import('./explain/ExplainLayer').then((m) => ({ default: m.ExplainLayer })));
// Lasso-to-ask, also its own chunk: loaded when the Lasso is turned on, or up front on touch screens (long press).
const LassoLayer = lazy(() => import('./explain/lasso/LassoLayer').then((m) => ({ default: m.LassoLayer })));
type LassoAsk = import('./explain/lasso/LassoLayer').AskRequest & { n: number };
const COARSE = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
/** Real builds show it only with VITE_FEATURE_EXPLAIN=1 AND when the server says this person may use it (checkTeam); the demo always. */
const EXPLAIN_FLAG = features.explain;

/**
 * The PDF reader: toolbar, thumbnails, the scrolling pages and present mode. It owns what a reader
 * can change (zoom, view, rotation) and keeps the page number in the caller's hands, because the URL
 * and the "where these pages go" panel both follow the page.
 *
 * Remembered per device: fit mode or a percent picked from the menu, and the view. Pinch, wheel and
 * the +/- buttons are not remembered, so zooming into one diagram does not follow you to the next file.
 */

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
};

export function PdfReader({
  f,
  page,
  total,
  onPage,
  strip,
  note,
  noText,
  overlay,
  topic,
  onExplain,
}: {
  /** "Explain this page" opened or closed, and whether its margin sits beside the page (>= 1024 px): the page around
   * the reader folds its own side panel away to give the page and the margin room. */
  onExplain?: (open: boolean, wide: boolean) => void;
  f: Resource;
  page: number;
  total: number;
  onPage: (p: number) => void;
  /** A quiet pill over the top of the stage ("You were on page 7. Jump back"). */
  overlay?: ReactNode;
  /** The row of page ticks between the controls and the page. */
  strip?: ReactNode;
  /** A one-line note under the page. */
  note?: ReactNode;
  /** Shown under the page, when there is no `note`, if the document has no text on this page (a scan). */
  noText?: ReactNode;
  /** The syllabus topic of this page, for "Explain this page". */
  topic?: string;
}) {
  const [attempt, setAttempt] = useState(0);
  const { doc, phase, setPhase } = usePdfDoc(f, attempt);
  const [prefs, setPrefs] = useState<ReaderPrefs>(() => loadPrefs());
  const [zoom, setZoom] = useState<ZoomPref>(prefs.zoom);
  const [quarter, setQuarter] = useState(0);
  const [thumbs, setThumbs] = useState(false);
  const [present, setPresent] = useState(false);
  const [scale, setScale] = useState(1);
  const [fit, setFit] = useState<FitMode | null>(null);
  const [natural, setNatural] = useState(0);
  const [drawn, setDrawn] = useState(false);
  const [preview, setPreview] = useState<'loading' | 'shown' | 'none'>('loading');
  const [drawError, setDrawError] = useState(false);
  const [finding, setFinding] = useState(false);
  // The page a find just jumped to, outlined for a moment (there is no text layer to mark the words on).
  const [flash, setFlash] = useState<{ page: number; n: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [explaining, setExplaining] = useState(false);
  const [team, setTeam] = useState(false);
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
  const [marginEl, setMarginEl] = useState<HTMLDivElement | null>(null);
  const keepExplaining = useRef(false);
  const [lasso, setLasso] = useState(false);
  const [lassoAsk, setLassoAsk] = useState<LassoAsk | null>(null);
  const lassoAskRef = useRef(lassoAsk);
  lassoAskRef.current = lassoAsk;
  const canExplain = !REAL || (EXPLAIN_FLAG && team);
  useEffect(() => {
    if (!REAL || !EXPLAIN_FLAG || !supabaseClient) return;
    let live = true;
    void checkTeam(supabaseClient).then((t) => live && setTeam(t));
    return () => {
      live = false;
    };
  }, []);
  // A new page closes the explanation (it belongs to the page it was asked on), unless the tutor itself moved there.
  useEffect(() => {
    if (keepExplaining.current) keepExplaining.current = false;
    else {
      setExplaining(false);
      setLassoAsk(null);
    }
  }, [page]);
  const closeExplain = useCallback(() => {
    // A looped question hands focus back to the Lasso button it came from.
    const from = lassoAskRef.current ? 'lasso' : 'explain';
    setExplaining(false);
    setLassoAsk(null);
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-reader="${from}"]`)?.focus());
  }, []);
  const setLassoOn = useCallback((on: boolean) => {
    setLasso(on);
    if (!on) requestAnimationFrame(() => {
      const a = document.activeElement;
      if (!a || a === document.body || !!root.current?.contains(a)) root.current?.querySelector<HTMLElement>('[data-reader="lasso"]')?.focus();
    });
  }, []);
  const askLoop = useCallback((a: import('./explain/lasso/LassoLayer').AskRequest) => {
    setLassoAsk((cur) => ({ ...a, n: (cur?.n ?? 0) + 1 }));
    setExplaining(true);
    if (a.page !== page) {
      keepExplaining.current = true;
      onPage(a.page);
    }
  }, [page, onPage]);
  const api = useRef<ViewportApi>(null);
  const inside = useRef(false);
  const aspect = guessAspect(f, page);
  // Tall enough to fill the screen under the controls. Measured in JS because `dvh` ignores the page zoom
  // that big screens get (styles/index.css), which pushed the reader off the bottom of a 4K display.
  const [stageH, setStageH] = useState(560);
  // Wide screens: the reader always fills the room under the controls and the page sits centred in it (like Drive).
  // Narrow screens: the frame shrinks to the pages so a phone shows no dead space under a short slide.
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const fit = () => {
      const z = parseFloat(getComputedStyle(document.documentElement).zoom || '1') || 1;
      setWide(window.innerWidth / z >= 1024);
      setStageH(Math.round(clamp(window.innerHeight / z - 224, 352, 1120)));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const onExplainRef = useRef(onExplain);
  onExplainRef.current = onExplain;
  useEffect(() => {
    onExplainRef.current?.(explaining, wide);
  }, [explaining, wide]);
  useEffect(() => () => onExplainRef.current?.(false, false), []);

  const remember = useCallback((next: Partial<ReaderPrefs>) => {
    setPrefs((p) => {
      const n = { ...p, ...next };
      savePrefs(n);
      return n;
    });
  }, []);

  const pick = (z: FitMode | number) => {
    setZoom(typeof z === 'number' ? clampZoom(z) : z);
    remember({ zoom: z });
  };
  const setView = (view: View) => remember({ view });
  const view = prefs.view;
  const go = useCallback((p: number) => onPage(clamp(Math.round(p), 1, Math.max(1, total))), [onPage, total]);

  const onScale = useCallback((s: number, ft: FitMode | null) => {
    setScale(s);
    setFit(ft);
  }, []);
  const onDrawn = useCallback(() => setDrawn(true), []);
  const found = useCallback(
    (p: number) => {
      go(p);
      setFlash((f) => ({ page: p, n: (f?.n ?? 0) + 1 }));
    },
    [go],
  );
  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(null), 1400);
    return () => window.clearTimeout(t);
  }, [flash]);
  const closeFind = useCallback(() => {
    setFinding(false);
    setFlash(null);
    // Focus goes back to the button that opened it.
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('[data-reader="find"]')?.focus());
  }, []);
  const onError = useCallback(() => setDrawError(true), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ctrl/Cmd+F opens this file's find while the reader has the pointer or focus, or nothing else has focus.
      // Anywhere else the browser keeps its own find.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'f' || e.key === 'F') && !present && !e.defaultPrevented) {
        const a = document.activeElement;
        const mine = inside.current || !!root.current?.contains(a) || !a || a === document.body;
        if (!mine || (a as HTMLElement | null)?.closest?.('[role=dialog]')) return;
        e.preventDefault();
        setFinding(true);
        // Already open: Ctrl+F again selects what was typed, like the browser's own find.
        root.current?.querySelector<HTMLInputElement>('[role=search] input')?.select();
        return;
      }
      if (typing(e.target) || e.defaultPrevented) return;
      if ((e.target as HTMLElement | null)?.closest?.('[role=dialog],[role=menu]')) return;
      if (e.ctrlKey || e.metaKey) {
        if (e.altKey) return;
        const here = present || inside.current || !!root.current?.contains(document.activeElement);
        if (!here || present) return;
        if (e.key === '+' || e.key === '=') api.current?.step(1);
        else if (e.key === '-' || e.key === '_') api.current?.step(-1);
        else if (e.key === '0') setZoom(prefs.zoom === 'page' || prefs.zoom === 'width' ? prefs.zoom : 'auto');
        else return;
        e.preventDefault();
        return;
      }
      if (e.altKey) return;
      const vp = root.current?.querySelector<HTMLElement>('[data-reader-viewport]');
      const scrolls = !!vp && vp.scrollHeight > vp.clientHeight + 2;
      // A page that fits the screen is stepped through; a taller one scrolls first.
      const pageFits = present || view === 'single' ? !scrolls || fit !== null : fit !== null;
      switch (e.key) {
        case 'ArrowRight':
          go(page + 1);
          break;
        case 'ArrowLeft':
          go(page - 1);
          break;
        case 'ArrowDown':
        case 'ArrowUp':
          if (scrolls && !present) return;
          go(page + (e.key === 'ArrowDown' ? 1 : -1));
          break;
        case 'PageDown':
          if (!pageFits && !present) return;
          go(page + 1);
          break;
        case 'PageUp':
          if (!pageFits && !present) return;
          go(page - 1);
          break;
        case 'Home':
          go(1);
          break;
        case 'End':
          go(total);
          break;
        case 'f':
        case 'F':
          setPresent((v) => !v);
          break;
        case 'e':
        case 'E':
          if (!canExplain || present) return;
          setExplaining((v) => !v);
          break;
        case 'l':
        case 'L':
          if (!canExplain || present) return;
          setLasso((v) => !v);
          break;
        case 'Escape':
          if (!present) return;
          setPresent(false);
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, page, total, present, view, fit, prefs.zoom, canExplain]);
  useEffect(() => {
    if (present) setLasso(false);
  }, [present]);

  const err: PdfCause | null = phase.step === 'error' ? phase.cause : drawError ? 'draw' : null;
  const shown: Phase = err ? { step: 'error', cause: err } : !doc ? phase : drawn ? { step: 'ready' } : { step: 'page' };
  const waiting = !drawn;
  const covered = !!err || (waiting && preview !== 'shown');
  const retry = () => {
    setDrawError(false);
    setPhase(LOADING);
    setAttempt((a) => a + 1);
  };

  return (
    <div ref={root} onPointerEnter={() => (inside.current = true)} onPointerLeave={() => (inside.current = false)}>
      <ReaderToolbar
        page={page}
        total={total}
        onPage={go}
        scale={scale}
        fit={fit}
        onPick={pick}
        onStep={(d) => api.current?.step(d)}
        view={view}
        onView={setView}
        onRotate={() => setQuarter((q) => (q + 1) % 4)}
        thumbs={thumbs}
        onThumbs={() => setThumbs((v) => !v)}
        onPresent={() => setPresent(true)}
        measured={drawn}
        onFind={() => (finding ? closeFind() : setFinding(true))}
        finding={finding}
        onExplain={canExplain ? () => (explaining ? closeExplain() : (setLassoAsk(null), setExplaining(true))) : undefined}
        explaining={explaining}
        onLasso={canExplain ? () => setLassoOn(!lasso) : undefined}
        lassoing={lasso}
      />
      {finding && <FindBar doc={doc} page={page} total={total} onJump={found} onClose={closeFind} />}
      {strip}
      <div ref={setStageEl} style={{ height: wide ? stageH : frameHeight(stageH, natural) }} className="relative mt-3 flex overflow-hidden rounded-[18px] bg-paper">
        {thumbs && (
          <ThumbRail
            fileId={f.id}
            total={total}
            page={page}
            aspect={aspect}
            onPage={go}
            className="z-20 shrink-0 border-r border-rule bg-sheet px-1 py-2 max-sm:absolute max-sm:inset-y-0 max-sm:left-0"
          />
        )}
        <div className="relative min-w-0 flex-1">
          <PageViewport
            ref={api}
            f={f}
            doc={doc}
            page={page}
            total={total}
            onPage={go}
            zoom={zoom}
            onZoom={setZoom}
            view={view}
            quarter={quarter}
            paused={present}
            previewOn={!drawn}
            aspectGuess={aspect}
            onScale={onScale}
            onNatural={setNatural}
            onDrawn={onDrawn}
            onPreview={setPreview}
            onError={onError}
            flash={flash}
            className="absolute inset-0"
          />
          {covered && (
            <div className="absolute inset-3 grid place-items-center rounded-[4px] border border-rule bg-sheet px-4">
              {err ? <ErrorState cause={err} onRetry={retry} /> : <LoadProgress phase={shown} page={page} />}
            </div>
          )}
          {overlay && <div className="absolute inset-x-0 top-3 z-10 flex justify-center px-3">{overlay}</div>}
          {waiting && !covered && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
              <div className="rounded-full border border-rule bg-sheet px-3.5 py-2 shadow-[0_6px_20px_oklch(0_0_0/0.35)]">
                <LoadProgress phase={shown} page={page} compact />
              </div>
            </div>
          )}
        </div>
        {/* The tutor's margin, beside the page on laptops and tablets. Phones get a bottom sheet instead. */}
        {/* About 60:40 page to margin: the side panel beside the reader folds away while it is open. */}
        {explaining && wide && <div ref={setMarginEl} className="relative shrink-0 bg-sheet" style={{ width: 'clamp(290px, 40%, 540px)', borderLeft: '1px solid var(--rule)' }} />}
      </div>
      {explaining && stageEl && (!wide || marginEl) && (!lassoAsk || lassoAsk.page === page) && (
        <Suspense fallback={null}>
          <ExplainLayer
            key={lassoAsk?.n ?? 0}
            focus={lassoAsk?.page === page ? lassoAsk.focus : undefined}
            doc={doc}
            fileId={f.id}
            page={page}
            topic={topic}
            quarter={quarter}
            stage={stageEl}
            margin={wide ? marginEl : null}
            onClose={closeExplain}
            onPage={(p) => {
              keepExplaining.current = true;
              go(p);
            }}
          />
        </Suspense>
      )}
      {canExplain && stageEl && (lasso || COARSE || !!lassoAsk) && (
        <Suspense fallback={null}>
          <LassoLayer
            stage={stageEl}
            doc={doc}
            page={page}
            quarter={quarter}
            active={lasso && !present}
            onActive={setLassoOn}
            onAsk={askLoop}
            kept={explaining && lassoAsk ? lassoAsk.loop : null}
            touch={COARSE && !present}
          />
        </Suspense>
      )}
      {note || (noText && <NoText doc={doc} page={page}>{noText}</NoText>)}
      {present &&
        createPortal(
          <Present f={f} doc={doc} page={page} total={total} onPage={go} quarter={quarter} aspect={aspect} onClose={() => setPresent(false)} onError={onError} />,
          document.body,
        )}
    </div>
  );
}

/** Its own component, so the answer for each page redraws this line and not the whole reader. */
function NoText({ doc, page, children }: { doc: Doc | null; page: number; children: ReactNode }) {
  return usePageBlank(doc, page) ? <>{children}</> : null;
}

/** Just the slide, black, edge to edge. Browser full screen where it is allowed, a covering layer where not. */
function Present({ f, doc, page, total, onPage, quarter, aspect, onClose, onError }: { f: Resource; doc: Doc | null; page: number; total: number; onPage: (p: number) => void; quarter: number; aspect: number; onClose: () => void; onError: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  const [hud, setHud] = useState(true);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const wake = useRef<number>(0);

  useEffect(() => {
    const node = el.current;
    let entered = false;
    const left = () => {
      if (entered && !document.fullscreenElement) closeRef.current();
    };
    document.addEventListener('fullscreenchange', left);
    node
      ?.requestFullscreen?.()
      .then(() => {
        entered = true;
      })
      .catch(() => {});
    return () => {
      document.removeEventListener('fullscreenchange', left);
      entered = false;
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  const show = useCallback(() => {
    setHud(true);
    window.clearTimeout(wake.current);
    wake.current = window.setTimeout(() => setHud(false), 2500);
  }, []);
  useEffect(() => {
    show();
    return () => window.clearTimeout(wake.current);
  }, [show]);

  const none = useCallback(() => {}, []);
  return (
    <div ref={el} role="region" aria-label="Presenting" onPointerMove={show} onTouchStart={show} className="fixed inset-0 z-[200] bg-black text-white">
      <PageViewport
        f={f}
        doc={doc}
        page={page}
        total={total}
        onPage={onPage}
        zoom="page"
        onZoom={none}
        view="single"
        quarter={quarter}
        present
        previewOn={false}
        aspectGuess={aspect}
        onScale={none}
        onDrawn={none}
        onPreview={none}
        onError={onError}
        className="absolute inset-0"
      />
      <button type="button" tabIndex={-1} aria-label="Previous page" onClick={() => onPage(page - 1)} className="absolute inset-y-0 left-0 w-[30%] cursor-w-resize" />
      <button type="button" tabIndex={-1} aria-label="Next page" onClick={() => onPage(page + 1)} className="absolute inset-y-0 right-0 w-[70%] cursor-e-resize" />
      <div className={clsx('pointer-events-none absolute inset-x-0 top-0 flex justify-end p-3 transition-opacity duration-300', hud ? 'opacity-100' : 'opacity-0')}>
        <button
          type="button"
          onClick={onClose}
          aria-label="Leave full screen"
          title="Leave full screen (Esc)"
          className={clsx('hit pointer-events-auto grid h-11 w-11 place-items-center rounded-full border border-white/25 bg-black/60 text-white', !hud && 'pointer-events-none')}
        >
          <RIcon name="exit" size={18} />
        </button>
      </div>
      <div className={clsx('pointer-events-none absolute inset-x-0 bottom-4 flex justify-center transition-opacity duration-300', hud ? 'opacity-100' : 'opacity-0')} role="status">
        <span className="rounded-full border border-white/25 bg-black/60 px-3.5 py-1.5 font-mono text-[13px]">
          {page} / {total}
        </span>
      </div>
    </div>
  );
}

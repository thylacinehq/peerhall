import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import type { Resource } from '../../data/types';
import { isLocalId } from '../../data/local-db';
import { canvasPixelRatio } from './pixel-ratio';
import { previewUrl } from './pdf-early';
import type { Doc } from './PdfPage';
import {
  GAP,
  PAD,
  buildLayout,
  clamp,
  clampZoom,
  fitScale,
  needsRedraw,
  pageAt,
  pagePixelBudget,
  renderPlan,
  resolveFit,
  stepZoom,
  turned,
  visibleRange,
  zoomAround,
  type FitMode,
  type Pt,
  type View,
  type ZoomPref,
} from './reader-math';

/**
 * The scrolling surface of the reader: lays pages out (all of them stacked, or one), draws only the
 * ones near the screen, and handles zoom by wheel, pinch and double-tap. Zoom changes resize the
 * canvases at once with CSS and sharpen them a moment later, so a pinch never waits on pdf.js.
 */

export interface ViewportApi {
  /** Zoom to the next preset above (1) or below (-1) the current scale. */
  step: (dir: 1 | -1) => void;
}

interface Props {
  f: Resource;
  doc: Doc | null;
  page: number;
  total: number;
  onPage: (p: number) => void;
  zoom: ZoomPref;
  /** Called with a new zoom the viewport worked out (wheel, pinch, double-tap, step). */
  onZoom: (z: ZoomPref) => void;
  view: View;
  quarter: number;
  /** Draw nothing (another viewport, such as present mode, is on top). */
  paused?: boolean;
  /** Show the small picture of the opening page until the real one is drawn. */
  previewOn?: boolean;
  present?: boolean;
  aspectGuess: number;
  onScale: (scale: number, fit: FitMode | null) => void;
  /** Height the pages need; the frame may shrink to it. */
  onNatural?: (h: number) => void;
  onDrawn: () => void;
  onPreview: (s: 'shown' | 'none') => void;
  onError: () => void;
  /** Outline this page for a moment (find jumped to it). `n` changes on every jump. */
  flash?: { page: number; n: number } | null;
  className?: string;
}

export const PageViewport = memo(forwardRef<ViewportApi, Props>(function PageViewport(props, ref) {
  const { f, doc, page, total, zoom, view, quarter, present, paused } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [sizes, setSizes] = useState<Array<[number, number]> | null>(null);
  const [win, setWin] = useState<[number, number]>([0, 0]);
  const [near, setNear] = useState<[number, number]>([0, 0]);
  const single = view === 'single';

  const guess = useMemo<[number, number]>(() => (props.aspectGuess >= 1 ? [540 * props.aspectGuess, 540] : [842 * props.aspectGuess, 842]), [props.aspectGuess]);
  const nat = (i: number): [number, number] => sizes?.[i] ?? sizes?.[0] ?? guess;

  // Track the room the pages have.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const read = () => setBox((b) => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Every page's size, in points, so pages of different shapes lay out right. Page 1 is enough to start.
  useEffect(() => {
    setSizes(null);
    if (!doc) return;
    let live = true;
    (async () => {
      const out: Array<[number, number]> = [];
      for (let i = 1; i <= doc.numPages && live; i += 40) {
        const ids = Array.from({ length: Math.min(40, doc.numPages - i + 1) }, (_, k) => i + k);
        const got = await Promise.all(
          ids.map(async (n) => {
            const pg = await doc.getPage(n);
            const v = pg.getViewport({ scale: 1 });
            pg.cleanup();
            return [v.width, v.height] as [number, number];
          }),
        );
        out.push(...got);
        if (live && (i === 1 || i + 40 > doc.numPages)) {
          const fill = out[0];
          setSizes(out.length >= doc.numPages ? out.slice() : [...out, ...Array.from({ length: doc.numPages - out.length }, () => fill)]);
        }
      }
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [doc]);

  const ref0 = turned(...nat(single ? Math.max(0, page - 1) : 0), quarter);
  const fit = resolveFit(zoom, ref0[0] / ref0[1]);
  const scale = box.w > 0 ? (fit ? fitScale(fit, box.w, box.h, ref0[0], ref0[1]) : clampZoom(zoom as number)) : 1;

  const count = single ? 1 : Math.max(1, total);
  const layout = useMemo(() => {
    const sizesCss = Array.from({ length: count }, (_, i) => {
      const [w, h] = turned(...nat(single ? Math.max(0, page - 1) : i), quarter);
      return [Math.max(1, Math.floor(w * scale)), Math.max(1, Math.floor(h * scale))] as const;
    });
    return buildLayout(sizesCss, box.w, box.h, single);
    // `nat` reads `sizes` and `guess`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, single, single ? page : 0, quarter, scale, box.w, box.h, sizes, guess]);

  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const boxRef = useRef(box);
  boxRef.current = box;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const viewRef = useRef({ single, page, total });
  viewRef.current = { single, page, total };
  const presentRef = useRef(!!present);
  presentRef.current = !!present;
  const scrollRef = useRef<Pt>({ x: 0, y: 0 });
  const lastPage = useRef(page);
  const jumpedAt = useRef(0);
  const anchorRef = useRef<Pt | null>(null);
  const raf = useRef(0);
  const prev = useRef({ scale: 0, view, quarter, fit: fit as FitMode | null, w: 0, h: 0, layout });
  const onPageRef = useRef(props.onPage);
  onPageRef.current = props.onPage;
  const onZoomRef = useRef(props.onZoom);
  onZoomRef.current = props.onZoom;

  const reportWin = useCallback(() => {
    const { single: one } = viewRef.current;
    const l = layoutRef.current;
    const b = boxRef.current;
    // `win` gets a page-shaped card (no canvas) well ahead of the screen; `near` is what is drawn.
    const w: [number, number] = one ? [0, 0] : visibleRange(l, scrollRef.current.y, b.h, b.h * 1.5, b.h * 1.5, 40);
    const n: [number, number] = one ? [0, 0] : visibleRange(l, scrollRef.current.y, b.h, b.h * 0.5, b.h * 0.5, 4);
    setWin((o) => (o[0] === w[0] && o[1] === w[1] ? o : w));
    setNear((o) => (o[0] === n[0] && o[1] === n[1] ? o : n));
  }, []);

  const scrollToPage = useCallback((p: number) => {
    const el = scroller.current;
    if (!el) return;
    const l = layoutRef.current;
    const { single: one } = viewRef.current;
    const i = one ? 0 : clamp(p - 1, 0, l.tops.length - 1);
    el.scrollTop = one ? 0 : Math.max(0, (l.tops[i] ?? PAD) - GAP);
    el.scrollLeft = Math.max(0, (l.contentW - boxRef.current.w) / 2);
    scrollRef.current = { x: el.scrollLeft, y: el.scrollTop };
    jumpedAt.current = performance.now();
  }, []);

  // A page asked for from outside (page box, keys, strip, placements): bring it into view.
  useLayoutEffect(() => {
    if (!box.w) return;
    if (page !== lastPage.current) {
      lastPage.current = page;
      scrollToPage(page);
      reportWin();
    }
  }, [page, box.w, scrollToPage, reportWin]);

  // Keep the reading position when the scale, the shape or the mode changes.
  useLayoutEffect(() => {
    const el = scroller.current;
    const pv = prev.current;
    if (!el || !box.w) return;
    const structural = pv.view !== view || pv.quarter !== quarter || pv.fit !== fit || pv.scale === 0;
    const moved = pv.scale !== scale || pv.w !== box.w || pv.h !== box.h || pv.layout !== layout;
    if (fit !== null || structural) {
      if (structural || moved) scrollToPage(lastPage.current);
    } else if (pv.scale !== scale) {
      const a = anchorRef.current ?? { x: box.w / 2, y: box.h / 2 };
      const to = zoomAround(scrollRef.current, a, pv.scale, scale);
      el.scrollLeft = to.x;
      el.scrollTop = to.y;
      scrollRef.current = { x: el.scrollLeft, y: el.scrollTop };
    }
    anchorRef.current = null;
    prev.current = { scale, view, quarter, fit, w: box.w, h: box.h, layout };
    props.onScale(scale, fit);
    props.onNatural?.(layout.naturalH);
    reportWin();
    // `props.onScale` is stable enough for a report; it is called when these change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale, view, quarter, fit, box.w, box.h, layout, scrollToPage, reportWin]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    scrollRef.current = { x: el.scrollLeft, y: el.scrollTop };
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      reportWin();
      const v = viewRef.current;
      if (v.single || performance.now() - jumpedAt.current < 150) return;
      const l = layoutRef.current;
      const p = pageAt(l, scrollRef.current.y + boxRef.current.h / 2) + 1;
      if (p !== lastPage.current && p >= 1 && p <= v.total) {
        lastPage.current = p;
        onPageRef.current(p);
      }
    });
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const zoomTo = useCallback((s: number, anchor: Pt | null) => {
    const next = Math.round(clampZoom(s) * 1000) / 1000;
    if (Math.abs(next - scaleRef.current) < 0.0005) return;
    anchorRef.current = anchor;
    scaleRef.current = next;
    onZoomRef.current(next);
  }, []);

  useImperativeHandle(ref, () => ({ step: (dir) => zoomTo(stepZoom(scaleRef.current, dir), null) }), [zoomTo]);

  // Ctrl + wheel (a trackpad pinch arrives the same way) and two-finger pinch. Both need handlers that
  // can cancel the browser's own page zoom, which React's passive listeners cannot, so they are native.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const at = (cx: number, cy: number): Pt => {
      const r = el.getBoundingClientRect();
      return { x: cx - r.left, y: cy - r.top };
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || presentRef.current) return;
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      zoomTo(scaleRef.current * Math.exp(-clamp(dy, -120, 120) * 0.0025), at(e.clientX, e.clientY));
    };
    let pinch: { d0: number; s0: number } | null = null;
    let tap: { t: number; x: number; y: number; moved: boolean } | null = null;
    let lastTap: { t: number; x: number; y: number } | null = null;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
    const mid = (t: TouchList) => at((t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);
    const onStart = (e: TouchEvent) => {
      if (presentRef.current) return;
      if (e.touches.length === 2) {
        pinch = { d0: dist(e.touches), s0: scaleRef.current };
        tap = null;
        lastTap = null;
        e.preventDefault();
      } else if (e.touches.length === 1) tap = { t: performance.now(), x: e.touches[0].clientX, y: e.touches[0].clientY, moved: false };
    };
    const onMove = (e: TouchEvent) => {
      if (presentRef.current) return;
      if (pinch && e.touches.length === 2) {
        e.preventDefault();
        zoomTo(pinch.s0 * (dist(e.touches) / pinch.d0), mid(e.touches));
      } else if (tap && e.touches.length === 1 && Math.hypot(e.touches[0].clientX - tap.x, e.touches[0].clientY - tap.y) > 10) tap.moved = true;
    };
    const onEnd = (e: TouchEvent) => {
      if (presentRef.current) return;
      if (pinch) {
        if (e.touches.length < 2) pinch = null;
        return;
      }
      if (!tap || tap.moved || e.touches.length > 0 || performance.now() - tap.t > 300) {
        tap = null;
        return;
      }
      const now = performance.now();
      const here = { t: now, x: tap.x, y: tap.y };
      tap = null;
      if (lastTap && now - lastTap.t < 320 && Math.hypot(here.x - lastTap.x, here.y - lastTap.y) < 32) {
        lastTap = null;
        e.preventDefault();
        // Double-tap: from a fit mode, zoom in where you tapped; from a zoom, back to the whole page.
        if (resolveFitNow()) zoomTo(scaleRef.current * 2.5, at(here.x, here.y));
        else onZoomRef.current('page');
      } else lastTap = here;
    };
    const resolveFitNow = () => fitRef.current !== null;
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onStart, { passive: false });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: false });
    el.addEventListener('touchcancel', onEnd, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [zoomTo]);
  const fitRef = useRef(fit);
  fitRef.current = fit;

  const budget = pagePixelBudget(near[1] - near[0] + 1);
  const firstPage = useRef(page);
  useEffect(() => {
    firstPage.current = page;
    // The picture shown while a file opens belongs to the page it opened on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.id]);

  const slots = [];
  if (!paused && box.w > 0) {
    const [a, b] = single ? [0, 0] : win;
    const ratio = canvasPixelRatio(4);
    for (let i = a; i <= b && i < layout.tops.length; i++) {
      const pageNo = single ? page : i + 1;
      const plan = renderPlan(layout.widths[i], layout.heights[i], ratio, budget);
      slots.push(
        <PageSlot
          key={single ? 'single' : pageNo}
          doc={doc}
          fileId={f.id}
          title={f.title}
          pageNo={pageNo}
          quarter={quarter}
          w={layout.widths[i]}
          h={layout.heights[i]}
          left={Math.round((layout.contentW - layout.widths[i]) / 2)}
          top={layout.tops[i]}
          planW={plan.w}
          planH={plan.h}
          draw={single || (i >= near[0] && i <= near[1])}
          previewOk={props.previewOn !== false && pageNo === firstPage.current && !isLocalId(f.id)}
          onPreview={props.onPreview}
          onDrawn={props.onDrawn}
          onError={props.onError}
          lit={props.flash?.page === pageNo}
        />,
      );
    }
  }

  return (
    <div
      ref={scroller}
      onScroll={onScroll}
      tabIndex={-1}
      data-reader-viewport=""
      style={{ touchAction: 'pan-x pan-y' }}
      className={clsx('overflow-auto [scrollbar-gutter:stable] outline-none', props.className)}
    >
      <div className="relative" style={{ width: layout.contentW, height: layout.contentH }}>
        {slots}
      </div>
    </div>
  );
}));

interface SlotProps {
  doc: Doc | null;
  fileId: string;
  title: string;
  pageNo: number;
  quarter: number;
  w: number;
  h: number;
  left: number;
  top: number;
  /** The bitmap's size, in real pixels. */
  planW: number;
  planH: number;
  /** False for a card waiting off screen: no canvas is held for it. */
  draw: boolean;
  previewOk: boolean;
  onPreview: (s: 'shown' | 'none') => void;
  onDrawn: () => void;
  onError: () => void;
  lit?: boolean;
}

/** One page: a canvas drawn at the size the page is shown at, redrawn when that size has changed for good. */
const PageSlot = memo(function PageSlot(p: SlotProps) {
  const host = useRef<HTMLDivElement>(null);
  const have = useRef({ w: 0, quarter: -1, page: -1 });
  const [drawn, setDrawn] = useState(false);
  const { doc, pageNo, quarter, planW, planH, onDrawn, onError } = p;

  useEffect(() => {
    if (p.draw) return;
    // Off screen: give the bitmap back, keep the card.
    host.current?.querySelectorAll('canvas').forEach((c) => {
      c.width = 0;
      c.height = 0;
    });
    host.current?.replaceChildren();
    have.current = { w: 0, quarter: -1, page: -1 };
    setDrawn(false);
  }, [p.draw]);

  useEffect(() => {
    if (!doc || !p.draw) return;
    const had = have.current;
    const samePage = had.page === pageNo && had.quarter === quarter;
    if (samePage && !needsRedraw(had.w, planW)) return;
    // A turned page would show the old picture sideways while it waits; clear it at once.
    if (had.page === pageNo && had.quarter !== quarter) host.current?.replaceChildren();
    let live = true;
    let task: { cancel: () => void } | null = null;
    const timer = setTimeout(
      async () => {
        try {
          const pg = await doc.getPage(pageNo);
          if (!live) return;
          const rotation = (pg.rotate + quarter * 90) % 360;
          const base = pg.getViewport({ scale: 1, rotation });
          const vp = pg.getViewport({ scale: planW / base.width, rotation });
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(vp.width));
          c.height = Math.max(1, Math.round(vp.height));
          c.style.cssText = 'display:block;width:100%;height:100%';
          c.setAttribute('role', 'img');
          c.setAttribute('aria-label', `Page ${pageNo} of ${p.title}`);
          const t = pg.render({ canvas: c, viewport: vp });
          task = t;
          await t.promise;
          if (!live) return;
          host.current?.replaceChildren(c);
          have.current = { w: c.width, quarter, page: pageNo };
          setDrawn(true);
          onDrawn();
          pg.cleanup();
        } catch (err) {
          if (!live || (err as { name?: string } | null)?.name === 'RenderingCancelledException') return;
          onError();
        }
      },
      samePage ? 140 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
      task?.cancel();
    };
    // `planW` stands for the size; `p.title` only labels.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, pageNo, quarter, planW, planH, onDrawn, onError, p.draw]);

  // A page that scrolls away gives its bitmap back at once; some browsers keep canvas memory until collected.
  useEffect(() => {
    const el = host.current;
    return () => {
      el?.querySelectorAll('canvas').forEach((c) => {
        c.width = 0;
        c.height = 0;
      });
    };
  }, []);

  return (
    <div
      className={clsx('absolute overflow-hidden rounded-[4px] bg-white shadow-[0_12px_40px_oklch(0_0_0/0.5)]', p.lit && 'ring-2 ring-ink ring-offset-2 ring-offset-sheet')}
      style={{ left: p.left, top: p.top, width: p.w, height: p.h }}
      data-page-slot={p.pageNo}
    >
      {!drawn && p.previewOk && (
        <img
          src={previewUrl(p.fileId, pageNo)}
          alt=""
          aria-hidden="true"
          decoding="async"
          {...{ fetchpriority: 'high' }}
          onLoad={() => p.onPreview('shown')}
          onError={() => p.onPreview('none')}
          className="absolute inset-0 h-full w-full"
        />
      )}
      {!drawn && !(p.previewOk && p.draw) && (
        <span className="absolute inset-0 grid place-items-center font-mono text-[13px] text-neutral-400" aria-hidden="true">
          {pageNo}
        </span>
      )}
      <div ref={host} className="absolute inset-0" />
    </div>
  );
});

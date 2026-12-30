import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getStroke } from 'perfect-freehand';
import type { Doc } from '../../PdfPage';
import { RIcon } from '../../reader-icons';
import type { Focus, Pt } from '../explain-core';
import type { Rect } from '../geometry';
import type { PageItem } from '../page-items';
import { readItems, type DocLike } from '../explain-source';
import { INK, INK_MORE, outlineD } from '../ink/render';
import { penWidth } from '../ink/plan';
import { box as boxStroke } from '../ink/strokes';
import { hash, rng } from '../ink/rand';
import { CHIPS } from './demo-focus';
import { MIN_LOOP_PX, askSpot, catchLoop, caughtText, strokeLength, toPage, toScreen, units, unitsPolygon, type Unit } from './lasso-geom';

/**
 * Lasso-to-ask: the student loops part of a page with a pen, a finger or the mouse, and asks about just that. The loop
 * is drawn in the tutor's own pen ink and stays while the answer plays. On release a small ask box sits beside the
 * loop: four suggested questions and a free one. A loop round no words says so and asks nothing.
 *
 * Ways in: the Lasso button (or L) turns the page into a drawing surface; on a touch screen a long press on the page
 * starts a loop at once, no button needed. The keyboard path: with the surface focused, Up and Down walk the page's
 * lines (a figure's labels count as one stop), Shift adds lines, Enter asks about them. Escape closes the ask box,
 * then the lasso.
 *
 * Everything sits inside the reader's page area (the viewport's parent). The ink layer takes no pointer events; the
 * surface takes them only while the lasso is on.
 */

export interface KeptLoop {
  page: number;
  /** Page coordinates (0..1, the page's own orientation), with pressure. */
  pts: [number, number, number][];
}
export interface AskRequest {
  page: number;
  focus: Focus;
  loop: KeptLoop;
}

export interface LassoLayerProps {
  stage: HTMLElement;
  doc: Doc | null;
  page: number;
  quarter: number;
  /** The Lasso button is on: the page is a drawing surface. */
  active: boolean;
  onActive: (on: boolean) => void;
  onAsk: (a: AskRequest) => void;
  /** The loop an open explanation is about: it stays drawn. */
  kept: KeptLoop | null;
  /** Long press to loop, on touch screens. */
  touch: boolean;
}

type Asking = { page: number; polygon: Pt[]; caught: PageItem[]; loop: KeptLoop; back: HTMLElement | null };
type Note = { text: string; loop: KeptLoop | null };

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const moreContrast = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-contrast: more)').matches;
const LONG_PRESS_MS = 450;
const SLOP = 10;
const ASK_W = 352;
const SHADOW = '0 8px 24px oklch(0 0 0 / 0.4)';
/** A small fountain-pen nib as the cursor, tip at the bottom left. */
const NIB_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M3 21l2.2-6.6L16.5 3.1a2.2 2.2 0 0 1 3.1 0l1.3 1.3a2.2 2.2 0 0 1 0 3.1L9.6 18.8z" fill="#fff" stroke="#1d2a4d" stroke-width="1.4" stroke-linejoin="round"/><path d="M3 21l3.4-1.1" stroke="#1d2a4d" stroke-width="1.4"/></svg>',
)}") 3 21, crosshair`;

const rel = (r: DOMRect, o: DOMRect): Rect => ({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height });

/** What the ask box quotes: the words, or for a figure's scattered labels, says it is a figure. */
function quoteOf(caught: readonly PageItem[]): string {
  const labels = caught.filter((i) => i.str.trim().length <= 3);
  if (caught.length >= 3 && labels.length === caught.length) return `A figure labelled ${[...new Set(labels.map((i) => i.str.trim()))].join(', ')}`;
  return caughtText(caught, 160);
}

/** The part of `host` on screen, in its own pixels: under anything fixed over the foot of the window (a tab bar). */
function visiblePart(host: HTMLElement): Rect {
  const o = host.getBoundingClientRect();
  let bottom = window.innerHeight;
  for (let el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight - 2) as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
    if (host.contains(el)) break;
    if (getComputedStyle(el).position === 'fixed') {
      bottom = Math.min(bottom, el.getBoundingClientRect().top);
      break;
    }
  }
  const top = Math.max(0, -o.top);
  const bot = Math.min(o.height, bottom - o.top);
  return { x: 0, y: Math.round(top), w: Math.round(o.width), h: Math.round(Math.max(0, bot - top)) };
}

/** Every page card on screen, in the host's pixels. */
function slotsOf(host: HTMLElement): Map<number, Rect> {
  const o = host.getBoundingClientRect();
  const m = new Map<number, Rect>();
  host.querySelectorAll<HTMLElement>('[data-page-slot]').forEach((el) => m.set(Number(el.dataset.pageSlot), rel(el.getBoundingClientRect(), o)));
  return m;
}

function strokeD(pts: number[][], size: number, pen: boolean, done: boolean): string {
  if (pts.length < 2) return '';
  return outlineD(getStroke(pts, { size, thinning: 0.45, smoothing: 0.6, streamline: 0.3, simulatePressure: !pen, start: { cap: true, taper: size * 2 }, end: { cap: true, taper: done ? size * 2 : 0 }, last: done }));
}

export const LassoLayer = memo(function LassoLayer({ stage, doc, page, quarter, active, onActive, onAsk, kept, touch }: LassoLayerProps) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [rects, setRects] = useState<Map<number, Rect>>(new Map());
  const [hostSize, setHostSize] = useState({ w: 0, h: 0 });
  // The part of the page area on screen (a phone scrolls the whole page, and a tab bar sits over its foot).
  const [seen, setSeen] = useState<Rect>({ x: 0, y: 0, w: 0, h: 0 });
  const [asking, setAsking] = useState<Asking | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [fading, setFading] = useState(false);
  const [say, setSay] = useState('');
  const [question, setQuestion] = useState('');
  const [unitsOf, setUnitsOf] = useState<{ page: number; us: Unit[] } | null>(null);
  const [cursor, setCursor] = useState(-1);
  const [anchor, setAnchor] = useState(-1);
  const [kb, setKb] = useState(false);
  const [askBox, setAskBox] = useState({ w: ASK_W, h: 236 });
  const [more] = useState(moreContrast);
  const ink = more ? INK_MORE : INK;
  const surface = useRef<HTMLDivElement>(null);
  const draftPath = useRef<SVGPathElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const draft = useRef<{ pts: number[][]; pen: boolean; id: number } | null>(null);
  const itemCache = useRef(new Map<number, Promise<PageItem[]>>());
  const ids = { title: useId(), quote: useId(), hint: useId() };

  // The reader's page area: the viewport's parent, which is positioned and clips like the page does.
  useEffect(() => {
    setHost((stage.querySelector('[data-reader-viewport]')?.parentElement as HTMLElement | null) ?? null);
  }, [stage]);
  useEffect(() => {
    itemCache.current.clear();
  }, [doc]);

  const itemsFor = useCallback(
    (p: number): Promise<PageItem[]> => {
      if (!doc) return Promise.resolve([]);
      let got = itemCache.current.get(p);
      if (!got) {
        got = readItems(doc as unknown as DocLike, p).catch(() => [] as PageItem[]);
        itemCache.current.set(p, got);
      }
      return got;
    },
    [doc],
  );

  // Follow the page cards while anything of ours is on them (zoom, scroll, rotate and resize all move them).
  const showing = active || !!asking || !!kept || !!note;
  useEffect(() => {
    if (!host || !showing) return;
    let raf = 0;
    let last = '';
    const tick = () => {
      const m = slotsOf(host);
      const v = visiblePart(host);
      const key = JSON.stringify([...m].map(([p, r]) => [p, Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h)])) + host.clientWidth + 'x' + host.clientHeight + JSON.stringify(v);
      if (key !== last) {
        last = key;
        setRects(m);
        setHostSize({ w: host.clientWidth, h: host.clientHeight });
        setSeen(v);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [host, showing]);

  // The keyboard's stops for this page, read once the lasso is on.
  useEffect(() => {
    if (!active) return;
    let live = true;
    void itemsFor(page).then((its) => live && setUnitsOf({ page, us: units(its) }));
    return () => {
      live = false;
    };
  }, [active, page, itemsFor]);
  useEffect(() => {
    setCursor(-1);
    setAnchor(-1);
    setKb(false);
  }, [page, active]);

  // Turned on: the surface takes focus, so the keyboard path works at once (a mouse user sees no ring).
  useEffect(() => {
    if (active && !asking) requestAnimationFrame(() => surface.current?.focus({ preventScroll: true }));
  }, [active, asking]);

  // A gentle note fades after a few seconds, and its loop with it.
  useEffect(() => {
    if (!note) return;
    setFading(false);
    const a = window.setTimeout(() => setFading(true), 2600);
    const b = window.setTimeout(() => setNote(null), 2600 + (reduced() ? 0 : 400));
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [note]);

  const pw = penWidth(rects.get(page)?.w ?? 600) * 1.5;

  // ---- Drawing a loop (pointer, or a long press on touch).
  const drawDraft = useCallback(() => {
    const d = draft.current;
    if (!draftPath.current) return;
    draftPath.current.setAttribute('d', d ? strokeD(d.pts, pw, d.pen, false) : '');
  }, [pw]);

  const finish = useCallback(
    async (pts: number[][], pen: boolean) => {
      draft.current = null;
      const back = document.activeElement as HTMLElement | null;
      const px = pts.map(([x, y]) => ({ x, y }));
      if (strokeLength(px) < MIN_LOOP_PX || !host) {
        drawDraft();
        return;
      }
      // The page the loop is on: the card holding most of its points.
      const m = slotsOf(host);
      let best: [number, Rect] | null = null;
      let bestN = 0;
      for (const [p, r] of m) {
        const n = px.filter((q) => q.x >= r.x && q.x <= r.x + r.w && q.y >= r.y && q.y <= r.y + r.h).length;
        if (n > bestN) {
          bestN = n;
          best = [p, r];
        }
      }
      if (!best) {
        drawDraft();
        setNote({ text: 'Draw the loop on the page itself.', loop: null });
        setSay('Draw the loop on the page itself.');
        return;
      }
      const [p, r] = best;
      const loop: KeptLoop = { page: p, pts: pts.map(([x, y, pr]) => {
        const q = toPage({ x, y }, r, quarter);
        return [q.x, q.y, pen ? pr : 0.5];
      }) };
      drawDraft();
      const items = await itemsFor(p);
      const c = catchLoop(loop.pts.map(([x, y]) => ({ x, y })), items);
      if (c.tiny || !c.items.length) {
        const text = c.tiny
          ? 'That loop is very small. Draw it round the words you mean.'
          : items.length
            ? 'Nothing to read inside that loop. Loop some words, or a figure with its labels.'
            : 'This page has no text the tutor can read, so there is nothing to ask about here yet.';
        setNote({ text, loop });
        setSay(text);
        return;
      }
      setNote(null);
      setQuestion('');
      setAsking({ page: p, polygon: c.polygon, caught: c.items, loop, back });
      setSay(`Loop drawn round ${c.items.length === 1 ? 'one line' : `${c.items.length} pieces of text`}. Ask about it.`);
    },
    [host, quarter, itemsFor, drawDraft],
  );

  const point = (e: { clientX: number; clientY: number; pressure?: number }): number[] => {
    const o = host!.getBoundingClientRect();
    return [e.clientX - o.left, e.clientY - o.top, e.pressure && e.pressure > 0 ? e.pressure : 0.5];
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!host || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setAsking(null);
    setNote(null);
    setKb(false);
    draft.current = { pts: [point(e)], pen: e.pointerType === 'pen', id: e.pointerId };
    drawDraft();
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = draft.current;
    if (!d || d.id !== e.pointerId) return;
    const evs = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const c of evs.length ? evs : [e.nativeEvent]) d.pts.push(point(c));
    drawDraft();
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = draft.current;
    if (!d || d.id !== e.pointerId) return;
    void finish(d.pts, d.pen);
  };
  // The mouse wheel still scrolls the page under the surface.
  const onWheel = (e: React.WheelEvent) => {
    host?.querySelector<HTMLElement>('[data-reader-viewport]')?.scrollBy({ left: e.deltaX, top: e.deltaY });
  };

  // Touch: a long press on the page starts a loop without the button. The first move after it is kept from scrolling.
  useEffect(() => {
    if (!host || !touch || active) return;
    let timer = 0;
    let start: { x: number; y: number } | null = null;
    let on = false;
    const clear = () => {
      window.clearTimeout(timer);
      start = null;
      on = false;
    };
    const down = (e: TouchEvent) => {
      const t = e.target as Element | null;
      if (e.touches.length !== 1 || !t?.closest('[data-page-slot]') || t.closest('button, a, input, [role=dialog]')) return clear();
      const tt = e.touches[0];
      start = { x: tt.clientX, y: tt.clientY };
      timer = window.setTimeout(() => {
        if (!start) return;
        on = true;
        navigator.vibrate?.(8);
        setAsking(null);
        setNote(null);
        draft.current = { pts: [point({ clientX: start.x, clientY: start.y })], pen: false, id: -1 };
        drawDraft();
        void itemsFor(page);
      }, LONG_PRESS_MS);
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const tt = e.touches[0];
      if (!on) {
        if (Math.hypot(tt.clientX - start.x, tt.clientY - start.y) > SLOP) clear();
        return;
      }
      e.preventDefault();
      draft.current?.pts.push(point({ clientX: tt.clientX, clientY: tt.clientY }));
      drawDraft();
    };
    const up = () => {
      const d = draft.current;
      const was = on;
      clear();
      if (was && d) void finish(d.pts, false);
    };
    const menu = (e: Event) => {
      if (on || start) e.preventDefault();
    };
    const callout = host.style.getPropertyValue('-webkit-touch-callout');
    host.style.setProperty('-webkit-touch-callout', 'none');
    host.addEventListener('touchstart', down, { passive: true });
    host.addEventListener('touchmove', move, { passive: false });
    host.addEventListener('touchend', up);
    host.addEventListener('touchcancel', up);
    host.addEventListener('contextmenu', menu);
    return () => {
      clear();
      host.style.setProperty('-webkit-touch-callout', callout);
      host.removeEventListener('touchstart', down);
      host.removeEventListener('touchmove', move);
      host.removeEventListener('touchend', up);
      host.removeEventListener('touchcancel', up);
      host.removeEventListener('contextmenu', menu);
    };
    // point() reads the host only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, touch, active, page, finish, drawDraft, itemsFor]);

  // ---- The keyboard path.
  const us = unitsOf?.page === page ? unitsOf.us : [];
  const lo = Math.min(cursor, anchor);
  const hi = Math.max(cursor, anchor);
  const picked = kb && cursor >= 0 && us.length ? us.slice(Math.max(0, lo), hi + 1) : [];

  const askPicked = useCallback(async () => {
    if (!picked.length) return;
    const polygon = unitsPolygon(picked);
    const items = await itemsFor(page);
    const want = new Set(picked.flatMap((u) => u.ids));
    const caught = items.filter((i) => want.has(i.id));
    const r = rects.get(page);
    // The loop drawn round the chosen lines, in the same hand as a drawn one.
    const [x0, y0] = [polygon[0].x, polygon[0].y];
    const [x1, y1] = [polygon[2].x, polygon[2].y];
    const w = r?.w ?? 600;
    const h = r?.h ?? 800;
    const g = boxStroke({ x: x0 * w, y: y0 * h, w: (x1 - x0) * w, h: (y1 - y0) * h }, rng(hash(`kb:${page}:${[...want].join(',')}`)), 2)[0];
    const loop: KeptLoop = { page, pts: g.pts.map(([x, y]) => [x / w, y / h, 0.5]) };
    setQuestion('');
    setAsking({ page, polygon, caught, loop, back: surface.current });
    setSay(`Asking about ${picked.length === 1 ? 'one line' : `${picked.length} lines`}.`);
  }, [picked, page, itemsFor, rects]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (k === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onActive(false);
      return;
    }
    if (!us.length) return;
    let c = cursor;
    if (k === 'ArrowDown') c = cursor < 0 ? firstVisible() : Math.min(us.length - 1, cursor + 1);
    else if (k === 'ArrowUp') c = cursor < 0 ? firstVisible() : Math.max(0, cursor - 1);
    else if (k === 'Home') c = 0;
    else if (k === 'End') c = us.length - 1;
    else if ((k === 'Enter' || k === ' ') && picked.length) {
      e.preventDefault();
      e.stopPropagation();
      void askPicked();
      return;
    } else return;
    e.preventDefault();
    e.stopPropagation();
    setKb(true);
    setCursor(c);
    const a = e.shiftKey && cursor >= 0 ? (anchor < 0 ? cursor : anchor) : c;
    setAnchor(a);
    const u = us[c];
    const n = Math.abs(c - a) + 1;
    setSay(`${u.figure ? 'Figure labels' : `Line ${c + 1} of ${us.length}`}: ${u.text.slice(0, 90)}.${n > 1 ? ` ${n} lines chosen.` : ''} Enter to ask.`);
    scrollIntoSight(u);
  };

  const firstVisible = () => {
    const r = rects.get(page);
    if (!r) return 0;
    const i = us.findIndex((u) => toScreen({ x: u.box[0], y: u.box[1] + u.box[3] }, r, quarter).y > 8);
    return Math.max(0, i);
  };
  const scrollIntoSight = (u: Unit) => {
    const r = rects.get(page);
    const vp = host?.querySelector<HTMLElement>('[data-reader-viewport]');
    if (!r || !vp || !host) return;
    const a = toScreen({ x: u.box[0], y: u.box[1] }, r, quarter);
    const b = toScreen({ x: u.box[0] + u.box[2], y: u.box[1] + u.box[3] }, r, quarter);
    const top = Math.min(a.y, b.y);
    const bottom = Math.max(a.y, b.y);
    if (top < 56 || bottom > host.clientHeight - 24) vp.scrollBy({ top: top - host.clientHeight / 3, behavior: reduced() ? 'auto' : 'smooth' });
  };

  // ---- Asking.
  const cancelAsk = useCallback(() => {
    const back = asking?.back;
    setAsking(null);
    setSay('Cancelled.');
    requestAnimationFrame(() => (active ? surface.current : back)?.focus({ preventScroll: true }));
  }, [asking, active]);

  const submit = (q: string) => {
    const a = asking;
    const text = q.trim();
    if (!a || !text) return;
    setAsking(null);
    onAsk({ page: a.page, loop: a.loop, focus: { polygon: a.polygon, items: a.caught.map((i) => i.id), text: caughtText(a.caught), question: text.slice(0, 300) } });
    onActive(false);
  };

  // The ask box opens on its first suggestion; its size is measured for placing it.
  useEffect(() => {
    if (!asking) return;
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>('[data-lasso-chip]')?.focus({ preventScroll: true }));
  }, [asking]);
  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const s = { w: el.offsetWidth, h: el.offsetHeight };
    if (s.w !== askBox.w || s.h !== askBox.h) setAskBox(s);
  });

  // ---- What is drawn.
  const loopD = (l: KeptLoop | null, done = true): { d: string; box: Rect } | null => {
    const r = l && rects.get(l.page);
    if (!l || !r) return null;
    const pts = l.pts.map(([x, y, pr]) => {
      const s = toScreen({ x, y }, r, quarter);
      return [s.x, s.y, pr];
    });
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    return { d: strokeD(pts, penWidth(r.w) * 1.5, false, done), box };
  };
  const pending = loopD(asking?.loop ?? null);
  const keptD = asking ? null : loopD(kept);
  const failed = loopD(note?.loop ?? null);

  // The keyboard's cursor (a thin pen rectangle) and its chosen lines (a ring, in the pen's hand).
  const kbMarks = useMemo(() => {
    const r = rects.get(page);
    if (!kb || !r || cursor < 0 || !us[cursor] || asking) return null;
    const box = (u: Unit): Rect => {
      const a = toScreen({ x: u.box[0], y: u.box[1] }, r, quarter);
      const b = toScreen({ x: u.box[0] + u.box[2], y: u.box[1] + u.box[3] }, r, quarter);
      return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
    };
    const cur = box(us[cursor]);
    const sel = us.slice(Math.max(0, lo), hi + 1).map(box);
    const x0 = Math.min(...sel.map((s) => s.x));
    const y0 = Math.min(...sel.map((s) => s.y));
    const x1 = Math.max(...sel.map((s) => s.x + s.w));
    const y1 = Math.max(...sel.map((s) => s.y + s.h));
    const g = boxStroke({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, rng(hash(`kb:${lo}:${hi}`)), 5)[0];
    return { cur, ring: strokeD(g.pts.map(([x, y]) => [x, y, 0.5]), penWidth(r.w) * 1.5, false, true) };
  }, [kb, rects, page, cursor, us, asking, lo, hi, quarter]);

  if (!host) return null;

  const room = seen.h >= askBox.h + 16 ? seen : { x: 0, y: 0, w: hostSize.w || host.clientWidth, h: hostSize.h || host.clientHeight };
  const spot = pending ? askSpot(pending.box, askBox, room) : null;
  const quote = asking ? quoteOf(asking.caught) : '';

  return createPortal(
    <>
      <svg aria-hidden="true" data-lasso-ink="" width="100%" height="100%" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 13, overflow: 'hidden' }}>
        {keptD && <path d={keptD.d} fill={ink.pen} opacity={0.75} />}
        {pending && <path d={pending.d} fill={ink.pen} />}
        {failed && <path d={failed.d} fill={ink.pen} style={{ opacity: fading ? 0 : 0.55, transition: reduced() ? 'none' : 'opacity 400ms ease-out' }} />}
        {kbMarks && (
          <>
            <rect x={kbMarks.cur.x - 4} y={kbMarks.cur.y - 3} width={kbMarks.cur.w + 8} height={kbMarks.cur.h + 6} rx={4} fill="none" stroke={ink.pen} strokeWidth={1.5} strokeDasharray="4 3" />
            <path d={kbMarks.ring} fill={ink.pen} />
          </>
        )}
        <path ref={draftPath} fill={ink.pen} />
      </svg>

      {active && (
        <div
          ref={surface}
          tabIndex={0}
          role="application"
          aria-label="Loop part of the page to ask about it"
          aria-describedby={ids.hint}
          data-lasso=""
          data-lasso-active=""
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
          onKeyDown={onKey}
          className="outline-none"
          style={{ position: 'absolute', inset: 0, zIndex: 17, touchAction: 'none', cursor: NIB_CURSOR, boxShadow: `inset 0 0 0 2px ${ink.pen}`, borderRadius: 'inherit' }}
        />
      )}

      {active && !asking && (
        <div data-lasso="" className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3" style={{ zIndex: 18 }}>
          <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-rule bg-sheet py-1.5 pl-3.5 pr-1.5" style={{ boxShadow: SHADOW }}>
            <p id={ids.hint} className="min-w-0 text-[13px] leading-snug text-ink">
              {picked.length ? (
                <>
                  {picked.length === 1 ? '1 line chosen' : `${picked.length} lines chosen`}
                  <span className="text-ink-3"> · Shift + arrows for more</span>
                </>
              ) : (
                <>
                  Loop what you want to ask about
                  <span className="text-ink-3 max-sm:hidden"> · or pick lines with the arrow keys · Esc to stop</span>
                </>
              )}
            </p>
            {picked.length > 0 && (
              <button type="button" className="btn btn-primary shrink-0" style={{ minHeight: 32, padding: '0 12px' }} onClick={() => void askPicked()} data-lasso-ask-selection="">
                Ask about selection
              </button>
            )}
            <button type="button" onClick={() => onActive(false)} aria-label="Stop looping" title="Stop looping (Esc)" className="hit grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-2 hoverable:text-ink">
              <RIcon name="close" size={14} />
            </button>
          </div>
        </div>
      )}

      {asking && spot && (
        <div
          ref={dialog}
          role="dialog"
          aria-labelledby={ids.title}
          aria-describedby={ids.quote}
          data-lasso=""
          data-lasso-active=""
          data-lasso-ask=""
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              cancelAsk();
            }
          }}
          className="anim-appear absolute flex flex-col gap-2.5 rounded-[18px] border border-rule bg-sheet p-3"
          style={{ boxShadow: '0 14px 36px oklch(0 0 0 / 0.5)', left: spot.x, top: spot.y, width: Math.min(ASK_W, (hostSize.w || host.clientWidth) - 16), zIndex: 18 }}
        >
          <div className="flex items-center gap-2">
            <h2 id={ids.title} className="min-w-0 flex-1 text-[14px] font-semibold text-ink">
              Ask about this part
            </h2>
            <button type="button" onClick={cancelAsk} aria-label="Cancel" title="Cancel (Esc)" className="hit grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-2 hoverable:text-ink">
              <RIcon name="close" size={14} />
            </button>
          </div>
          <p id={ids.quote} className="m-0 line-clamp-2 text-[13px] leading-snug text-ink-2" style={{ borderLeft: `2px solid ${ink.pen}`, paddingLeft: 9 }}>
            <span className="sr-only">You looped: </span>
            {quote}
          </p>
          <div role="group" aria-label="Suggested questions" className="flex flex-wrap gap-1.5">
            {CHIPS.map((c, i) => (
              <button
                key={c}
                type="button"
                data-lasso-chip={i === 0 ? '' : undefined}
                onClick={() => submit(c)}
                className="hit rounded-full border border-rule text-[13px] text-ink hoverable:border-ink-3"
                style={{ minHeight: 34, padding: '0 11px' }}
              >
                {c}
              </button>
            ))}
          </div>
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              submit(question);
            }}
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value.slice(0, 300))}
              placeholder="Or ask your own"
              aria-label="Your question about this part"
              className="h-10 min-w-0 flex-1 rounded-ctl border border-rule bg-paper px-3 text-[13px] text-ink outline-none focus:border-ink-2"
            />
            <button type="submit" className="btn btn-primary" disabled={!question.trim()}>
              Ask
            </button>
          </form>
        </div>
      )}

      {note && (
        <div className="pointer-events-none absolute inset-x-0 flex justify-center px-3" style={{ zIndex: 18, top: failed ? Math.min(Math.max(8, failed.box.y + failed.box.h + 12), (hostSize.h || host.clientHeight) - 64) : 12 }}>
          <p className="m-0 rounded-[14px] border border-rule bg-sheet px-3.5 py-2 text-[13px] leading-snug text-ink" style={{ maxWidth: 340, boxShadow: SHADOW, opacity: fading ? 0 : 1, transition: reduced() ? 'none' : 'opacity 400ms ease-out' }} data-lasso-note="">
            {note.text}
          </p>
        </div>
      )}
      <p role="status" aria-live="polite" className="sr-only" data-lasso-say="">
        {say}
      </p>
    </>,
    host,
  );
});

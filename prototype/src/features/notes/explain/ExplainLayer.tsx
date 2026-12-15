import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import clsx from 'clsx';
import { supabaseClient } from '../../../data/api';
import { REAL } from '../../../data/mode';
import { RIcon } from '../reader-icons';
import type { Doc } from '../PdfPage';
import type { Explanation } from './explain-core';
import { itemRect, placePt, union, type Rect } from './geometry';
import { marginPrims, paceSteps, pageMarks, sayFor } from './player';
import { OFF_TEXT, PHASE_TEXT, runExplain, type DocLike, type Invoke, type Outcome, type Phase } from './explain-source';
import { DEMO_FILE, DEMO_PAGE } from './demo-script';
import type { PageItem } from './page-items';
import { ClassicOverlay, MarginBlock, STEP_GAP_MS, reduced, type Geo } from './ClassicMarks';
import { loadFont, type Font } from './ink/hand';
import { plan as planInk } from './ink/plan';
import { buildTimeline, type Offsets } from './ink/timeline';
import { InkRenderer } from './ink/render';
import { Clock, SPEEDS, readPrefs, writePrefs, type Prefs } from './ink/clock';
import { langOf, webVoice, type Speaking, type Voice } from './ink/voice';

/**
 * "Explain this page": the tutor plays its steps on the page like a teacher with a pen. A small nib flies to each
 * spot on a curved path, pauses, and draws: rings, underlines, marker, arrows, and handwritten notes, tables and
 * graphs on paper slips in the margin. One idea per step, at most three marks; earlier steps' ink goes quiet. A tap,
 * a click or Space finishes the drawing at once; the speed and "Read aloud" are remembered.
 *
 * Layout: an SVG layer over the reader's stage (no pointer events, aria-hidden) holds the ink; the caption is the
 * aria-live text. On a laptop a margin column sits beside the page with the slips, the caption and the controls at
 * its foot. On a phone the same marks go on the page and the caption, controls and slips stack in a bottom sheet.
 *
 * The demo keeps the first look one URL away for comparison: ?explain=classic.
 */

const sameGeo = (a: Geo | null, b: Geo | null) => JSON.stringify(a) === JSON.stringify(b);
const rel = (r: DOMRect, o: DOMRect): Rect => ({ x: Math.round(r.left - o.left), y: Math.round(r.top - o.top), w: Math.round(r.width), h: Math.round(r.height) });
const classicAsked = () => !REAL && typeof location !== 'undefined' && /[?&]explain=classic\b/.test(location.search + location.hash);

/** The nearest ancestor that scrolls (the app's <main>), else the document. */
function scrollerOf(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/** The box around a step's marks on the page (step -1: every step), in stage pixels. */
function stepBounds(ex: Explanation, step: number, items: Map<string, PageItem>, page: Rect, quarter: number): Rect | null {
  const rs: Rect[] = [];
  const box = (id: string) => {
    const it = items.get(id);
    if (it) rs.push(itemRect(it.box, page, quarter));
  };
  ex.steps.forEach((s, i) => {
    if (step >= 0 && i !== step) return;
    for (const p of s.draw) {
      if (p.kind === 'highlight' || p.kind === 'circle') p.items.forEach(box);
      else if (p.kind === 'arrow') box(p.fromItem);
      else if (p.kind === 'note' && p.at.x <= 1) {
        const at = placePt(p.at, page, null, quarter);
        rs.push({ x: at.x, y: at.y - 18, w: 1, h: 24 });
      }
    }
  });
  return union(rs);
}

export interface ExplainLayerProps {
  doc: Doc | null;
  fileId: string;
  page: number;
  topic?: string;
  quarter: number;
  /** The reader's stage: the overlay is drawn inside it. */
  stage: HTMLElement | null;
  /** The margin column beside the page (laptop), or null (phone: bottom sheet). */
  margin: HTMLElement | null;
  onClose: () => void;
  onPage: (p: number) => void;
  /** A platform voice (a desktop build's own); default: the browser's, where it has one. */
  voice?: Voice | null;
}

type View = { kind: 'loading'; phases: Phase[] } | { kind: 'done'; out: Outcome };

const TYPING = /^(INPUT|TEXTAREA|SELECT)$/;

export function ExplainLayer({ doc, fileId, page, topic, quarter, stage, margin, onClose, onPage, voice: voiceIn }: ExplainLayerProps) {
  const [view, setView] = useState<View>({ kind: 'loading', phases: [] });
  const [step, setStep] = useState(0);
  const [run, setRun] = useState(0);
  const [replay, setReplay] = useState(0);
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState<string | undefined>(undefined);
  const [geo, setGeo] = useState<Geo | null>(null);
  const [classic] = useState(classicAsked);
  const [font, setFont] = useState<Font | null>(null);
  const [fontTried, setFontTried] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>(readPrefs);
  const voice = useMemo(() => (voiceIn === undefined ? webVoice() : voiceIn), [voiceIn]);
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  // The phone sheet takes at most 46% of the screen. Measured in JS: vh ignores the page zoom big screens get.
  const [sheetMax, setSheetMax] = useState(380);
  const [sheetW, setSheetW] = useState(0);
  useEffect(() => {
    const fit = () => {
      const z = parseFloat(getComputedStyle(document.documentElement).zoom || '1') || 1;
      setSheetMax(Math.round((window.innerHeight / z) * 0.46));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // The pen's handwriting font, loaded with the tutor (its own small chunk). Without it notes are wiped in instead.
  useEffect(() => {
    if (classic) return;
    let live = true;
    loadFont()
      .then((f) => live && setFont(f))
      .catch(() => {})
      .finally(() => live && setFontTried(true));
    return () => {
      live = false;
    };
  }, [classic]);

  const invoke = useMemo<Invoke | undefined>(
    () => (supabaseClient ? (body) => supabaseClient!.functions.invoke('explain-page', { body }) : undefined),
    [],
  );

  // Fetch (or, in the demo, read the page and load the script).
  useEffect(() => {
    if (!doc) return;
    let live = true;
    setView({ kind: 'loading', phases: [] });
    setStep(0);
    runExplain({
      doc: doc as unknown as DocLike,
      fileId,
      page,
      topic,
      question: asked,
      invoke,
      onPhase: (p) => live && setView((v) => (v.kind === 'loading' ? { kind: 'loading', phases: [...v.phases.filter((x) => x !== p), p] } : v)),
    }).then((out) => live && setView({ kind: 'done', out }));
    return () => {
      live = false;
    };
  }, [doc, fileId, page, topic, asked, run, invoke]);

  const out = view.kind === 'done' ? view.out : null;
  // Paced: one idea a step, at most three marks. The classic look plays the steps as they came.
  const ex: Explanation | null = useMemo(() => (out?.state === 'ok' ? (classic ? out.ex : paceSteps(out.ex)) : null), [out, classic]);
  const ink = !!ex && !classic && fontTried;
  const n = ex?.steps.length ?? 0;
  const summary = !!ex && step >= n;

  // ---- The pen: one clock, one renderer, driven from the one frame loop below.
  const clock = useRef(new Clock());
  clock.current.speed = prefs.speed;
  const renderer = useRef<InkRenderer | null>(null);
  const offsets = useRef<Offsets>({ page: [0, 0], cross: [0, 0], lane: [0, 0], sheet: [0, 0] });
  const [svgs, setSvgs] = useState<{ main: SVGSVGElement | null; marker: SVGSVGElement | null; sheet: SVGSVGElement | null }>({ main: null, marker: null, sheet: null });
  const mainRef = useCallback((e: SVGSVGElement | null) => setSvgs((s) => (s.main === e ? s : { ...s, main: e })), []);
  const markerRef = useCallback((e: SVGSVGElement | null) => setSvgs((s) => (s.marker === e ? s : { ...s, marker: e })), []);
  const sheetRef = useCallback((e: SVGSVGElement | null) => setSvgs((s) => (s.sheet === e ? s : { ...s, sheet: e })), []);
  const still = reduced();
  const busyRef = useRef(false);

  // Follow the page card every frame (zoom, fit, scroll and resize all move it) and move the pen: one loop.
  useEffect(() => {
    if (!stage) return;
    let raf = 0;
    let last: Geo | null = null;
    const tick = (now: number) => {
      const s = stage.getBoundingClientRect();
      const slot = stage.querySelector<HTMLElement>(`[data-page-slot="${page}"]`);
      const vp = stage.querySelector<HTMLElement>('[data-reader-viewport]');
      const lane = margin?.querySelector<HTMLElement>('[data-explain-lane]');
      const next: Geo | null = slot && vp ? { page: rel(slot.getBoundingClientRect(), s), view: rel(vp.getBoundingClientRect(), s), lane: lane ? rel(lane.getBoundingClientRect(), s) : null } : null;
      if (!sameGeo(next, last)) {
        last = next;
        setGeo(next);
      }
      const r = renderer.current;
      if (r && next) {
        const off = offsets.current;
        off.page = [next.page.x, next.page.y];
        off.lane = next.lane ? [next.lane.x, next.lane.y] : [0, 0];
        r.place(off);
        r.frame(clock.current.tick(now), off, !still);
        const drawing = clock.current.drawing || !clock.current.open;
        if (drawing !== busyRef.current) {
          busyRef.current = drawing;
          setBusy(drawing);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const hidden = () => document.hidden && clock.current.pause();
    document.addEventListener('visibilitychange', hidden);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [stage, margin, page, still]);

  const next = useCallback(() => setStep((s) => Math.min(n, s + 1)), [n]);
  const back = useCallback(() => setStep((s) => Math.max(0, s - 1)), []);
  const again = useCallback(() => setReplay((r) => r + 1), []);
  const fromTop = useCallback(() => {
    setStep(0);
    setReplay((r) => r + 1);
  }, []);

  // Skip: the drawing jumps to its end; pressed again while the voice still talks, the voice stops.
  const speaking = useRef<Speaking | null>(null);
  const skip = useCallback(() => {
    if (clock.current.drawing || !clock.current.open) clock.current.skip();
    else speaking.current?.cancel();
  }, []);

  // Esc closes; arrows step through the explanation instead of turning the page; Space finishes the drawing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (TYPING.test(t.tagName) || t.isContentEditable) && e.key !== 'Escape') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      } else if (ex && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'ArrowRight') next();
        else back();
      } else if (ex && !classic && e.key === ' ' && !(t && t.tagName === 'BUTTON') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        skip();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [ex, next, back, skip, classic]);

  // A tap or click on the page finishes the drawing (the overlay itself takes no pointer events).
  useEffect(() => {
    if (!stage || classic) return;
    // Only clicks on the page itself: a click on a control (React handles those first, in the margin's portal) must
    // not finish the next step's drawing as it starts.
    const onClick = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest('[data-reader-viewport]') || t.closest('button, a, input, [data-explain-panel]')) return;
      if (clock.current.drawing) clock.current.skip();
    };
    stage.addEventListener('click', onClick);
    return () => stage.removeEventListener('click', onClick);
  }, [stage, classic]);

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
  }, []);

  const items = useMemo(() => new Map((out?.state === 'ok' ? out.items : []).map((i) => [i.id, i])), [out]);
  const marks = ex ? pageMarks(ex, summary ? n - 1 : step) : [];
  const margins = ex && !summary ? marginPrims(ex, step) : [];
  const k = `${run}.${replay}.${step}`;

  // ---- Ink plan: shapes for this step at this size; durations kept for the step so a zoom never changes the pace.
  const durs = useMemo(() => new Map<string, number>(), [k]);
  const lane = geo?.lane ?? null;
  // An arrow into the margin lives in stage pixels: re-plan when the page moves against the lane.
  const crossKey = ink && lane && geo && margins.some((p) => p.kind === 'arrow') ? `${Math.round(geo.page.x - lane.x)},${Math.round(geo.page.y - lane.y)}` : '';
  const inkPlan = useMemo(() => {
    if (!ink || !ex || !geo) return null;
    return planInk({ ex, step: summary ? n - 1 : step, summary, items, page: { ...geo.page }, quarter, lane, sheetW: margin ? null : sheetW, font, durs });
    // Geometry enters by size (and, for margin arrows, by crossKey); scrolling alone only moves the layers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ink, ex, step, summary, items, geo?.page.w, geo?.page.h, lane?.w, lane?.h, quarter, sheetW, margin, font, durs, crossKey]);
  const tl = useMemo(() => {
    if (!inkPlan || !geo) return null;
    return buildTimeline(inkPlan.marks, { ...offsets.current, page: [geo.page.x, geo.page.y], lane: lane ? [lane.x, lane.y] : [0, 0] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inkPlan]);

  // The renderer lives as long as its SVG layers.
  const [rv, setRv] = useState(0);
  useLayoutEffect(() => {
    if (!svgs.main || !svgs.marker) return;
    const q = (s: SVGSVGElement, a: string) => s.querySelector<SVGGElement>(`[data-ink="${a}"]`)!;
    const r = new InkRenderer({
      page: q(svgs.main, 'page'),
      cross: q(svgs.main, 'cross'),
      lane: q(svgs.main, 'lane'),
      pen: q(svgs.main, 'pen'),
      marker: q(svgs.marker, 'marker'),
      sheet: svgs.sheet ? q(svgs.sheet, 'sheet') : null,
      sheetPen: svgs.sheet ? q(svgs.sheet, 'pen') : null,
    });
    renderer.current = r;
    setRv((v) => v + 1);
    return () => {
      r.destroy();
      renderer.current = null;
    };
  }, [svgs]);

  // A new step (or replay): the clock starts over. Under reduced motion the step is shown finished, with no pen.
  const lastK = useRef('');
  useLayoutEffect(() => {
    const r = renderer.current;
    if (!r || !inkPlan || !tl) return;
    r.setScene(inkPlan.marks, tl);
    const c = clock.current;
    c.end = tl.end;
    if (lastK.current !== k) {
      lastK.current = k;
      c.start(tl.end, still);
    }
    if (geo) {
      offsets.current.page = [geo.page.x, geo.page.y];
      offsets.current.lane = lane ? [lane.x, lane.y] : [0, 0];
    }
    r.place(offsets.current);
    r.frame(c.t, offsets.current, !still);
    // `geo` is read for the first frame only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inkPlan, tl, rv, k, still]);

  // Read aloud: the drawing waits for the voice to start (or 1.5 s), and the step is done when both are.
  const line = ex && !summary ? sayFor(ex, step) : null;
  useEffect(() => {
    const c = clock.current;
    if (!ink || !voice || !prefs.voice || !line?.fresh || !line.text || summary) {
      c.open = true;
      return;
    }
    if (still) {
      c.open = true;
    } else c.open = false;
    let wait = window.setTimeout(() => (c.open = true), 1500);
    const h = voice.speak(line.text, { lang: langOf(line.text, document.documentElement.lang || 'en-IN'), rate: prefs.speed });
    speaking.current = h;
    h.onStart = () => {
      window.clearTimeout(wait);
      c.open = true;
    };
    h.onEnd = () => {
      window.clearTimeout(wait);
      c.open = true;
      if (speaking.current === h) speaking.current = null;
    };
    return () => {
      window.clearTimeout(wait);
      wait = 0;
      h.onEnd = undefined;
      h.cancel();
      if (speaking.current === h) speaking.current = null;
      c.open = true;
    };
    // Speaks once per step or replay; a speed change does not restart the sentence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, ink, voice, prefs.voice, line?.text, line?.fresh, summary, still]);

  const setPref = (p: Partial<Prefs>) =>
    setPrefs((cur) => {
      const nextP = { ...cur, ...p };
      writePrefs(nextP);
      return nextP;
    });

  // Bring the step's marks into sight: first inside the reader's own scroller, then (phone) above the bottom sheet.
  const geoRef = useRef(geo);
  geoRef.current = geo;
  useEffect(() => {
    if (!ex || !stage) return;
    const t = window.setTimeout(() => {
      const g = geoRef.current;
      if (!g) return;
      const u = stepBounds(ex, summary ? -1 : step, items, g.page, quarter);
      if (!u) return;
      const smooth: ScrollBehavior = reduced() ? 'auto' : 'smooth';
      const vp = stage.querySelector<HTMLElement>('[data-reader-viewport]');
      const s = stage.getBoundingClientRect();
      if (vp && (u.y < g.view.y + 8 || u.y + u.h > g.view.y + g.view.h - 8)) {
        const room = Math.max(0, g.view.h - u.h);
        vp.scrollBy({ top: u.y - g.view.y - Math.min(room / 2, 80), behavior: smooth });
      }
      if (!margin && panel.current) {
        // After the scroller moved, where the marks are on screen, against the room above the sheet.
        const inView = Math.min(Math.max(u.y, g.view.y), g.view.y + g.view.h);
        const top = s.top + inView;
        const bottom = s.top + Math.min(u.y + u.h, g.view.y + g.view.h);
        const sheetTop = panel.current.getBoundingClientRect().top;
        if (bottom > sheetTop - 12 || top < 64) scrollerOf(stage).scrollBy({ top: top - Math.max(72, (sheetTop - (bottom - top)) / 2), behavior: smooth });
      }
    }, 60);
    return () => window.clearTimeout(t);
    // Runs when the step (or the answer) changes, not on every frame of geometry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ex, step, run, replay, summary, stage, margin]);

  // Phone: room at the foot of the page's scroller so the page can scroll clear of the sheet; the slips' width.
  useEffect(() => {
    if (margin || !stage) return;
    const el = panel.current;
    const box = scrollerOf(stage);
    const prev = box.style.paddingBottom;
    const fit = () => {
      box.style.paddingBottom = `${Math.round(el?.getBoundingClientRect().height ?? 0)}px`;
      if (el) setSheetW(Math.max(0, el.clientWidth - 32));
    };
    fit();
    const ro = el ? new ResizeObserver(fit) : null;
    if (el) ro?.observe(el);
    return () => {
      ro?.disconnect();
      box.style.paddingBottom = prev;
    };
  }, [margin, stage]);

  const view0 = geo?.view;
  const clipRect = view0 ? <rect x={view0.x} y={view0.y} width={view0.w} height={view0.h} /> : null;
  const overlay =
    stage && geo && ex
      ? createPortal(
          ink ? (
            <>
              {/* Marker ink sits in its own layer, multiplied with the page under it, so the text stays black. */}
              <div aria-hidden="true" data-explain-overlay="marker" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 14, overflow: 'hidden', mixBlendMode: 'multiply' }}>
                <svg ref={markerRef} width="100%" height="100%" style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
                  <defs>
                    <clipPath id="explain-ink-view-m" data-ink="clip">
                      {clipRect}
                    </clipPath>
                  </defs>
                  <g clipPath="url(#explain-ink-view-m)">
                    <g data-ink="marker" />
                  </g>
                </svg>
              </div>
              <div aria-hidden="true" data-explain-overlay="" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 15, overflow: 'hidden' }}>
                <svg ref={mainRef} width="100%" height="100%" style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
                  <defs>
                    <clipPath id="explain-ink-view" data-ink="clip">
                      {clipRect}
                    </clipPath>
                  </defs>
                  <g clipPath="url(#explain-ink-view)">
                    <g data-ink="page" />
                  </g>
                  <g data-ink="lane" />
                  <g data-ink="cross" />
                  <g data-ink="pen" />
                </svg>
              </div>
            </>
          ) : (
            <div aria-hidden="true" data-explain-overlay="" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 15, overflow: 'hidden' }}>
              {classic && <ClassicOverlay ex={ex} step={step} summary={summary} marks={marks} margins={margins} items={items} geo={geo} quarter={quarter} k={k} />}
            </div>
          ),
          stage,
        )
      : null;

  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    setAsked(q);
    setRun((r) => r + 1);
  };

  const caption = summary ? ex?.explanation : line?.text;
  const speed = prefs.speed;
  const foot = (
    <div className="flex flex-col gap-3">
      {view.kind === 'loading' && (
        <ol aria-live="polite" className="flex flex-col gap-1.5 text-[13px]" data-explain-progress="">
          {((view.phases.includes('looking') ? ['reading', 'looking', 'planning'] : ['reading', 'planning']) as Phase[]).map((p) => {
            const at = view.phases[view.phases.length - 1] === p;
            const done = view.phases.includes(p) && !at;
            return (
              <li key={p} className={clsx('flex items-center gap-2', at ? 'text-ink' : done ? 'text-ink-2' : 'text-ink-3')} style={{ opacity: !at && !done ? 0.6 : 1 }}>
                <span className="grid w-4 place-items-center">{done ? <RIcon name="check" size={14} /> : at ? <span style={{ width: 6, height: 6, borderRadius: 9, background: 'currentColor', display: 'block' }} /> : null}</span>
                {PHASE_TEXT[p]}
                {at && '...'}
              </li>
            );
          })}
        </ol>
      )}
      {out && out.state !== 'ok' && (
        <div className="flex flex-col gap-2" role="status">
          <p className="text-[14px] text-ink">{OFF_TEXT[out.state]}</p>
          {out.state === 'demo_page' && (fileId === DEMO_FILE ? (
            <button type="button" className="btn btn-secondary h-9 self-start px-3 text-[12.5px]" onClick={() => onPage(DEMO_PAGE)}>
              Go to page {DEMO_PAGE}
            </button>
          ) : (
            <Link to={`/notes/${DEMO_FILE}?page=${DEMO_PAGE}`} className="btn btn-secondary h-9 self-start px-3 text-[12.5px]">
              Open that page
            </Link>
          ))}
          {out.state === 'error' && (
            <button type="button" className="btn btn-secondary h-9 self-start px-3 text-[12.5px]" onClick={() => setRun((r) => r + 1)}>
              Try again
            </button>
          )}
        </div>
      )}
      {ex && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[12px] text-ink-2" data-explain-step={summary ? 'summary' : step + 1}>
              {summary ? 'The whole idea' : `Step ${step + 1} of ${n}`}
            </span>
            {out?.state === 'ok' && out.cached && fileId !== DEMO_FILE && <span className="text-[12px] text-ink-3">saved earlier</span>}
            {ink && (
              <span className="flex items-center gap-2">
                {voice && (
                  <button
                    type="button"
                    className="btn btn-tertiary h-9 px-2 text-[12.5px]"
                    aria-pressed={prefs.voice}
                    onClick={() => setPref({ voice: !prefs.voice })}
                    data-explain="voice"
                  >
                    {prefs.voice && <RIcon name="check" size={14} />}
                    Read aloud
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-tertiary h-9 px-2 text-[12.5px]"
                  aria-label={`Drawing speed ${speed} times. Change`}
                  title="Drawing speed"
                  onClick={() => setPref({ speed: SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] })}
                  data-explain="speed"
                >
                  <span className="font-mono">{speed}x</span>
                </button>
              </span>
            )}
          </div>
          <p aria-live="polite" data-explain-caption="" className="text-[15px] leading-snug text-ink" onClick={ink ? skip : undefined}>
            {caption}
          </p>
          {!summary && ex.steps[step] && !ex.steps[step].draw.length && (
            <p className="text-[12.5px]" style={{ color: 'var(--copper)' }}>Nothing on the page to point at for this step.</p>
          )}
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-secondary h-9 px-3 text-[12.5px]" onClick={back} disabled={step === 0} data-explain="back">
              Back
            </button>
            <button type="button" className="btn btn-tertiary h-9 px-2 text-[12.5px]" onClick={summary ? fromTop : again} data-explain="replay" title={summary ? 'Play from the start' : 'Draw this step again'}>
              Replay
            </button>
            {ink && busy && !still && (
              <button type="button" className="btn btn-tertiary h-9 px-2 text-[12.5px]" onClick={skip} data-explain="skip" title="Finish the drawing (Space)">
                Skip
              </button>
            )}
            <span className="flex-1" />
            {!summary && (
              <button type="button" className="btn btn-primary h-9 px-4 text-[12.5px]" onClick={next} data-explain="next">
                {step === n - 1 ? 'Sum it up' : 'Next'}
              </button>
            )}
          </div>
        </>
      )}
      {(ex || (out && out.state === 'error')) && (
        <form onSubmit={ask} className="flex items-center gap-2">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value.slice(0, 300))}
            placeholder="Ask the tutor a question"
            aria-label="Ask the tutor about this page"
            className="h-9 min-w-0 flex-1 rounded-ctl border border-rule bg-paper px-3 text-[13px] text-ink outline-none focus:border-ink-2"
          />
          <button type="submit" className="btn btn-secondary h-9 px-3 text-[12.5px]" disabled={!question.trim()}>
            Ask
          </button>
        </form>
      )}
    </div>
  );

  const head = (
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-[14px] font-semibold text-ink">Explain this page</h2>
      <button type="button" onClick={onClose} aria-label="Close the explanation" title="Close (Esc)" className="hit grid h-9 w-9 place-items-center rounded-full border border-rule text-ink hoverable:border-ink-3">
        <RIcon name="close" size={16} />
      </button>
    </div>
  );

  if (margin) {
    return (
      <>
        {overlay}
        {createPortal(
          <div ref={panel} tabIndex={-1} role="region" aria-label="Explain this page" data-explain-panel="" className="flex h-full flex-col gap-2 p-3 outline-none">
            {head}
            <div data-explain-lane="" className="relative min-h-0 flex-1" />
            {foot}
          </div>,
          margin,
        )}
      </>
    );
  }

  // Phone: the marks stay on the page; the caption, controls and margin slips stack in a bottom sheet.
  const sheetH = inkPlan?.sheetH ?? 0;
  return (
    <>
      {overlay}
      {createPortal(
        <div
          ref={panel}
          tabIndex={-1}
          role="region"
          aria-label="Explain this page"
          data-explain-panel=""
          className="anim-appear fixed inset-x-0 bottom-0 z-50 flex flex-col gap-3 overflow-y-auto border-t border-rule bg-sheet p-4 outline-none"
          style={{ maxHeight: sheetMax, borderRadius: '22px 22px 0 0', boxShadow: '0 -12px 32px oklch(0 0 0 / 0.45)', paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
        >
          {head}
          {ink
            ? sheetH > 0 && (
                <svg ref={sheetRef} aria-hidden="true" width={sheetW} height={sheetH} style={{ display: 'block', overflow: 'visible', flexShrink: 0 }}>
                  <g data-ink="sheet" />
                  <g data-ink="pen" />
                </svg>
              )
            : margins.length > 0 && (
                <div className="flex flex-col gap-2">
                  {margins.map((p, i) => (
                    <MarginBlock key={`${k}.${i}`} p={p} on k={k} delay={i * STEP_GAP_MS + 200} />
                  ))}
                </div>
              )}
          {foot}
        </div>,
        document.body,
      )}
    </>
  );
}

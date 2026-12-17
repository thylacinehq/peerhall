import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import clsx from 'clsx';
import { supabaseClient } from '../../../data/api';
import { REAL } from '../../../data/mode';
import { RIcon } from '../reader-icons';
import type { Doc } from '../PdfPage';
import type { Explanation, Focus } from './explain-core';
import { offText, runFocused } from './lasso/ask-region';
import { FocusAnswer } from './lasso/FocusAnswer';
import { union, type Rect } from './geometry';
import { marginPrims, markedLine, paceSteps, pageMarks, sayFor, stepRects } from './player';
import { OFF_TEXT, PHASE_TEXT, RETRYABLE, runExplain, withDeadline, type DocLike, type Invoke, type Outcome, type Phase } from './explain-source';
import { DEMO_FILE, DEMO_PAGE } from './demo-script';
import { ClassicOverlay, MarginBlock, STEP_GAP_MS, reduced, type Geo } from './ClassicMarks';
import { loadFont, type Font } from './ink/hand';
import { plan as planInk, SHEET_MARGIN, type SheetBlock } from './ink/plan';
import { SheetList, SpeedMenu, Transport } from './ExplainControls';
import { buildTimeline, type Offsets } from './ink/timeline';
import { INK, InkRenderer } from './ink/render';
import { Clock, readPrefs, writePrefs, type Prefs } from './ink/clock';
import { langOf, webVoice, type Speaking, type Voice } from './ink/voice';
import { saveSheet, sheetEntry } from './saved';

/**
 * "Explain this page": the tutor plays its steps on the page like a teacher with a pen. A small nib flies to each
 * spot on a curved path, pauses, and draws: rings, underlines, marker, and handwritten notes, tables and graphs on a
 * notebook sheet down the margin. One idea per step, at most three marks; earlier steps' ink goes quiet but stays,
 * so the sheet builds up into the summary, which can be saved on this device and is shown again under the page
 * (SavedSheetRow) and in Notes > Saved. A tap, a click or Space finishes the
 * drawing at once; the speed is remembered.
 *
 * Layout: an SVG layer over the reader's stage (no pointer events, aria-hidden) holds the page ink; the caption is
 * the aria-live text and every sheet block carries its own text equivalent. On a laptop the margin column beside the
 * page holds the sheet, the caption and the controls; on a phone the same sheet sits in a bottom sheet. Each step's
 * page mark carries a small circled step number, the same one beside its note on the sheet; a short curved arrow
 * joins them only when the note sits close to the line (see ink/plan.ts).
 *
 * Read aloud is built (the Voice interface and its timing below) but switched off: the browser's built-in voice
 * sounds robotic. A better voice plugs in by setting READ_ALOUD and handing one in.
 *
 * The demo keeps the first look one URL away for comparison: ?explain=classic.
 */

/** Off until a voice worth hearing exists; the toggle is hidden with it. */
export const READ_ALOUD = false;

type Where = Geo & { scroll: number };
const sameGeo = (a: Where | null, b: Where | null) => JSON.stringify(a) === JSON.stringify(b);
const rel = (r: DOMRect, o: DOMRect): Rect => ({ x: Math.round(r.left - o.left), y: Math.round(r.top - o.top), w: Math.round(r.width), h: Math.round(r.height) });
const classicAsked = () => !REAL && typeof location !== 'undefined' && /[?&]explain=classic\b/.test(location.search + location.hash);
const moreContrast = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-contrast: more)').matches;
const UI_NUM = { fontVariantNumeric: 'tabular-nums' } as const;

/** The nearest ancestor that scrolls (the app's <main>), else the document. */
function scrollerOf(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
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
  /** A platform voice for Read aloud, once that is switched back on. */
  voice?: Voice | null;
  /** Lasso-to-ask: the part of the page the student looped and their question. The answer stays on that part. */
  focus?: Focus;
}

/** `partial`: a live answer still streaming in (dev proxy); its first steps are drawn while the rest arrives. */
type View = { kind: 'loading'; phases: Phase[] } | { kind: 'done'; out: Outcome; partial?: boolean };

const TYPING = /^(INPUT|TEXTAREA|SELECT)$/;

export function ExplainLayer({ doc, fileId, page, topic, quarter, stage, margin, onClose, onPage, voice: voiceIn, focus }: ExplainLayerProps) {
  const [view, setView] = useState<View>({ kind: 'loading', phases: [] });
  const [step, setStep] = useState(0);
  const [run, setRun] = useState(0);
  const [replay, setReplay] = useState(0);
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState<string | undefined>(undefined);
  const [geo, setGeo] = useState<Where | null>(null);
  const [classic] = useState(classicAsked);
  const [more] = useState(moreContrast);
  const [font, setFont] = useState<Font | null>(null);
  const [fontTried, setFontTried] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>(readPrefs);
  const voice = useMemo(() => (READ_ALOUD ? (voiceIn === undefined ? webVoice() : voiceIn) : null), [voiceIn]);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [hot, setHot] = useState<number | null>(null);
  const [saved, setSaved] = useState<'no' | 'yes' | 'failed'>('no');
  const panel = useRef<HTMLDivElement>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [blocksEl, setBlocksEl] = useState<HTMLOListElement | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const speedBtn = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuOpen = useRef(false);
  menuOpen.current = menu;
  // The phone sheet takes 52% of the screen. Measured in JS: vh ignores the page zoom big screens get.
  const [sheetMax, setSheetMax] = useState(420);
  const [sheetW, setSheetW] = useState(0);
  useEffect(() => {
    const fit = () => {
      const z = parseFloat(getComputedStyle(document.documentElement).zoom || '1') || 1;
      setSheetMax(Math.round((window.innerHeight / z) * 0.52));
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
    () => (supabaseClient ? (body, signal) => supabaseClient!.functions.invoke('explain-page', { body, ...(signal ? { signal } : {}) }) : undefined),
    [],
  );

  // Fetch (or, in the demo, read the page and load the script).
  useEffect(() => {
    if (!doc) return;
    let live = true;
    // Every run has a time limit (withDeadline): past it the request is aborted and the panel says so, with Retry.
    // Closing the panel or asking again aborts it too.
    const ctrl = new AbortController();
    let streamed = false;
    setView({ kind: 'loading', phases: [] });
    setStep(0);
    setSaved('no');
    const onPhase = (p: Phase) => live && setView((v) => (v.kind === 'loading' ? { kind: 'loading', phases: [...v.phases.filter((x) => x !== p), p] } : v));
    // A looped part (lasso): the answer stays on that part, and a follow-up question too.
    if (focus) {
      void withDeadline((signal) => runFocused({ doc: doc as unknown as DocLike, fileId, page, topic, invoke, onPhase, signal, focus: asked ? { ...focus, question: asked } : focus }), undefined, ctrl)
        .then((out) => live && setView({ kind: 'done', out }));
      return () => {
        live = false;
        ctrl.abort();
      };
    }
    void withDeadline((signal) => runExplain({
      doc: doc as unknown as DocLike,
      fileId,
      page,
      topic,
      question: asked,
      invoke,
      signal,
      onPhase,
      onPartial: (out) => {
        streamed = true;
        if (live) setView({ kind: 'done', out, partial: true });
      },
    }), undefined, ctrl, () => streamed).then((out) => {
      if (!live) return;
      setView({ kind: 'done', out });
      // The dev proxy started its answer over after a failed stream: play it from the top.
      if (out.state === 'ok' && out.redo) {
        setStep(0);
        setReplay((r) => r + 1);
      }
    });
    return () => {
      live = false;
      ctrl.abort();
    };
  }, [doc, fileId, page, topic, asked, run, invoke, focus]);

  const out = view.kind === 'done' ? view.out : null;
  // Paced: one idea a step, at most three marks. The classic look plays the steps as they came.
  const ex: Explanation | null = useMemo(() => (out?.state === 'ok' ? (classic ? out.ex : paceSteps(out.ex)) : null), [out, classic]);
  const ink = !!ex && !classic && fontTried;
  const n = ex?.steps.length ?? 0;
  const pending = view.kind === 'done' && !!view.partial;
  const summary = !!ex && !pending && step >= n;

  // ---- The pen: one clock, one renderer, driven from the one frame loop below.
  const clock = useRef(new Clock());
  clock.current.speed = prefs.speed;
  const renderer = useRef<InkRenderer | null>(null);
  const offsets = useRef<Offsets>({ page: [0, 0], cross: [0, 0], sheet: [0, 0] });
  const [svgs, setSvgs] = useState<{ main: SVGSVGElement | null; marker: SVGSVGElement | null; sheet: SVGSVGElement | null }>({ main: null, marker: null, sheet: null });
  const mainRef = useCallback((e: SVGSVGElement | null) => setSvgs((s) => (s.main === e ? s : { ...s, main: e })), []);
  const markerRef = useCallback((e: SVGSVGElement | null) => setSvgs((s) => (s.marker === e ? s : { ...s, marker: e })), []);
  const sheetRef = useCallback((e: SVGSVGElement | null) => setSvgs((s) => (s.sheet === e ? s : { ...s, sheet: e })), []);
  const still = reduced();
  const busyRef = useRef(false);

  // Follow the page card and the sheet every frame (zoom, fit, scroll and resize all move them), move the pen and
  // the step's progress bar: one loop.
  useEffect(() => {
    if (!stage) return;
    let raf = 0;
    let last: Where | null = null;
    const tick = (now: number) => {
      const s = stage.getBoundingClientRect();
      const slot = stage.querySelector<HTMLElement>(`[data-page-slot="${page}"]`);
      const vp = stage.querySelector<HTMLElement>('[data-reader-viewport]');
      const lane = margin && scroller ? rel(scroller.getBoundingClientRect(), s) : null;
      const next: Where | null = slot && vp ? { page: rel(slot.getBoundingClientRect(), s), view: rel(vp.getBoundingClientRect(), s), lane, scroll: lane && scroller ? Math.round(scroller.scrollTop) : 0 } : null;
      if (!sameGeo(next, last)) {
        last = next;
        setGeo(next);
      }
      const r = renderer.current;
      const c = clock.current;
      if (r && next) {
        const off = offsets.current;
        off.page = [next.page.x, next.page.y];
        r.place(off);
        r.frame(c.tick(now), off, !still);
        const drawing = c.drawing || !c.open;
        if (drawing !== busyRef.current) {
          busyRef.current = drawing;
          setBusy(drawing);
        }
      }
      if (bar.current) bar.current.style.transform = `scaleX(${c.end > 0 ? Math.min(1, Math.max(0, c.t / c.end)).toFixed(3) : 1})`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const hidden = () => document.hidden && clock.current.pause();
    document.addEventListener('visibilitychange', hidden);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [stage, margin, scroller, page, still]);

  // While steps are still arriving, Next waits for the next one instead of jumping to the summary.
  const next = useCallback(() => setStep((s) => Math.min(pending ? n - 1 : n, s + 1)), [n, pending]);
  const back = useCallback(() => setStep((s) => Math.max(0, s - 1)), []);
  const again = useCallback(() => setReplay((r) => r + 1), []);
  const fromTop = useCallback(() => {
    setStep(0);
    setReplay((r) => r + 1);
  }, []);

  // Finish: the drawing jumps to its end; pressed again while a voice still talks, the voice stops.
  const speaking = useRef<Speaking | null>(null);
  const skip = useCallback(() => {
    if (clock.current.drawing || !clock.current.open) clock.current.skip();
    else speaking.current?.cancel();
  }, []);

  const closeMenu = useCallback((refocus: boolean) => {
    setMenu(false);
    if (refocus) requestAnimationFrame(() => speedBtn.current?.focus());
  }, []);

  // Esc closes (the speed menu first); arrows step through the explanation instead of turning the page; Space
  // finishes the drawing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      // The lasso's surface and ask box handle their own keys (Escape closes them first).
      if (t?.closest?.('[data-lasso]') || document.querySelector('[data-lasso-active]')) return;
      if (t && (TYPING.test(t.tagName) || t.isContentEditable) && e.key !== 'Escape') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (menuOpen.current) closeMenu(true);
        else closeRef.current();
      } else if (menuOpen.current) {
        return;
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
  }, [ex, next, back, skip, classic, closeMenu]);

  // The speed menu closes on a press anywhere else.
  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => {
      if (!menuRef.current?.parentElement?.contains(e.target as Node)) closeMenu(false);
    };
    document.addEventListener('pointerdown', away, true);
    requestAnimationFrame(() => menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
    return () => document.removeEventListener('pointerdown', away, true);
  }, [menu, closeMenu]);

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

  // The sheet's drawing width (both layouts).
  useEffect(() => {
    if (!scroller) return;
    const fit = () => setSheetW(scroller.clientWidth);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(scroller);
    return () => ro.disconnect();
  }, [scroller]);

  const items = useMemo(() => new Map((out?.state === 'ok' ? out.items : []).map((i) => [i.id, i])), [out]);
  const marks = ex ? pageMarks(ex, summary ? n - 1 : step) : [];
  const margins = ex && !summary ? marginPrims(ex, step) : [];
  const k = `${run}.${replay}.${step}`;

  // ---- Ink plan: shapes for this step at this size; durations kept for the step so a zoom never changes the pace.
  const durs = useMemo(() => new Map<string, number>(), [k]);
  const geoRef = useRef(geo);
  geoRef.current = geo;
  // A short arrow runs in stage pixels to the sheet: re-plan when the page or the sheet moves under it.
  const leads = ink && !!margin && !summary && !!ex?.steps[step]?.draw.some((p) => p.kind === 'arrow' && p.to.x > 1 && !!p.label);
  const crossKey = leads && geo?.lane ? `${Math.round(geo.page.x - geo.lane.x)},${Math.round(geo.page.y - geo.lane.y)},${geo.scroll},${geo.lane.h}` : '';
  const inkPlan = useMemo(() => {
    const g = geoRef.current;
    if (!ink || !ex || !g || sheetW < 40) return null;
    return planInk({ ex, step: summary ? n - 1 : step, summary, items, page: { ...g.page }, quarter, sheetW, sheet: margin && g.lane ? { ...g.lane, scroll: g.scroll } : null, font, durs });
    // Geometry enters by size (and, for a short arrow, by crossKey); scrolling alone only moves the layers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ink, ex, step, summary, items, geo?.page.w, geo?.page.h, !!geo, quarter, sheetW, margin, font, durs, crossKey]);
  const blocks: SheetBlock[] = inkPlan?.blocks ?? [];
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const tl = useMemo(() => {
    if (!inkPlan || !geo) return null;
    return buildTimeline(inkPlan.marks, { ...offsets.current, page: [geo.page.x, geo.page.y] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inkPlan]);

  // The renderer lives as long as its SVG layers.
  const [rv, setRv] = useState(0);
  useLayoutEffect(() => {
    if (!svgs.main || !svgs.marker) return;
    const q = (s: SVGSVGElement, a: string) => s.querySelector<SVGGElement>(`[data-ink="${a}"]`)!;
    const r = new InkRenderer(
      {
        page: q(svgs.main, 'page'),
        cross: q(svgs.main, 'cross'),
        pen: q(svgs.main, 'pen'),
        marker: q(svgs.marker, 'marker'),
        sheet: svgs.sheet ? q(svgs.sheet, 'sheet') : null,
        sheetPen: svgs.sheet ? q(svgs.sheet, 'pen') : null,
        blocks: blocksEl,
      },
      { more },
    );
    renderer.current = r;
    setRv((v) => v + 1);
    return () => {
      r.destroy();
      renderer.current = null;
    };
  }, [svgs, blocksEl, more]);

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
    if (geo) offsets.current.page = [geo.page.x, geo.page.y];
    r.place(offsets.current);
    r.frame(c.t, offsets.current, !still);
    // `geo` is read for the first frame only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inkPlan, tl, rv, k, still]);

  useEffect(() => {
    renderer.current?.focus(hot);
  }, [hot, rv]);
  // A step change drops a hover that belonged to the old picture.
  useEffect(() => setHot(null), [step, run]);

  // Read aloud (off for now, see READ_ALOUD): the drawing waits for the voice to start (or 1.5 s).
  const line = ex && !summary ? sayFor(ex, step) : null;
  useEffect(() => {
    const c = clock.current;
    if (!ink || !voice || !prefs.voice || !line?.fresh || !line.text || summary) {
      c.open = true;
      return;
    }
    c.open = still;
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

  // Bring the step's marks into sight: inside the reader's own scroller, then (phone) above the bottom sheet. Then
  // the sheet: on a laptop the step's note is lined up with its marks; on a phone it is scrolled into view.
  useEffect(() => {
    if (!ex || !stage) return;
    const t = window.setTimeout(() => {
      const g = geoRef.current;
      if (!g) return;
      const u = union(stepRects(ex, summary ? -1 : step, items, g.page, quarter));
      const smooth: ScrollBehavior = reduced() ? 'auto' : 'smooth';
      const vp = stage.querySelector<HTMLElement>('[data-reader-viewport]');
      const s = stage.getBoundingClientRect();
      if (u && vp && (u.y < g.view.y + 8 || u.y + u.h > g.view.y + g.view.h - 8)) {
        const room = Math.max(0, g.view.h - u.h);
        const want = u.y - g.view.y - Math.min(room / 2, 80);
        vp.scrollBy({ top: want, behavior: smooth });
      }
      const sc = scroller;
      const mine = blocksRef.current.filter((b) => b.step === step);
      // The summary: the whole idea is written last on the sheet; bring it into view.
      if (sc && summary) sc.scrollTo({ top: sc.scrollHeight, behavior: smooth });
      else if (sc && mine.length) {
        const top = mine[0].y;
        const bottom = mine[mine.length - 1].y + mine[mine.length - 1].h;
        // Only as far as the step's notes need to be seen: earlier notes stay in view above them while there is room
        // (the circled step numbers tie note and page; the sheet is never scrolled to line up with the marks).
        if (top < sc.scrollTop || bottom > sc.scrollTop + sc.clientHeight) {
          sc.scrollTo({ top: Math.max(0, Math.min(top - 8, bottom + 8 - sc.clientHeight)), behavior: smooth });
        }
      }
      if (!margin && panel.current && u) {
        const el = panel.current;
        requestAnimationFrame(() => {
          // The sheet has its final height by now (it is a fixed height once the tutor answered). Its top is taken
          // from layout, not its slide-in transform.
          const sheetTop = Math.min(el.getBoundingClientRect().top, window.innerHeight - el.offsetHeight);
          const g2 = geoRef.current ?? g;
          const v = stepRects(ex, summary ? -1 : step, items, g2.page, quarter);
          const uu = union(v) ?? u;
          const inView = Math.min(Math.max(uu.y, g2.view.y), g2.view.y + g2.view.h);
          const top = s.top + inView;
          const bottom = s.top + Math.min(uu.y + uu.h, g2.view.y + g2.view.h);
          if (bottom > sheetTop - 12 || top < 64) scrollerOf(stage).scrollBy({ top: top - Math.max(72, (sheetTop - (bottom - top)) / 2), behavior: smooth });
        });
      }
    }, 90);
    return () => window.clearTimeout(t);
    // Runs when the step (or the answer) changes, not on every frame of geometry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ex, step, run, replay, summary, stage, margin, scroller, !!inkPlan]);

  // Phone: room at the foot of the page's scroller so the page can scroll clear of the sheet.
  useEffect(() => {
    if (margin || !stage) return;
    const el = panel.current;
    const box = scrollerOf(stage);
    const prev = box.style.paddingBottom;
    const fit = () => {
      box.style.paddingBottom = `${Math.round(el?.getBoundingClientRect().height ?? 0)}px`;
    };
    fit();
    const ro = el ? new ResizeObserver(fit) : null;
    if (el) ro?.observe(el);
    return () => {
      ro?.disconnect();
      box.style.paddingBottom = prev;
    };
  }, [margin, stage]);

  // Hovering a note lights up the words it came from.
  const halo = useMemo(() => {
    if (hot === null || !ex || !geo) return [];
    return stepRects(ex, hot, items, { x: 0, y: 0, w: geo.page.w, h: geo.page.h }, quarter).filter((r) => r.w > 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hot, ex, items, geo?.page.w, geo?.page.h, quarter]);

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
                    <g transform={`translate(${geo.page.x} ${geo.page.y})`} data-explain-halo="">
                      {halo.map((r, i) => (
                        <rect key={i} x={r.x - 4} y={r.y - 3} width={r.w + 8} height={r.h + 6} rx={5} fill={more ? 'oklch(0.78 0.12 245)' : 'oklch(0.88 0.07 245)'} />
                      ))}
                    </g>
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

  const save = () => {
    if (!ex) return;
    setSaved(saveSheet(sheetEntry(ex, blocks, fileId, page)) ? 'yes' : 'failed');
  };

  // The summary's words are on the sheet; the caption only says so.
  const caption = summary ? (ink ? 'Every step, on one sheet. Save it to keep it on this device.' : ex?.explanation) : line?.text;
  const marked = ex && !summary ? markedLine(ex, step, (id) => items.get(id)?.str) : '';
  const speed = prefs.speed;
  const drawing = ink && busy && !still;

  // The speed menu: four choices, remembered.
  const speedMenu = ink && (
    <SpeedMenu
      speed={speed}
      open={menu}
      onToggle={() => setMenu((m) => !m)}
      onPick={(s) => {
        setPref({ speed: s });
        closeMenu(true);
      }}
      btnRef={speedBtn}
      menuRef={menuRef}
    />
  );

  const head = (
    <div className="flex items-center gap-2">
      {ex ? (
        <span className="min-w-0 flex-1 text-[13px] font-semibold text-ink-2" style={UI_NUM} data-explain-step={summary ? 'summary' : step + 1}>
          {summary ? 'Summary' : pending ? `Step ${step + 1}` : `Step ${step + 1} of ${n}`}
        </span>
      ) : (
        <h2 className="min-w-0 flex-1 text-[14px] font-semibold text-ink">{focus ? 'About the part you looped' : 'Explain this page'}</h2>
      )}
      {ex && speedMenu}
      <button type="button" onClick={onClose} aria-label="Close the explanation" title="Close (Esc)" className="hit grid h-11 w-11 shrink-0 place-items-center rounded-full border border-rule text-ink hoverable:border-ink-3">
        <RIcon name="close" size={16} />
      </button>
    </div>
  );

  // A looped question: its answer in words first, above the sheet.
  const focusAnswer = focus && ex && !summary ? <FocusAnswer question={asked ?? focus.question} answer={ex.explanation} phone={!margin} /> : null;

  // The notebook sheet: one continuous page down the margin, scrolling on its own.
  const sheet = ex && (
    <div
      ref={setScroller}
      data-explain-lane=""
      data-explain-sheet=""
      className="relative flex min-h-0 flex-1 flex-col overflow-y-auto"
      style={{
        minHeight: margin ? 0 : 96,
        borderRadius: 12,
        background: classic ? 'transparent' : INK.paper,
        // The notebook's margin rule, scrolling with the paper (the classic comparison keeps its old dark lane).
        backgroundImage: classic ? 'none' : `linear-gradient(to right, transparent ${SHEET_MARGIN}px, oklch(0.7 0.11 22 / 0.42) ${SHEET_MARGIN}px, oklch(0.7 0.11 22 / 0.42) ${SHEET_MARGIN + 1}px, transparent ${SHEET_MARGIN + 1}px)`,
        backgroundAttachment: 'local',
        color: 'oklch(0.3 0.02 260)',
        overscrollBehavior: 'contain',
      }}
    >
      <div style={{ position: 'relative', flex: summary && ink ? 'none' : '1 0 auto', height: inkPlan?.sheetH ?? 0 }}>
        {ink && (
          <svg ref={sheetRef} aria-hidden="true" width={sheetW} height={inkPlan?.sheetH ?? 0} style={{ position: 'absolute', left: 0, top: 0, display: 'block', overflow: 'visible' }}>
            <g data-ink="sheet" />
            <g data-ink="pen" />
          </svg>
        )}
        <SheetList blocks={blocks} step={step} summary={summary} hot={hot} more={more} onHot={setHot} listRef={setBlocksEl} />
        {classic && !margin && margins.length > 0 && (
          <div className="flex flex-col gap-2 p-2">
            {margins.map((p, i) => (
              <MarginBlock key={`${k}.${i}`} p={p} on k={k} delay={i * STEP_GAP_MS + 200} />
            ))}
          </div>
        )}
      </div>
      {summary && ink && ex && (
        // The sheet is the summary: every step's notes above, the whole idea in a few lines under them.
        <div style={{ padding: `4px 16px 16px ${SHEET_MARGIN + 10}px`, flex: '1 0 auto' }} data-explain-insum="">
          <p style={{ ...UI_NUM, margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: more ? 'oklch(0.3 0.08 258)' : 'oklch(0.48 0.09 258)' }}>In short</p>
          <p style={{ margin: '4px 0 0', font: '400 15px/1.45 Newsreader, Georgia, serif', color: 'oklch(0.27 0.03 258)' }}>{ex.explanation}</p>
        </div>
      )}
    </div>
  );

  // Under the finished sheet: keep it. Its own row, so it never covers what is written on the paper. Read back by
  // SavedSheetRow under the page and by Notes > Saved.
  const saveRow = summary && ink && (
    <div className="flex items-center gap-2">
      <span role="status" className="min-w-0 flex-1 text-[12.5px] text-ink-3">
        {saved === 'yes' ? 'Saved on this device. It shows under this page.' : saved === 'failed' ? 'Could not save on this device' : 'Kept on this device only'}
      </span>
      <button type="button" className="btn btn-primary" onClick={save} data-explain="save" aria-pressed={saved === 'yes'}>
        {saved === 'yes' && <RIcon name="check" size={14} />}
        {saved === 'yes' ? 'Saved to my notes' : 'Save to my notes'}
      </button>
    </div>
  );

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
          <p className="text-[14px] text-ink">{focus ? offText(out.state) : OFF_TEXT[out.state]}</p>
          {out.state === 'demo_page' && (fileId === DEMO_FILE ? (
            <button type="button" className="btn btn-secondary self-start" onClick={() => onPage(DEMO_PAGE)}>
              Go to page {DEMO_PAGE}
            </button>
          ) : (
            <Link to={`/notes/${DEMO_FILE}?page=${DEMO_PAGE}`} className="btn btn-secondary self-start">
              Open that page
            </Link>
          ))}
          {RETRYABLE.has(out.state) && (
            <button type="button" className="btn btn-secondary self-start" onClick={() => setRun((r) => r + 1)} data-explain="retry">
              Try again
            </button>
          )}
        </div>
      )}
      {ex && (
        <>
          <div>
            <p aria-live="polite" data-explain-caption="" className="text-[15px] leading-snug text-ink" onClick={ink ? skip : undefined}>
              {caption}
              {marked && <span className="sr-only"> {marked}</span>}
            </p>
            {!summary && ex.steps[step] && !ex.steps[step].draw.length && <p className="mt-1 text-[12.5px] text-ink-3">Nothing on the page to point at for this step.</p>}
            {ink && (
              <div aria-hidden="true" style={{ height: 2, marginTop: 10, borderRadius: 2, overflow: 'hidden', background: 'var(--rule)' }}>
                <div ref={bar} style={{ height: '100%', background: 'var(--ink-2)', transformOrigin: 'left center', transform: 'scaleX(0)' }} />
              </div>
            )}
          </div>
          {/* One fixed row: nothing in it appears, disappears or changes width between drawing and done. */}
          <Transport step={step} n={pending ? n + 1 : n} summary={summary} drawing={drawing} onBack={back} onFinish={skip} onReplay={summary ? fromTop : again} onNext={next} onDone={onClose} />
        </>
      )}
      {(ex || (out && RETRYABLE.has(out.state))) && (
        <form onSubmit={ask} className="flex items-center gap-2">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value.slice(0, 300))}
            placeholder={focus ? 'Ask more about this part' : 'Ask about this page'}
            aria-label="Ask the tutor about this page"
            className="h-11 min-w-0 flex-1 rounded-ctl border border-rule bg-paper px-3 text-[13px] text-ink outline-none focus:border-ink-2"
          />
          <button type="submit" className="btn btn-secondary" disabled={!question.trim()}>
            Ask
          </button>
        </form>
      )}
    </div>
  );

  if (margin) {
    return (
      <>
        {overlay}
        {createPortal(
          <div ref={panel} tabIndex={-1} role="region" aria-label="Explain this page" data-explain-panel="" className="flex h-full flex-col gap-3 p-3 outline-none">
            {head}
            {focusAnswer}
            {sheet || <div className="min-h-0 flex-1" />}
            {saveRow}
            {foot}
          </div>,
          margin,
        )}
      </>
    );
  }

  // Phone: the marks stay on the page; the sheet, caption and controls stack in a bottom sheet of fixed height.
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
          style={{ height: ex ? sheetMax : undefined, maxHeight: sheetMax, borderRadius: '22px 22px 0 0', boxShadow: '0 -12px 32px oklch(0 0 0 / 0.45)', paddingTop: 10, paddingBottom: 'max(14px, env(safe-area-inset-bottom))' }}
        >
          {head}
          {focusAnswer}
          {sheet}
          {saveRow}
          {foot}
        </div>,
        document.body,
      )}
    </>
  );
}

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import clsx from 'clsx';
import { supabaseClient } from '../../../data/api';
import { RIcon } from '../reader-icons';
import type { Doc } from '../PdfPage';
import type { Explanation, Prim } from './explain-core';
import { arrowPath, itemRect, markerPath, placePt, ringPath, underlinePath, union, type Rect } from './geometry';
import { blockHeight, marginPrims, pageMarks, stackLane, type Mark } from './player';
import { OFF_TEXT, PHASE_TEXT, runExplain, type DocLike, type Invoke, type Outcome, type Phase } from './explain-source';
import { DEMO_FILE, DEMO_PAGE } from './demo-script';
import type { PageItem } from './page-items';

/**
 * "Explain this page": the tutor plays its steps on the page. An SVG layer over the reader's stage (no pointer
 * events) draws each step's marks with a pen stroke; earlier steps stay, dimmed. On a laptop a margin column sits
 * beside the page: arrows cross into it, and labels, tables and graphs are written there, with the caption and the
 * controls at its foot. On a phone the same marks go on the page and the caption, controls and margin things stack
 * in a bottom sheet.
 *
 * Colours: the pen is a blue that keeps 3:1 against the white page and the dark margin; the marker is yellow under
 * a pen underline (yellow alone is not 3:1 on white); teal is only the Next button; copper only for "not sure".
 */

const PEN = 'oklch(0.56 0.19 256)';
const PEN_TEXT = 'oklch(0.45 0.17 258)';
const MARKER = 'oklch(0.89 0.16 98 / 0.55)';
const STEP_GAP_MS = 380;
const DRAW_MS = 520;

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

interface Geo {
  page: Rect;
  view: Rect;
  lane: Rect | null;
}
const sameGeo = (a: Geo | null, b: Geo | null) => JSON.stringify(a) === JSON.stringify(b);
const rel = (r: DOMRect, o: DOMRect): Rect => ({ x: Math.round(r.left - o.left), y: Math.round(r.top - o.top), w: Math.round(r.width), h: Math.round(r.height) });

/** Draws a stroke in (stroke-dashoffset 1 -> 0 on a pathLength of 1), or fades a block in, after `delay`. */
function useDraw<T extends Element>(on: boolean, delay: number, kind: 'stroke' | 'fade', key: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current as unknown as Element & { animate?: Element['animate'] };
    if (!on || !el?.animate || reduced()) return;
    const a =
      kind === 'stroke'
        ? el.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: DRAW_MS, delay, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' })
        : el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, delay, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' });
    return () => a.cancel();
    // `key` restarts the drawing (replay, step change).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, key]);
  return ref;
}

function Stroke({ d, color, width, on, delay, k, blend, cap = 'round' }: { d: string; color: string; width: number; on: boolean; delay: number; k: string; blend?: boolean; cap?: 'round' | 'butt' }) {
  const ref = useDraw<SVGPathElement>(on, delay, 'stroke', k);
  return (
    <path
      ref={ref}
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap={cap}
      strokeLinejoin="round"
      pathLength={1}
      strokeDasharray="1 1"
      strokeDashoffset={0}
      style={blend ? { mixBlendMode: 'multiply' } : undefined}
    />
  );
}

function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(' ')) {
    if (line && (line + ' ' + w).length > max) {
      out.push(line);
      line = w;
    } else line = line ? `${line} ${w}` : w;
  }
  if (line) out.push(line);
  return out.slice(0, 4);
}

function PageNote({ at, text, size, on, delay, k, right }: { at: { x: number; y: number }; text: string; size: number; on: boolean; delay: number; k: string; right: boolean }) {
  const ref = useDraw<SVGTextElement>(on, delay, 'fade', k);
  const lines = wrap(text, 26);
  return (
    <text
      ref={ref}
      x={at.x}
      y={at.y}
      fill={PEN_TEXT}
      stroke="white"
      strokeWidth={4}
      strokeLinejoin="round"
      paintOrder="stroke"
      textAnchor={right ? 'end' : 'start'}
      style={{ font: `italic 500 ${size}px Newsreader, Georgia, serif` }}
    >
      {lines.map((l, i) => (
        <tspan key={i} x={at.x} dy={i ? size * 1.15 : 0}>
          {l}
        </tspan>
      ))}
    </text>
  );
}

/** One mark on the page. */
function MarkView({ m, items, geo, quarter, k, laneEnd, dim }: { m: Mark; items: Map<string, PageItem>; geo: Geo; quarter: number; k: string; laneEnd?: { x: number; y: number }; dim: boolean }) {
  const rects = (ids: string[]) => ids.map((id) => items.get(id)).filter((i): i is PageItem => !!i).map((i) => itemRect(i.box, geo.page, quarter));
  const delay = m.order * STEP_GAP_MS;
  const on = m.current;
  const p = m.prim;
  const g = (children: ReactNode) => (
    <g data-mark={p.kind} data-step={m.step} style={{ opacity: dim ? 0.35 : 1, transition: 'opacity 200ms' }}>
      {children}
    </g>
  );
  switch (p.kind) {
    case 'highlight':
      return g(
        rects(p.items).map((r, i) => {
          const mk = markerPath(r);
          return (
            <g key={i}>
              <Stroke d={mk.d} color={MARKER} width={mk.width} on={on} delay={delay + i * 90} k={k} blend cap="butt" />
              <Stroke d={underlinePath(r)} color={PEN} width={2} on={on} delay={delay + i * 90 + 120} k={k} />
            </g>
          );
        }),
      );
    case 'circle': {
      const u = union(rects(p.items));
      return u ? g(<Stroke d={ringPath(u)} color={PEN} width={2.4} on={on} delay={delay} k={k} />) : null;
    }
    case 'arrow': {
      const from = union(rects([p.fromItem]));
      if (!from) return null;
      const to = laneEnd ?? placePt(p.to, geo.page, null, quarter);
      const a = arrowPath(from, to);
      return g(
        <>
          <Stroke d={a.d} color={PEN} width={2.2} on={on} delay={delay} k={k} />
          <Stroke d={a.head} color={PEN} width={2.2} on={on} delay={delay + DRAW_MS * 0.8} k={k} />
        </>,
      );
    }
    case 'note': {
      const at = placePt(p.at, geo.page, null, quarter);
      const size = Math.max(12, Math.min(18, geo.page.w * 0.026));
      return g(<PageNote at={at} text={p.text} size={size} on={on} delay={delay} k={k} right={at.x > geo.page.x + geo.page.w * 0.62} />);
    }
    default:
      return null;
  }
}

function MiniGraph({ p, on, k, delay }: { p: Extract<Prim, { kind: 'graph' }>; on: boolean; k: string; delay: number }) {
  const W = 240;
  const H = 140;
  const n = p.nodes.length;
  const pos = new Map(p.nodes.map((nd, i) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return [nd.id, { x: W / 2 + Math.cos(a) * (W / 2 - 28), y: H / 2 + Math.sin(a) * (H / 2 - 22) }];
  }));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W, maxHeight: 118, display: 'block' }} role="img" aria-label={`Graph: ${p.edges.map((e) => `${e[0]} to ${e[1]}${e[2] ? ` (${e[2]})` : ''}`).join(', ')}`}>
      {p.edges.map((e, i) => {
        const a = pos.get(e[0])!;
        const b = pos.get(e[1])!;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        return (
          <g key={i}>
            <Stroke d={`M${a.x} ${a.y} L${b.x} ${b.y}`} color="var(--ink-2)" width={1.6} on={on} delay={delay + i * 140} k={k} />
            {e[2] && (
              <text x={mx} y={my - 5} textAnchor="middle" fill="var(--ink)" stroke="var(--sheet)" strokeWidth={4} paintOrder="stroke" style={{ font: '500 12px "JetBrains Mono", Consolas, monospace' }}>
                {e[2]}
              </text>
            )}
          </g>
        );
      })}
      {p.nodes.map((nd) => {
        const c = pos.get(nd.id)!;
        return (
          <g key={nd.id}>
            <circle cx={c.x} cy={c.y} r={13} fill="var(--sunk)" stroke="var(--ink-2)" strokeWidth={1.4} />
            <text x={c.x} y={c.y + 4} textAnchor="middle" fill="var(--ink)" style={{ font: '600 12px Manrope, sans-serif' }}>
              {nd.label.slice(0, 3)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** A margin block: an arrow's label, a table, a graph or a margin note. */
function MarginBlock({ p, on, k, delay }: { p: Prim; on: boolean; k: string; delay: number }) {
  const ref = useDraw<HTMLDivElement>(on, delay, 'fade', k);
  let body: ReactNode = null;
  if (p.kind === 'arrow') body = <span className="text-[13px] text-ink">{p.label}</span>;
  if (p.kind === 'note') body = <span className="font-read text-[15px] italic text-ink">{p.text}</span>;
  if (p.kind === 'table')
    body = (
      <table className="w-full font-mono text-[12.5px] text-ink" style={{ borderCollapse: 'collapse' }}>
        <tbody>
          {p.rows.map((r, i) => (
            <tr key={i} style={{ borderTop: i ? '1px solid var(--rule)' : undefined }}>
              {r.map((c, j) => (
                <td key={j} className={i === 0 ? 'text-ink-2' : undefined} style={{ padding: '4px 6px' }}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  if (p.kind === 'graph') body = <MiniGraph p={p} on={on} k={k} delay={delay + 120} />;
  return (
    <div ref={ref} data-margin={p.kind} className="rounded-card border border-rule bg-sunk px-2.5 py-1.5" style={{ borderLeft: `3px solid ${PEN}` }}>
      {body}
    </div>
  );
}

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
}

type View = { kind: 'loading'; phases: Phase[] } | { kind: 'done'; out: Outcome };

export function ExplainLayer({ doc, fileId, page, topic, quarter, stage, margin, onClose, onPage }: ExplainLayerProps) {
  const [view, setView] = useState<View>({ kind: 'loading', phases: [] });
  const [step, setStep] = useState(0);
  const [run, setRun] = useState(0);
  const [replay, setReplay] = useState(0);
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState<string | undefined>(undefined);
  const [geo, setGeo] = useState<Geo | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  // The phone sheet takes at most 46% of the screen. Measured in JS: vh ignores the page zoom big screens get.
  const [sheetMax, setSheetMax] = useState(380);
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

  // Follow the page card every frame: zoom, fit, scroll and resize all move it.
  useEffect(() => {
    if (!stage) return;
    let raf = 0;
    let last: Geo | null = null;
    const tick = () => {
      const s = stage.getBoundingClientRect();
      const slot = stage.querySelector<HTMLElement>(`[data-page-slot="${page}"]`);
      const vp = stage.querySelector<HTMLElement>('[data-reader-viewport]');
      const lane = margin?.querySelector<HTMLElement>('[data-explain-lane]');
      const next: Geo | null = slot && vp ? { page: rel(slot.getBoundingClientRect(), s), view: rel(vp.getBoundingClientRect(), s), lane: lane ? rel(lane.getBoundingClientRect(), s) : null } : null;
      if (!sameGeo(next, last)) {
        last = next;
        setGeo(next);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [stage, margin, page]);

  const out = view.kind === 'done' ? view.out : null;
  const ex: Explanation | null = out?.state === 'ok' ? out.ex : null;
  const n = ex?.steps.length ?? 0;
  const summary = !!ex && step >= n;

  const next = useCallback(() => setStep((s) => Math.min(n, s + 1)), [n]);
  const back = useCallback(() => setStep((s) => Math.max(0, s - 1)), []);
  const again = useCallback(() => {
    setStep(0);
    setReplay((r) => r + 1);
  }, []);

  // Esc closes; arrows step through the explanation instead of turning the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) && e.key !== 'Escape') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      } else if (ex && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'ArrowRight') next();
        else back();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [ex, next, back]);

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
  }, []);

  const items = useMemo(() => new Map((out?.state === 'ok' ? out.items : []).map((i) => [i.id, i])), [out]);
  const marks = ex ? pageMarks(ex, summary ? n - 1 : step) : [];
  const margins = ex && !summary ? marginPrims(ex, step) : [];
  const k = `${run}.${replay}.${step}`;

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

  // Margin blocks: stacked in the lane next to where they point (laptop), or listed in the sheet (phone).
  const lane = geo?.lane ?? null;
  const placed = useMemo(() => {
    if (!geo || !lane) return [];
    const want = (p: Prim) => {
      const y = p.kind === 'arrow' ? p.to.y : p.kind === 'note' ? p.at.y : p.kind === 'table' || p.kind === 'graph' ? (p.at?.y ?? 0) : 0;
      return geo.page.y + y * geo.page.h;
    };
    const blocks = margins.map((p) => ({ want: want(p), h: blockHeight(p, lane.w - 16) }));
    const tops = stackLane(blocks, lane.y + 8, lane.y + lane.h - 8);
    return margins.map((p, i) => ({ p, top: tops[i], h: blocks[i].h }));
    // `margins` is derived from ex and step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, lane, ex, step, summary]);

  const laneEnd = (p: Prim) => {
    const b = placed.find((x) => x.p === p);
    return b && lane ? { x: lane.x + 8, y: b.top + Math.min(18, b.h / 2) } : undefined;
  };

  const overlay =
    stage && geo && ex
      ? createPortal(
          <div aria-hidden="true" data-explain-overlay="" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 15, overflow: 'hidden' }}>
            <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
              <defs>
                <clipPath id="explain-view">
                  <rect x={geo.view.x} y={geo.view.y} width={geo.view.w} height={geo.view.h} />
                </clipPath>
              </defs>
              <g clipPath="url(#explain-view)">
                {marks
                  .filter((m) => m.prim.kind !== 'arrow')
                  .map((m) => (
                    <MarkView key={`${m.step}.${m.order}`} m={m} items={items} geo={geo} quarter={quarter} k={k} dim={!summary && !m.current} />
                  ))}
              </g>
              {marks
                .filter((m) => m.prim.kind === 'arrow')
                .map((m) => (
                  <MarkView key={`${m.step}.${m.order}`} m={m} items={items} geo={geo} quarter={quarter} k={k} dim={!summary && !m.current} laneEnd={m.current ? laneEnd(m.prim) : undefined} />
                ))}
            </svg>
            {lane &&
              placed.map(({ p, top }, i) => (
                <div key={`${step}.${i}`} style={{ position: 'absolute', left: lane.x + 8, width: lane.w - 16, top }}>
                  <MarginBlock p={p} on k={k} delay={(ex.steps[step]?.draw.indexOf(p) ?? i) * STEP_GAP_MS + 200} />
                </div>
              ))}
          </div>,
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
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-[12px] text-ink-2" data-explain-step={summary ? 'summary' : step + 1}>
              {summary ? 'The whole idea' : `Step ${step + 1} of ${n}`}
            </span>
            {out?.state === 'ok' && out.cached && fileId !== DEMO_FILE && <span className="text-[12px] text-ink-3">saved earlier</span>}
          </div>
          <p aria-live="polite" data-explain-caption="" className="text-[15px] leading-snug text-ink">
            {summary ? ex.explanation : ex.steps[step]?.say}
          </p>
          {!summary && ex.steps[step] && !ex.steps[step].draw.length && (
            <p className="text-[12.5px]" style={{ color: 'var(--copper)' }}>Nothing on the page to point at for this step.</p>
          )}
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-secondary h-9 px-3 text-[12.5px]" onClick={back} disabled={step === 0} data-explain="back">
              Back
            </button>
            <button type="button" className="btn btn-tertiary h-9 px-2 text-[12.5px]" onClick={again} data-explain="replay">
              Replay
            </button>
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

  // Phone: the marks stay on the page; the caption, controls and margin things stack in a bottom sheet.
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
          {margins.length > 0 && (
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

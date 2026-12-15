import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import type { Explanation, Prim } from './explain-core';
import { arrowPath, itemRect, markerPath, placePt, ringPath, underlinePath, union, type Rect } from './geometry';
import { areaToBox, blockHeight, stackLane, type Mark } from './player';
import type { PageItem } from './page-items';

/**
 * The first look of "Explain this page", kept so the two can be compared side by side: the demo opens it with
 * ?explain=classic. Strokes draw in with a dash offset, notes and margin blocks fade in. Not used by the real build.
 *
 * Colours: the pen is a blue that keeps 3:1 against the white page and the dark margin; the marker is yellow under
 * a pen underline (yellow alone is not 3:1 on white).
 */

export const PEN = 'oklch(0.56 0.19 256)';
const PEN_TEXT = 'oklch(0.45 0.17 258)';
const MARKER = 'oklch(0.89 0.16 98 / 0.55)';
export const STEP_GAP_MS = 380;
const DRAW_MS = 520;

export const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export interface Geo {
  page: Rect;
  view: Rect;
  lane: Rect | null;
}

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
export function MarkView({ m, items, geo, quarter, k, laneEnd, dim }: { m: Mark; items: Map<string, PageItem>; geo: Geo; quarter: number; k: string; laneEnd?: { x: number; y: number }; dim: boolean }) {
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
    case 'area': {
      // Part of the picture with no words in it: a ring, or a plain box, round that area.
      const r = itemRect(areaToBox(p.box), geo.page, quarter);
      const n = (v: number) => Math.round(v * 10) / 10;
      const d = p.style === 'box' ? `M${n(r.x - 4)} ${n(r.y - 4)}h${n(r.w + 8)}v${n(r.h + 8)}h${n(-(r.w + 8))}Z` : ringPath(r);
      return g(<Stroke d={d} color={PEN} width={2.4} on={on} delay={delay} k={k} />);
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
export function MarginBlock({ p, on, k, delay }: { p: Prim; on: boolean; k: string; delay: number }) {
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
                <td key={j} className={i === 0 ? 'text-ink-2' : undefined} style={{ padding: '4px 6px', fontWeight: p.arrows?.some((a) => a[2] === i && a[3] === j) ? 600 : undefined }}>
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


/** The classic overlay: page marks in an SVG, margin blocks as cards in the lane. */
export function ClassicOverlay({ ex, step, summary, marks, margins, items, geo, quarter, k }: { ex: Explanation; step: number; summary: boolean; marks: Mark[]; margins: Prim[]; items: Map<string, PageItem>; geo: Geo; quarter: number; k: string }) {
  const lane = geo.lane;
  const placed = useMemo(() => {
    if (!lane) return [];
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
  return (
    <>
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
    </>
  );
}

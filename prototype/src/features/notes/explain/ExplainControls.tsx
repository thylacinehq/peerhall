import type { Ref } from 'react';
import { RIcon } from '../reader-icons';
import type { Prim } from './explain-core';
import { blockText } from './player';
import { SHEET_MARGIN, type SheetBlock } from './ink/plan';
import { INK, INK_MORE } from './ink/render';
import { SPEEDS, type Speed } from './ink/clock';

/**
 * The tutor's controls and the sheet's block list, as plain props-in markup (ExplainLayer owns the state), so their
 * shape is tested without a browser: the transport row never changes its buttons or their widths, the speed is a
 * labelled menu, every sheet block has a real text equivalent.
 */

export const UI_NUM = { fontVariantNumeric: 'tabular-nums' } as const;
/** Fixed widths: the row never reflows between drawing and done, or on the last step. */
export const REPLAY_W = 92;
export const NEXT_W = 112;

/** Back · Finish/Replay · Next. One row, the same three buttons at the same widths in every state. */
export function Transport({ step, n, summary, drawing, onBack, onFinish, onReplay, onNext, onDone }: { step: number; n: number; summary: boolean; drawing: boolean; onBack: () => void; onFinish: () => void; onReplay: () => void; onNext: () => void; onDone: () => void }) {
  return (
    <div className="flex items-center gap-2" data-explain-transport="">
      <button type="button" className="btn btn-secondary" onClick={onBack} disabled={step === 0} data-explain="back">
        Back
      </button>
      <button
        type="button"
        className="btn btn-tertiary"
        style={{ width: REPLAY_W }}
        onClick={drawing ? onFinish : onReplay}
        data-explain="replay"
        data-state={drawing ? 'drawing' : 'done'}
        title={drawing ? 'Finish the drawing (Space)' : summary ? 'Play from the start' : 'Draw this step again'}
      >
        {drawing ? 'Finish' : 'Replay'}
      </button>
      <span className="flex-1" />
      {summary ? (
        <button type="button" className="btn btn-secondary" style={{ width: NEXT_W }} onClick={onDone} data-explain="next">
          Done
        </button>
      ) : (
        <button type="button" className="btn btn-primary" style={{ width: NEXT_W }} onClick={onNext} data-explain="next">
          {step === n - 1 ? 'Sum it up' : 'Next'}
        </button>
      )}
    </div>
  );
}

/** "Speed 1x": a labelled menu button with the four speeds. */
export function SpeedMenu({ speed, open, onToggle, onPick, btnRef, menuRef }: { speed: Speed; open: boolean; onToggle: () => void; onPick: (s: Speed) => void; btnRef?: Ref<HTMLButtonElement>; menuRef?: Ref<HTMLDivElement> }) {
  return (
    <div className="relative">
      <button ref={btnRef} type="button" className="btn btn-tertiary" aria-haspopup="menu" aria-expanded={open} onClick={onToggle} data-explain="speed" style={UI_NUM}>
        Speed {speed}x
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Drawing speed"
          className="absolute right-0 z-10 flex flex-col border border-rule bg-sheet"
          style={{ top: '100%', marginTop: 4, minWidth: 132, padding: 4, borderRadius: 14, boxShadow: '0 12px 32px oklch(0 0 0 / 0.4)' }}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=menuitemradio]')];
            const i = all.indexOf(document.activeElement as HTMLElement);
            all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
          }}
        >
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              role="menuitemradio"
              aria-checked={s === speed}
              className="hit flex items-center gap-2 px-3 text-[13px] text-ink"
              style={{ ...UI_NUM, height: 44, borderRadius: 10, background: s === speed ? 'var(--sunk)' : undefined }}
              onClick={() => onPick(s)}
            >
              <span style={{ width: 14, display: 'grid' }}>{s === speed && <RIcon name="check" size={14} />}</span>
              {s}x
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A sheet block's text equivalent: a real (visually hidden) table for a table, words for the rest. */
export function BlockText({ p, n }: { p: Prim; n: number }) {
  if (p.kind === 'table')
    return (
      <table className="sr-only">
        <caption>Step {n}, a table</caption>
        <tbody>
          {p.rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (i === 0 ? <th key={j}>{c}</th> : <td key={j}>{c}</td>))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  return (
    <span className="sr-only">
      Step {n}
      {p.kind === 'graph' ? ', a drawing' : ', a note'}: {blockText(p)}
    </span>
  );
}

/**
 * The sheet's blocks as a list over the ink: each is a hover and focus target that lights up its marks on the page,
 * carries its step number in the notebook's margin, circled like the number beside its marks on the page (dimmed
 * with its step), and its text equivalent.
 */
export function SheetList({ blocks, step, summary, hot, more, onHot, listRef }: { blocks: readonly SheetBlock[]; step: number; summary: boolean; hot: number | null; more: boolean; onHot: (s: number | null) => void; listRef?: Ref<HTMLOListElement> }) {
  const quiet = more ? INK_MORE.sheetQuiet : INK.sheetQuiet;
  const leave = (s: number) => onHot(hot === s ? null : hot);
  return (
    <ol ref={listRef} aria-label="The tutor's notes so far" style={{ position: 'absolute', inset: 0, margin: 0, padding: 0, listStyle: 'none' }}>
      {blocks.map((b) => {
        const lit = hot === b.step;
        const dim = !summary && b.step < step && !lit;
        return (
          <li
            key={b.id}
            data-block={b.id}
            data-block-step={b.step + 1}
            data-dim={dim ? '' : undefined}
            tabIndex={0}
            onPointerEnter={() => onHot(b.step)}
            onPointerLeave={() => leave(b.step)}
            onFocus={() => onHot(b.step)}
            onBlur={() => leave(b.step)}
            style={{ position: 'absolute', left: 4, right: 4, top: b.y - 3, height: b.h + 6, borderRadius: 8, background: lit ? 'oklch(0.56 0.19 256 / 0.08)' : 'transparent', transition: 'background-color 120ms linear' }}
          >
            {b.first && (
              <span
                aria-hidden="true"
                style={{ ...UI_NUM, position: 'absolute', left: (SHEET_MARGIN - 4 - 20) / 2, width: 20, height: 20, top: 7, boxSizing: 'border-box', border: '1.5px solid currentColor', borderRadius: 999, textAlign: 'center', fontSize: 12, fontWeight: 700, lineHeight: '17px', color: more ? 'oklch(0.3 0.08 258)' : 'oklch(0.48 0.09 258)', opacity: dim ? quiet : 1, transition: 'opacity 200ms linear' }}
              >
                {b.step + 1}
              </span>
            )}
            <BlockText p={b.prim} n={b.step + 1} />
          </li>
        );
      })}
    </ol>
  );
}

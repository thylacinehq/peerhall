import { useEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { RIcon, type ReaderIcon } from './reader-icons';
import { ZOOM_PRESETS, parsePageInput, type FitMode, type View } from './reader-math';

/** Cmd on Apple keyboards, Ctrl elsewhere, for the tooltips. */
const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd' : 'Ctrl';

const BTN =
  'hit grid h-9 w-9 shrink-0 place-items-center rounded-full border border-rule text-ink transition-colors hoverable:border-ink-3 disabled:opacity-40 disabled:hoverable:border-rule [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11';

export function IconBtn({ icon, label, tip, onClick, disabled, pressed, flip, keys, data }: { icon: ReaderIcon; label: string; tip: string; onClick: () => void; disabled?: boolean; pressed?: boolean; flip?: boolean; keys?: string; data?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} aria-pressed={pressed} aria-keyshortcuts={keys} title={tip} data-reader={data} className={clsx(BTN, pressed && 'border-ink-2 bg-paper')}>
      <RIcon name={icon} size={16} className={flip ? 'rotate-180' : undefined} />
    </button>
  );
}

/** A small dropdown: closes on Escape, on a click outside, and moves focus with the arrow keys. */
function Popover({ open, onClose, align = 'left', label, children }: { open: boolean; onClose: () => void; align?: 'left' | 'right'; label: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!box.current?.parentElement?.contains(e.target as Node)) closeRef.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
    };
    document.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key, true);
    box.current?.querySelector<HTMLElement>('[aria-checked="true"], button')?.focus();
    return () => {
      document.removeEventListener('pointerdown', down);
      window.removeEventListener('keydown', key, true);
    };
  }, [open]);
  if (!open) return null;
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = Array.from(box.current?.querySelectorAll<HTMLElement>('button') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };
  return (
    <div
      ref={box}
      role="menu"
      aria-label={label}
      onKeyDown={move}
      className={clsx(
        'anim-appear absolute top-full z-30 mt-1.5 min-w-[11rem] rounded-[14px] border border-rule bg-sheet p-1.5 shadow-[0_12px_32px_oklch(0_0_0/0.45)]',
        align === 'right' ? 'right-0' : 'left-0',
      )}
    >
      {children}
    </div>
  );
}

function Item({ children, onClick, checked, kbd }: { children: ReactNode; onClick: () => void; checked?: boolean; kbd?: string }) {
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      onClick={onClick}
      className="flex min-h-9 w-full items-center gap-2 rounded-[10px] px-2.5 text-left text-[13px] hoverable:bg-paper focus-visible:bg-paper [@media(pointer:coarse)]:min-h-11"
    >
      <span className="grid w-4 place-items-center">{checked && <RIcon name="check" size={14} />}</span>
      <span className="flex-1">{children}</span>
      {kbd && <span className="font-mono text-[12px] text-ink-3">{kbd}</span>}
    </button>
  );
}

export interface ToolbarProps {
  page: number;
  total: number;
  onPage: (p: number) => void;
  scale: number;
  fit: FitMode | null;
  /** Called from the zoom menu: a fit mode or a chosen percent. These are the choices the reader remembers. */
  onPick: (z: FitMode | number) => void;
  onStep: (dir: 1 | -1) => void;
  view: View;
  onView: (v: View) => void;
  onRotate: () => void;
  thumbs: boolean;
  onThumbs: () => void;
  onPresent: () => void;
  /** False until the first page is drawn: the zoom reads "Fit" instead of a number that is about to change. */
  measured?: boolean;
  /** Opens or closes the find bar. */
  onFind: () => void;
  finding: boolean;
  /** "Explain this page": absent when the feature is not shown to this person. */
  onExplain?: () => void;
  explaining?: boolean;
  /** Lasso-to-ask: loop part of the page and ask about it. Shown with Explain. */
  onLasso?: () => void;
  lassoing?: boolean;
}

const FIT_TIP = { page: 'Fit page (whole page)', width: 'Fit width' } as const;

/**
 * Fit page / fit width, always in sight (founder 2026-12-14: the two lived only in the zoom menu and he could not
 * find them). The one in use is filled with ink; pinch, wheel, +/- and a picked percent leave both unfilled.
 * Narrow bars get one button that switches to the other mode, named for what it does.
 */
function FitSwitch({ fit, onPick, roomy }: { fit: FitMode | null; onPick: (m: FitMode) => void; roomy: boolean }) {
  if (!roomy) {
    const next: FitMode = fit === 'page' ? 'width' : 'page';
    return (
      <button
        type="button"
        onClick={() => onPick(next)}
        aria-label={`${FIT_TIP[next]}${fit ? `. Now fit ${fit}` : ''}`}
        title={FIT_TIP[next]}
        className="hit flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-rule px-2.5 text-[12.5px] text-ink hoverable:border-ink-3 [@media(pointer:coarse)]:h-11"
      >
        <RIcon name={next === 'page' ? 'fitPage' : 'fitWidth'} size={16} />
        {next === 'page' ? 'Page' : 'Width'}
      </button>
    );
  }
  return (
    <div role="group" aria-label="Fit" className="flex h-9 shrink-0 items-center gap-0.5 rounded-full border border-rule p-0.5 [@media(pointer:coarse)]:h-11">
      {(['page', 'width'] as const).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={fit === m}
          aria-label={`Fit ${m}`}
          title={FIT_TIP[m]}
          onClick={() => onPick(m)}
          className={clsx('hit flex h-full items-center gap-1.5 rounded-full px-2.5 text-[12.5px]', fit === m ? 'bg-ink text-paper' : 'text-ink-2 hoverable:text-ink')}
        >
          <RIcon name={m === 'page' ? 'fitPage' : 'fitWidth'} size={14} />
          {m === 'page' ? 'Page' : 'Width'}
        </button>
      ))}
    </div>
  );
}

export function ReaderToolbar(t: ToolbarProps) {
  const bar = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);
  const [roomy, setRoomy] = useState(true);
  const [menu, setMenu] = useState<'zoom' | 'more' | null>(null);
  const close = () => setMenu(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setWide(el.clientWidth >= 520);
      setRoomy(el.clientWidth >= 680);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pct = Math.round(t.scale * 100);
  // Key hints only where there is a keyboard to press them (a phone showed "F").
  const fine = typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
  const near = (p: number) => !t.fit && Math.abs(t.scale - p) < 0.005;

  return (
    <div ref={bar} className="flex flex-wrap items-center gap-x-2 gap-y-1.5" role="toolbar" aria-label="PDF controls">
      <div className="flex items-center gap-1.5">
        <IconBtn icon="chevron" label="Previous page" tip="Previous page (Left arrow)" flip onClick={() => t.onPage(t.page - 1)} disabled={t.page <= 1} />
        <PageBox page={t.page} total={t.total} onPage={t.onPage} />
        <IconBtn icon="chevron" label="Next page" tip="Next page (Right arrow)" onClick={() => t.onPage(t.page + 1)} disabled={t.page >= t.total} />
      </div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
        <FitSwitch fit={t.fit} onPick={t.onPick} roomy={roomy} />
        <div className="flex items-center gap-1">
          <IconBtn icon="minus" label="Zoom out" tip={`Zoom out (${MOD} -)`} onClick={() => t.onStep(-1)} disabled={t.scale <= 0.251} />
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menu === 'zoom'}
              aria-label={`Zoom ${t.measured === false ? 'fit' : `${pct}%`}${t.fit ? `, fit ${t.fit}` : ''}. Choose a zoom level`}
              title={`Zoom level (${MOD} 0 fits the page)`}
              onClick={() => setMenu(menu === 'zoom' ? null : 'zoom')}
              className="hit flex h-9 min-w-[4.25rem] items-center justify-center gap-1 rounded-full border border-rule px-2.5 font-mono text-[12.5px] hoverable:border-ink-3 [@media(pointer:coarse)]:h-11"
            >
              <span className="tabular-nums">{t.measured === false ? 'Fit' : `${pct}%`}</span>
              <RIcon name="down" size={12} className="text-ink-2" />
            </button>
            <Popover open={menu === 'zoom'} onClose={close} label="Zoom level">
              <Item checked={t.fit === 'page'} onClick={() => (t.onPick('page'), close())} kbd={`${MOD} 0`}>
                Fit page
              </Item>
              <Item checked={t.fit === 'width'} onClick={() => (t.onPick('width'), close())}>
                Fit width
              </Item>
              <div className="my-1 h-px bg-rule" role="separator" />
              {ZOOM_PRESETS.map((p) => (
                <Item key={p} checked={near(p)} onClick={() => (t.onPick(p), close())}>
                  {Math.round(p * 100)}%
                </Item>
              ))}
            </Popover>
          </div>
          <IconBtn icon="plus" label="Zoom in" tip={`Zoom in (${MOD} +)`} onClick={() => t.onStep(1)} disabled={t.scale >= 3.999} />
        </div>
        <IconBtn icon="find" label="Find in this PDF" tip={`Find in this PDF (${MOD} F)`} keys="Control+F Meta+F" onClick={t.onFind} pressed={t.finding} data="find" />
        {t.onExplain && <IconBtn icon="explain" label="Explain this page" tip="Explain this page (E)" keys="E" onClick={t.onExplain} pressed={t.explaining} data="explain" />}
        {t.onLasso && <IconBtn icon="lasso" label="Ask about part of the page" tip="Loop part of the page to ask about it (L)" keys="L" onClick={t.onLasso} pressed={t.lassoing} data="lasso" />}
        {wide ? (
          <div className="flex items-center gap-1">
            <IconBtn
              icon={t.view === 'continuous' ? 'stack' : 'single'}
              label={t.view === 'continuous' ? 'Show one page at a time' : 'Scroll through all pages'}
              tip={t.view === 'continuous' ? 'Continuous scroll. Click for one page at a time' : 'One page at a time. Click for continuous scroll'}
              onClick={() => t.onView(t.view === 'continuous' ? 'single' : 'continuous')}
            />
            <IconBtn icon="rotate" label="Rotate page" tip="Rotate 90 degrees" onClick={t.onRotate} />
            <IconBtn icon="grid" label="Thumbnails" tip="Page thumbnails" onClick={t.onThumbs} pressed={t.thumbs} />
            <IconBtn icon="present" label="Present" tip="Present full screen (F)" onClick={t.onPresent} />
          </div>
        ) : (
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menu === 'more'}
              aria-label="More reader controls"
              title="More: view, rotate, thumbnails, present"
              onClick={() => setMenu(menu === 'more' ? null : 'more')}
              className={clsx(BTN, menu === 'more' && 'border-ink-2 bg-paper')}
            >
              <RIcon name="more" size={18} />
            </button>
            <Popover open={menu === 'more'} onClose={close} align="right" label="More reader controls">
              <Item checked={t.view === 'continuous'} onClick={() => (t.onView('continuous'), close())}>
                Scroll through pages
              </Item>
              <Item checked={t.view === 'single'} onClick={() => (t.onView('single'), close())}>
                One page at a time
              </Item>
              <div className="my-1 h-px bg-rule" role="separator" />
              <Item onClick={() => (t.onRotate(), close())}>Rotate 90 degrees</Item>
              <Item checked={t.thumbs} onClick={() => (t.onThumbs(), close())}>
                Thumbnails
              </Item>
              <Item onClick={() => (t.onPresent(), close())} kbd={fine ? 'F' : undefined}>
                Present
              </Item>
            </Popover>
          </div>
        )}
      </div>
    </div>
  );
}

/** The page number you can type into. Enter jumps; a bad entry puts the real page number back. */
function PageBox({ page, total, onPage }: { page: number; total: number; onPage: (p: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const digits = Math.max(2, String(total).length);
  const commit = () => {
    const n = draft === null ? null : parsePageInput(draft, total);
    if (n !== null) onPage(n);
    setDraft(null);
  };
  return (
    <label className="flex shrink-0 items-center gap-1.5 font-mono text-[13px]" title="Go to page (type a number, then Enter)">
      <span className="sr-only">Page number</span>
      <input
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={`Page number, of ${total}`}
        value={draft ?? String(page)}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
            ref.current?.blur();
          } else if (e.key === 'Escape') {
            setDraft(null);
            ref.current?.blur();
          }
        }}
        style={{ width: `${digits + 1.5}ch` }}
        className="h-9 rounded-[10px] border border-rule bg-paper px-1 text-center text-ink outline-none focus:border-ink-2 [@media(pointer:coarse)]:h-11"
      />
      <span className="whitespace-nowrap text-ink-2">/ {total}</span>
    </label>
  );
}

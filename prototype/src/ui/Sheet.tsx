import { useBackCloses } from './back-closes';
import { isTopModal, openModal, tabStops } from './modal-stack';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';
const FIELDS = 'input:not([disabled]):not([type="hidden"]),textarea:not([disabled]),select:not([disabled])';
/** The sheet's exit, --dur-release. */
export const SHEET_EXIT_MS = 160;

/**
 * Bottom sheet on phone, right-hand panel on laptop. Escape or the scrim closes it.
 * One sheet at a time (the store holds which).
 */
export function Sheet({
  title,
  kicker,
  onClose,
  children,
  footer,
  wide = false,
  dismissable = true,
}: {
  title: ReactNode;
  kicker?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** False for a legal gate with no "Not now": Escape and the scrim then do nothing. */
  dismissable?: boolean;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  // Callers often pass a new onClose each render; a ref keeps the focus setup below from re-running (and
  // yanking focus back to the panel) on every parent render.
  const close = useRef(onClose);
  close.current = onClose;
  const canDismiss = useRef(dismissable);
  canDismiss.current = dismissable;
  const [leaving, setLeaving] = useState(false);
  // Every sheet has an exit: it slides away (--dur-release), then the owner unmounts it.
  const left = useRef(false);
  const requestClose = useCallback(() => {
    if (left.current) return;
    left.current = true;
    setLeaving(true);
    window.setTimeout(() => close.current(), SHEET_EXIT_MS);
  }, []);
  useBackCloses(requestClose, dismissable);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const p = panel.current;
    // Focus moves in: the marked safe action, else the first field (fine pointers only, so a phone keyboard does
    // not jump up over the sheet), else the panel itself.
    const fine = !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    const first = p?.querySelector<HTMLElement>('[data-autofocus]') ?? (fine ? p?.querySelector<HTMLElement>(FIELDS) : null);
    (first ?? p)?.focus();
    // The page behind cannot be reached by Tab or a screen reader while the sheet is open.
    const modal = openModal();
    const onKey = (e: KeyboardEvent) => {
      // A modal opened over this one owns the keyboard.
      if (!isTopModal(modal.id) || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (canDismiss.current) requestClose();
        return;
      }
      if (e.key !== 'Tab' || !p) return;
      // Keep Tab inside the sheet.
      const items = tabStops([...p.querySelectorAll<HTMLElement>(FOCUSABLE)]);
      if (items.length === 0) return e.preventDefault();
      const head = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === head || document.activeElement === p)) (e.preventDefault(), last.focus());
      else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), head.focus());
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      modal.close();
      before?.focus?.();
    };
  }, [requestClose]);

  // Portal to body: a sheet opened inside an animated card would otherwise be positioned against that card.
  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <button
        aria-label="Close"
        tabIndex={-1}
        onClick={() => dismissable && requestClose()}
        className={`${leaving ? 'anim-exit' : 'anim-appear'} absolute inset-0 bg-[oklch(0_0_0/0.75)] backdrop-blur-[4px]`}
      />
      <div
        ref={panel}
        tabIndex={-1}
        className={`outline-none ${leaving ? 'anim-sheet-out' : 'anim-sheet'} absolute inset-x-0 bottom-0 flex max-h-[calc(88dvh/var(--zoom))] flex-col rounded-t-[14px] bg-sheet shadow-[0_-12px_40px_-12px_oklch(0.2_0.01_70/0.35)] lg:bottom-auto lg:top-4 lg:left-auto lg:right-4 lg:max-h-[calc(100dvh/var(--zoom)-2rem)] lg:rounded-tile lg:border lg:border-rule ${wide ? 'lg:w-[520px]' : 'lg:w-[460px]'}`}
      >
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-rule lg:hidden" aria-hidden="true" />
        <header className="flex items-start gap-3 border-b border-rule px-5 pb-3 pt-3 lg:pt-5">
          <div className="min-w-0 flex-1">
            {kicker && <div className="mb-1">{kicker}</div>}
            <h2 id={titleId} className="text-[16px] font-semibold leading-snug text-ink">{title}</h2>
          </div>
          {dismissable && (
            <button
              onClick={requestClose}
              aria-label="Close"
              className="hit -mr-2 grid h-9 w-9 shrink-0 place-items-center rounded-ctl text-ink-2 hoverable:bg-sunk"
            >
              <Icon name="close" size={18} />
            </button>
          )}
        </header>
        <div className={`min-h-0 flex-1 overflow-y-auto ${footer ? 'pb-10' : ''}`}>{children}</div>
        {footer && (
          <div className="relative border-t border-rule px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-8 h-8" style={{ background: 'linear-gradient(to top, var(--sheet), transparent)' }} />
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

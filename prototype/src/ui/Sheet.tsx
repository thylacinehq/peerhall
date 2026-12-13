import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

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
}: {
  title: ReactNode;
  kicker?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onClose();
      if (e.key !== 'Tab' || !panel.current) return;
      // Keep Tab inside the sheet.
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return e.preventDefault();
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) (e.preventDefault(), last.focus());
      else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.();
    };
  }, [onClose]);

  // Portal to body: a sheet opened inside an animated card would otherwise be positioned against that card.
  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <button
        aria-label="Close"
        onClick={onClose}
        className="anim-appear absolute inset-0 bg-[oklch(0_0_0/0.75)] backdrop-blur-[4px]"
      />
      <div
        ref={panel}
        tabIndex={-1}
        className={`outline-none anim-sheet absolute inset-x-0 bottom-0 flex max-h-[calc(88dvh/var(--zoom))] flex-col rounded-t-[14px] bg-sheet shadow-[0_-12px_40px_-12px_oklch(0.2_0.01_70/0.35)] lg:bottom-auto lg:top-4 lg:left-auto lg:right-4 lg:max-h-[calc(100dvh/var(--zoom)-2rem)] lg:rounded-tile lg:border lg:border-rule ${wide ? 'lg:w-[520px]' : 'lg:w-[460px]'}`}
      >
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-rule lg:hidden" aria-hidden="true" />
        <header className="flex items-start gap-3 border-b border-rule px-5 pb-3 pt-3 lg:pt-5">
          <div className="min-w-0 flex-1">
            {kicker && <div className="mb-1">{kicker}</div>}
            <h2 id={titleId} className="text-[16px] font-semibold leading-snug text-ink">{title}</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="hit -mr-2 grid h-9 w-9 shrink-0 place-items-center rounded-ctl text-ink-2 hover:bg-sunk"
          >
            <Icon name="close" size={18} />
          </button>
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

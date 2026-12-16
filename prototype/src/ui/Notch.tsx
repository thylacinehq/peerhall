import clsx from 'clsx';

/**
 * The Margin Notch: a copper mark on a module that has something attached, with a mono count.
 * Modules with nothing attached show no notch. Tap opens the margin for that module.
 */
export function Notch({
  due,
  kept,
  doubts,
  files = 0,
  onOpen,
  active = false,
}: {
  due: number;
  kept: number;
  doubts: number;
  /** Files placed on the module. */
  files?: number;
  onOpen: () => void;
  active?: boolean;
}) {
  const parts = [
    due ? `${due} due` : '',
    kept ? `${kept} kept` : '',
    doubts ? `${doubts} doubt${doubts === 1 ? '' : 's'}` : '',
    files ? `${files} file${files === 1 ? '' : 's'}` : '',
  ].filter(Boolean);
  if (!parts.length) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open the margin: ${parts.join(', ')}`}
      className={clsx(
        'hit group inline-flex h-7 items-center gap-2 rounded-r-[5px] pr-2.5 font-mono text-[12px] transition-colors',
        active ? 'bg-copper-soft text-copper-ink' : 'text-copper-ink hoverable:bg-copper-soft',
      )}
    >
      {/* the notch itself: a cut tab, like a page marker */}
      <svg width="10" height="28" viewBox="0 0 10 28" aria-hidden="true" className="shrink-0">
        <path d="M0 0 H10 V28 H0 L5 14 Z" fill="var(--copper)" />
      </svg>
      <span>{parts.join(' · ')}</span>
    </button>
  );
}

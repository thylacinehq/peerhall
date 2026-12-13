import clsx from 'clsx';

/**
 * The Stamp: one trust mark that means the same thing everywhere (kept answers, tutor output,
 * imported notices). It replaces every "AI sparkle". Tap it to see where something came from.
 */
export type StampKind = 'kept' | 'checked' | 'not-in-sources' | 'from-class' | 'unconfirmed';

const LABEL: Record<StampKind, string> = {
  kept: 'Kept',
  checked: 'Checked by a teacher',
  'not-in-sources': 'Not in your sources',
  'from-class': 'From your class',
  unconfirmed: 'Unconfirmed',
};

export function Stamp({
  kind,
  onClick,
  className,
  animate = true,
}: {
  kind: StampKind;
  onClick?: () => void;
  className?: string;
  animate?: boolean;
}) {
  const quiet = kind === 'unconfirmed' || kind === 'from-class';
  const cls = clsx(
    'inline-flex h-[20px] shrink-0 items-center whitespace-nowrap rounded-[3px] border px-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em]',
    quiet ? 'border-rule text-ink-2' : 'border-copper text-copper-ink',
    kind === 'not-in-sources' && 'border-dashed',
    animate ? 'anim-stamp' : '[transform:rotate(-2deg)]',
    onClick && 'cursor-pointer hoverable:bg-copper-soft',
    className,
  );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cls} title="Where this came from">
        {LABEL[kind]}
      </button>
    );
  return <span className={cls}>{LABEL[kind]}</span>;
}

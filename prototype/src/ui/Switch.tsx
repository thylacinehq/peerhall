import clsx from 'clsx';

/**
 * The one on/off switch (me-settings.md, "Consent switch"). Off: sunk track, an ink-3 thumb you can see.
 * On: teal track, paper thumb. The thumb slides on transform (--dur-release, --ease-settle), never on `left`.
 */
export function Switch({
  on,
  onChange,
  labelledBy,
  disabled,
  title,
}: {
  on: boolean;
  onChange: (next: boolean) => void;
  labelledBy: string;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelledBy}
      disabled={disabled}
      title={title}
      onClick={() => onChange(!on)}
      className={clsx(
        'hit relative mt-0.5 h-7 w-12 shrink-0 rounded-full border disabled:cursor-not-allowed disabled:opacity-60',
        on ? 'border-verdigris bg-verdigris' : 'border-rule bg-sunk hoverable:border-ink-3',
      )}
    >
      <span
        aria-hidden="true"
        className={clsx(
          'switch-thumb absolute left-0.5 top-0.5 h-5 w-5 rounded-full',
          on ? 'translate-x-5 bg-paper' : 'bg-ink-3',
        )}
      />
    </button>
  );
}

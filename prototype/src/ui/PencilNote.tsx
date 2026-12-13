import { useState } from 'react';
import clsx from 'clsx';
import type { PencilNote as Note } from '../data/store';

/**
 * The Pencil Note: the guide's one line a day. Italic serif, with a pencil underline drawn
 * under the one phrase that matters. One task, one "Not today" with no penalty, and a
 * "why this?" that shows the guide's reasoning. No streaks, no confetti, no chat bubble.
 */
export function PencilNote({
  note,
  onStart,
  onNotToday,
  bare,
  size = "lg",
}: {
  note: Note;
  /** inside a tile that already says "Your guide" */
  bare?: boolean;
  size?: "lg" | "sm";
  onStart?: () => void;
  onNotToday?: () => void;
}) {
  const [why, setWhy] = useState(false);
  const folded = note.state === 'folded';
  return (
    <section
      aria-label="Your guide's note for today"
      className={clsx('anim-appear', folded && 'opacity-80')}
    >
      <p className={clsx('label-caps flex items-center gap-2 text-ink-3', bare && 'sr-only')}>
        <span>Your guide</span>
        {note.state === 'concern' && <span className="text-copper-ink">· exam is close</span>}
      </p>
      <p className={clsx("mt-2 max-w-[34ch] font-read italic", size === "sm" ? "text-[1.3rem]" : "text-[clamp(1.3rem,1.05rem+1.1vw,1.7rem)]")} style={{ lineHeight: 1.3, letterSpacing: "-0.01em", color: "var(--ink)" }}>
        {note.before}
        <span className="relative whitespace-nowrap text-copper-ink">
          {note.mark}
          <svg
            aria-hidden="true"
            className="absolute -bottom-1.5 left-0 h-2.5 w-full overflow-visible"
            viewBox="0 0 100 10"
            preserveAspectRatio="none"
          >
            <path
              className="pencil-line"
              pathLength={1}
              d="M1 6.5 C 18 4.2, 34 7.6, 52 5.4 S 84 4.4, 99 6"
              fill="none"
              stroke="var(--copper)"
              strokeWidth="1.6"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </span>
        {note.after}
      </p>

      {!folded && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {onStart && note.state !== 'tick' && (
            <button
              onClick={onStart}
              className="btn btn-primary"
            >
              Start{note.minutes ? `, ${note.minutes} min` : ''}
            </button>
          )}
          {onNotToday && (
            <button
              onClick={onNotToday}
              className="btn btn-tertiary"
            >
              Not today
            </button>
          )}
          <button
            onClick={() => setWhy(!why)}
            aria-expanded={why}
            className="hit ml-auto h-10 px-1 text-[13px] font-semibold text-ink-3 underline decoration-rule underline-offset-4 hoverable:text-ink-2"
          >
            Why this?
          </button>
        </div>
      )}
      {why && <p className="anim-appear mt-2 max-w-read text-[13.5px] text-ink-2">{note.why}</p>}
    </section>
  );
}

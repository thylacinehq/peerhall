import { BackArrow } from './BackArrow';
import type { ReactNode } from 'react';
import clsx from 'clsx';

/** One header for every page: title, a mono line under it, and a status pill on the right. */
/** `back`: the page above this one. */
export function PageHeader({ title, sub, pill, back }: { title: ReactNode; sub: ReactNode; pill?: ReactNode; back?: string }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        {back && <BackArrow to={back} />}
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
          <p className="mt-0.5 text-[12.5px] text-ink-3">{sub}</p>
        </div>
      </div>
      {pill}
    </header>
  );
}

export function Pill({ children, tone = 'copper' }: { children: ReactNode; tone?: 'copper' | 'verdigris' | 'none' }) {
  return (
    <span className="inline-flex h-9 items-center gap-2 rounded-full border border-rule bg-sheet px-3.5 text-[13px]">
      {tone !== 'none' && <span className={clsx('h-2 w-2 rounded-full', tone === 'copper' ? 'bg-ink-2' : 'bg-verdigris')} />}
      {children}
    </span>
  );
}

export type Bar = {
  key: string;
  /** two short lines under the bar, e.g. "DAA" / "M3" */
  label: [string, string];
  /** 0 to 100 */
  value: number;
  /** text shown above the bar */
  top?: string;
  /** plain = a scored value (marks), not a module state */
  tone?: 'on' | 'warn' | 'ghost' | 'none' | 'plain';
  onClick?: () => void;
  title?: string;
  selected?: boolean;
};

/**
 * Hatched bars with a cap line, the reference's chart, used for every chart in the app.
 * Tone encodes meaning (teal solid, copper shaky or weakest, dashed due, plain grey a score);
 * a white ring marks the selected bar.
 */
const FILL: Record<NonNullable<Bar['tone']>, string> = {
  on: 'border-verdigris bg-verdigris-soft',
  warn: 'border-copper bg-copper-soft',
  ghost: 'border-dashed border-verdigris bg-sunk',
  none: 'border-rule bg-sunk',
  plain: 'border-[oklch(0.4_0.004_70)] bg-[oklch(0.34_0.004_70)]',
};
const CAP: Record<NonNullable<Bar['tone']>, string> = {
  on: 'bg-verdigris',
  warn: 'bg-copper',
  ghost: 'bg-verdigris',
  none: 'bg-rule',
  plain: 'bg-ink-2',
};

export function HatchBars({ bars, height = 170, axis }: { bars: Bar[]; height?: number; axis?: number[] }) {
  return (
    <div className={clsx(axis && 'grid grid-cols-[2rem_1fr] gap-2')}>
      {axis && (
        <div className="relative font-mono text-[11px] text-ink-2" style={{ height }}>
          {axis.map((v, i) => (
            <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${(i / (axis.length - 1)) * 100}%` }}>
              {v}
            </span>
          ))}
        </div>
      )}
      <div className="min-w-0">
        <div className="flex items-end justify-around gap-2" style={{ height }}>
          {bars.map((b) => {
            const Tag = b.onClick ? 'button' : 'div';
            const tone = b.tone ?? 'none';
            return (
              <Tag
                key={b.key}
                onClick={b.onClick}
                title={b.title}
                aria-label={b.title}
                className="relative flex h-full min-w-0 max-w-[56px] flex-1 flex-col justify-end"
              >
                {b.top && (
                  <span
                    className={clsx(
                      'mb-1 text-center font-mono text-[11px]',
                      tone === 'on' ? 'text-verdigris-ink' : tone === 'warn' ? 'text-copper-ink' : 'text-ink-2',
                    )}
                  >
                    {b.top}
                  </span>
                )}
                <span
                  className={clsx(
                    'relative block w-full overflow-hidden rounded-[10px] border transition-colors',
                    tone !== 'plain' && 'hatch',
                    FILL[tone],
                    b.selected && 'ring-2 ring-ink ring-offset-2 ring-offset-[var(--sheet)]',
                    b.onClick && !b.selected && 'hoverable:border-ink-3',
                  )}
                  style={{ height: `${Math.max(b.value, 4)}%` }}
                >
                  {b.value >= 8 && <span className={clsx('absolute left-1/2 top-1.5 h-[3px] w-1/2 -translate-x-1/2 rounded-full', CAP[tone])} />}
                </span>
              </Tag>
            );
          })}
        </div>
        <div className="mt-1.5 flex justify-around gap-2">
          {bars.map((b) => (
            <span key={b.key} className="min-w-0 max-w-[56px] flex-1 text-center font-mono text-[11px] leading-tight text-ink-2">
              {b.label[0]}
              {b.label[1] && (
                <>
                  <br />
                  <span className="font-ui text-[12px]">{b.label[1]}</span>
                </>
              )}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

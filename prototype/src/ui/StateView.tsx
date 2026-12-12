import type { ReactNode } from 'react';
import { Link } from 'react-router';
import clsx from 'clsx';
import { Icon, type IconName } from './Icon';
import { SKELETON_DELAY_MS, useAfter } from './delay';

/**
 * One component for every "not the happy path" screen: waiting, counting, empty, offline, failed,
 * missing, not allowed, out of space. Plain words, one clear action, never blames the student and
 * never a dead end (not-found and not-allowed always carry a way back). The copy is generic on
 * purpose: the product serves any college, so no exam board or term names live here.
 */

export interface StateAction {
  label: string;
  to?: string;
  onClick?: () => void;
}

export type NotFoundWhat = 'link' | 'removed' | 'taken-down';
export type NotAllowedWhy = 'expired' | 'not-member' | 'wrong-institution';
export type SkeletonVariant = 'list' | 'tiles' | 'page';

interface Common {
  title?: string;
  body?: ReactNode;
  primary?: StateAction;
  secondary?: StateAction;
  /** Tighter spacing for a state that sits inside a card or a column. */
  compact?: boolean;
  className?: string;
}

export type StateViewProps = Common &
  (
    | { kind: 'loading'; variant?: SkeletonVariant; label?: string; delay?: number }
    | { kind: 'progress'; done: number; total: number; unit?: string; label?: string }
    | { kind: 'empty'; title: string }
    | { kind: 'offline'; onRetry?: () => void }
    | { kind: 'error'; onRetry?: () => void }
    | { kind: 'not-found'; what?: NotFoundWhat }
    | { kind: 'not-allowed'; why?: NotAllowedWhy }
    | { kind: 'storage-full' }
  );

/** Default words. Exported so the gallery and the tests read the same strings the app shows. */
export const COPY = {
  offline: { title: 'You are offline', body: 'Notes you opened before are still here. This part needs a connection.' },
  error: { title: 'That did not load', body: 'It was not your doing, and nothing you saved is lost.' },
  'storage-full': {
    title: 'No space on this device',
    body: 'Your account is fine. Free up some room in your browser or on your phone, then try again.',
  },
  'not-found': {
    link: { title: 'We cannot find this', body: 'The link may be mistyped or out of date.' },
    removed: { title: 'This was removed', body: 'Whoever added it took it down. Your own notes are not affected.' },
    'taken-down': {
      title: 'Removed after a copyright notice',
      body: 'The text, previews and search entries are gone too. You can read how takedowns work.',
    },
  },
  'not-allowed': {
    expired: { title: 'Sign in again', body: 'Your session ended. Notes already on this device are still readable.' },
    'not-member': { title: 'This is for another group', body: 'Ask whoever runs the group for a join code.' },
    'wrong-institution': { title: 'This belongs to another college', body: 'It is not shared outside that college. Your own notes and search still work.' },
  },
} as const;

const ICON: Record<Exclude<StateViewProps['kind'], 'loading' | 'progress'>, IconName> = {
  empty: 'box',
  offline: 'offline',
  error: 'alert',
  'not-found': 'explore',
  'not-allowed': 'lock',
  'storage-full': 'storage',
};

/** Where "go back" lands when a screen did not give a better place. */
const HOME: StateAction = { label: 'Go to Today', to: '/today' };

export function StateView(props: StateViewProps) {
  if (props.kind === 'loading') return <Skeleton {...props} />;
  if (props.kind === 'progress') return <Counted {...props} />;

  let title = props.title;
  let body = props.body;
  let primary = props.primary;
  let secondary = props.secondary;

  switch (props.kind) {
    case 'offline':
      title ??= COPY.offline.title;
      body ??= COPY.offline.body;
      primary ??= props.onRetry ? { label: 'Try again', onClick: props.onRetry } : undefined;
      break;
    case 'error':
      title ??= COPY.error.title;
      body ??= COPY.error.body;
      primary ??= props.onRetry ? { label: 'Try again', onClick: props.onRetry } : undefined;
      break;
    case 'storage-full':
      title ??= COPY['storage-full'].title;
      body ??= COPY['storage-full'].body;
      break;
    case 'not-found': {
      const c = COPY['not-found'][props.what ?? 'link'];
      title ??= c.title;
      body ??= c.body;
      if (props.what === 'taken-down') secondary ??= { label: 'How takedowns work', to: '/terms' };
      primary ??= HOME;
      break;
    }
    case 'not-allowed': {
      const c = COPY['not-allowed'][props.why ?? 'not-member'];
      title ??= c.title;
      body ??= c.body;
      primary ??= HOME;
      break;
    }
  }

  const live = props.kind === 'error' || props.kind === 'storage-full' || props.kind === 'offline';
  return (
    <div
      role={live ? 'alert' : 'status'}
      data-state={props.kind}
      className={clsx('anim-appear mx-auto flex w-full max-w-[24rem] flex-col items-center text-center', props.compact ? 'gap-2 px-3 py-6' : 'gap-3 px-5 py-12', props.className)}
    >
      <span className="grid h-11 w-11 place-items-center rounded-card bg-sunk text-ink-2">
        <Icon name={ICON[props.kind]} size={22} />
      </span>
      <h2 className="text-[15px] font-semibold leading-snug text-ink">{title}</h2>
      {body && <p className="text-[13.5px] leading-relaxed text-ink-2">{body}</p>}
      {(primary || secondary) && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {primary && <Act a={primary} kind="btn-primary" />}
          {secondary && <Act a={secondary} kind="btn-secondary" />}
        </div>
      )}
    </div>
  );
}

function Act({ a, kind }: { a: StateAction; kind: 'btn-primary' | 'btn-secondary' }) {
  const cls = clsx('btn', kind);
  if (a.to) {
    return (
      <Link to={a.to} onClick={a.onClick} className={cls}>
        {a.label}
      </Link>
    );
  }
  return (
    <button type="button" onClick={a.onClick} className={cls}>
      {a.label}
    </button>
  );
}

/** Real, counted progress: "12 of 48 pages". With no total yet the next cell pulses so it still moves. */
function Counted({ done, total, unit, label, compact, className }: Extract<StateViewProps, { kind: 'progress' }>) {
  const CELLS = 16;
  const known = total > 0;
  const filled = known ? Math.round((Math.min(done, total) / total) * CELLS) : 0;
  return (
    <div
      role="status"
      aria-live="polite"
      data-state="progress"
      className={clsx('anim-appear flex flex-col items-center gap-2.5 px-4', compact ? 'py-5' : 'py-10', className)}
    >
      <span
        className="flex h-2 w-48 gap-[2px]"
        role="progressbar"
        aria-label={label ?? 'Progress'}
        aria-valuemin={known ? 0 : undefined}
        aria-valuemax={known ? total : undefined}
        aria-valuenow={known ? done : undefined}
      >
        {Array.from({ length: CELLS }, (_, i) => (
          <span key={i} className={clsx('h-full flex-1 rounded-[1px] transition-colors duration-200', i < filled ? 'bg-verdigris' : i === filled ? 'anim-cell-wait bg-verdigris' : 'bg-rule')} />
        ))}
      </span>
      <span className="text-[13px] text-ink-2">
        {label ?? 'Working'}
        {known && (
          <span className="ml-1.5 font-mono text-[12px] text-ink-3">
            {done} of {total}
            {unit ? ` ${unit}` : ''}
          </span>
        )}
      </span>
    </div>
  );
}

/** Shows nothing for `delay` ms (a fast load should not flash), then a block shaped like the content. */
function Skeleton({ variant = 'list', label = 'Loading', delay = SKELETON_DELAY_MS, compact, className }: Extract<StateViewProps, { kind: 'loading' }>) {
  const show = useAfter(delay);
  if (!show) return null;
  return (
    <div role="status" aria-busy="true" aria-label={label} data-state="loading" data-variant={variant} className={clsx('anim-appear w-full', compact ? 'p-2' : 'p-4', className)}>
      {variant === 'list' && (
        <ul className="space-y-3" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="flex items-center gap-3">
              <span className="skel h-10 w-10 shrink-0 rounded-card" />
              <span className="flex-1 space-y-2">
                <span className="skel block h-3 w-3/5 rounded-full" />
                <span className="skel block h-3 w-4/5 rounded-full" />
              </span>
            </li>
          ))}
        </ul>
      )}
      {variant === 'tiles' && (
        <div className="grid grid-cols-2 gap-3" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="skel block h-28 rounded-tile" />
          ))}
        </div>
      )}
      {variant === 'page' && (
        <div className="space-y-4" aria-hidden="true">
          <span className="skel block h-6 w-2/5 rounded-full" />
          <span className="space-y-2">
            <span className="skel block h-3 w-full rounded-full" />
            <span className="skel block h-3 w-11/12 rounded-full" />
            <span className="skel block h-3 w-3/5 rounded-full" />
          </span>
          <span className="skel block aspect-[595/842] w-full max-w-[18rem] rounded-card" />
        </div>
      )}
    </div>
  );
}

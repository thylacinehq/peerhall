import { useEffect, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { UNDO_MS } from '../data/pending-delete';
import { SuccessCheck } from './Feedback';
import { clockLeft, clockPause, clockResume, clockStart, type Clock } from './toast-clock';

/**
 * The app's one toast (docs/specs/apple/00-system.md section 2, "Toast and undo"). Bottom centre, above the phone
 * tab bar, role status. Two kinds:
 *  - undo: the action waits out UNDO_MS (6s). `onCommit` runs when the window ends, `undo` if the student takes it
 *    back. The clock stops while the toast is hovered or focused, so the action really waits too.
 *  - receipt: no undo, 3s, a drawn tick ("Saved peerhall-my-data.json, 24 KB").
 * Ctrl/Cmd+Z undoes the latest. A new toast commits the one before it.
 *
 * The host mounts itself on first use, so the shell carries none of this code until a screen raises a toast.
 */
export interface ToastInput {
  /** Names the object: "Hid CN Module 2 slides". */
  text: string;
  detail?: string;
  undo?: () => void;
  onCommit?: () => void;
}

export const RECEIPT_MS = 3000;

interface Live extends ToastInput {
  key: number;
  clock: Clock;
  leaving: boolean;
}

let live: Live | null = null;
let key = 0;
let timer: number | undefined;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function arm() {
  window.clearTimeout(timer);
  if (!live || live.clock.pausedAt !== null) return;
  timer = window.setTimeout(() => finish('commit'), clockLeft(live.clock, Date.now()));
}

function finish(how: 'commit' | 'undo') {
  const t = live;
  if (!t || t.leaving) return;
  window.clearTimeout(timer);
  if (how === 'undo') t.undo?.();
  else t.onCommit?.();
  live = { ...t, leaving: true };
  emit();
  // The exit is --dur-fast; then the toast is gone.
  window.setTimeout(() => {
    if (live?.key === t.key) (live = null), emit();
  }, 120);
}

export function showToast(input: ToastInput): void {
  if (live && !live.leaving) finish('commit');
  ensureHost();
  holds.clear();
  cameFrom = null;
  live = { ...input, key: ++key, clock: clockStart(Date.now(), input.undo ? UNDO_MS : RECEIPT_MS), leaving: false };
  emit();
  arm();
}

/** Undo the latest, if it can still be undone. Returns whether anything happened. */
export function undoLatest(): boolean {
  if (!live || live.leaving || !live.undo) return false;
  finish('undo');
  return true;
}

// Pointer and focus each hold the clock on their own: leaving with the pointer while a button inside still has focus
// must not restart it, and neither must a blur while the pointer is still over the toast.
const holds = new Set<'pointer' | 'focus'>();
function hold(why: 'pointer' | 'focus', on: boolean) {
  if (on) holds.add(why);
  else holds.delete(why);
  if (!live || live.leaving) return;
  const now = Date.now();
  const paused = live.clock.pausedAt !== null;
  if (paused === holds.size > 0) return;
  live = { ...live, clock: holds.size ? clockPause(live.clock, now) : clockResume(live.clock, now) };
  arm();
  emit();
}

// Where focus was before it moved into the toast, so Undo can hand it back instead of dropping it on <body>.
let cameFrom: HTMLElement | null = null;
function undoFromButton() {
  const back = cameFrom;
  cameFrom = null;
  holds.clear();
  if (undoLatest() && back?.isConnected) back.focus();
}

let mounted = false;
function ensureHost() {
  if (mounted || typeof document === 'undefined') return;
  mounted = true;
  const el = document.createElement('div');
  el.dataset.toastHost = '';
  document.body.appendChild(el);
  createRoot(el).render(<ToastHost />);
}

function ToastHost() {
  const t = useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => live,
    () => null,
  );
  // Seconds left, as text, for reduced motion (the bar is hidden there). Ticks only while a toast shows.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!t || t.leaving) return;
    const i = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(i);
  }, [t]);
  useEffect(() => {
    if (!t?.undo || t.leaving) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      // Inside a text field Ctrl+Z belongs to the field. With a sheet open, the action behind it is out of reach.
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      undoLatest();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [t]);
  if (!t) return null;
  const secs = Math.ceil(clockLeft(t.clock, Date.now()) / 1000);
  return (
    <div
      role="status"
      aria-live="polite"
      onPointerEnter={() => hold('pointer', true)}
      onPointerLeave={() => hold('pointer', false)}
      onFocus={(e) => {
        const from = e.relatedTarget as HTMLElement | null;
        if (from && !e.currentTarget.contains(from)) cameFrom = from;
        hold('focus', true);
      }}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && hold('focus', false)}
      className={`toast fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[60] mx-auto flex max-w-md flex-col overflow-hidden rounded-[14px] border border-rule bg-sheet shadow-[0_12px_32px_oklch(0_0_0/0.55)] lg:bottom-6 ${t.leaving ? 'anim-exit' : 'anim-appear'}`}
    >
      <div className="flex min-h-[52px] items-center gap-3 py-1.5 pl-4 pr-2">
        {!t.undo && <SuccessCheck className="text-ink" />}
        <p className="min-w-0 flex-1 truncate text-[13.5px]">
          <span className="font-semibold">{t.text}</span>
          {t.detail && <span className="text-ink-2"> · {t.detail}</span>}
        </p>
        {t.undo && (
          <button type="button" onClick={undoFromButton} className="btn btn-secondary px-4">
            Undo<span className="toast-left">, {secs}s</span>
          </button>
        )}
      </div>
      {t.undo && (
        <span
          key={t.key}
          aria-hidden="true"
          className="toast-bar"
          style={{ animationDuration: `${t.clock.total}ms`, animationPlayState: t.clock.pausedAt !== null ? 'paused' : undefined }}
        />
      )}
    </div>
  );
}

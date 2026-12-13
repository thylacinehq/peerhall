/**
 * The first-load half of crash reporting: three tiny functions that cost almost nothing. The real work
 * (scrubbing, the queue, sending) is in `telemetry-core.ts`, fetched the first time there is something
 * to do, so a visit with no errors and no Supabase never downloads it.
 */
import type { ErrorSink, ErrorSource } from './telemetry-core';

const core = () => import('./telemetry-core');

/** Records one error. Never throws. */
export function reportError(source: ErrorSource, err: unknown): void {
  // Read the page now: by the time the chunk arrives the route may have changed.
  const where = location.pathname;
  void core().then((c) => c.reportError(source, err, where)).catch(() => {});
}

/** Plug in where reports go (Supabase mode only). Demo never calls this, so demo reports stay on the device. */
export function setErrorSink(s: ErrorSink): void {
  // Late and idle, so it never competes with the first paint.
  setTimeout(() => void core().then((c) => c.setErrorSink(s)).catch(() => {}), 10000);
}

let installed = false;
/** Listens for uncaught errors and unhandled promise rejections. Call once, at startup. */
export function installTelemetry(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (e) => {
    // A failed <img> or <script> has neither an error nor a message; there is nothing useful to say about it.
    if (e.error || e.message) reportError('error', e.error ?? e.message);
  });
  window.addEventListener('unhandledrejection', (e) => reportError('rejection', e.reason));
}

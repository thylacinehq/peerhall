import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from '../data/telemetry';

/**
 * Catches a crash in one screen so the rest of the app keeps working. Without it, any thrown error
 * blanks the whole page with no message and no way back. Reset it by changing `resetKey` (the path).
 */
/** A screen's code failed to download: after a new release the old file names are gone, or the connection dropped. Retrying in place cannot fix it; a reload can. */
export const isChunkError = (e: Error | null) => !!e && /dynamically imported module|importing a module script|loading chunk|loading css chunk|ChunkLoadError/i.test(`${e.name} ${e.message}`);

export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string; /** `app` wraps everything, so it fills the window. */ scope?: 'screen' | 'app' }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('[peerhall] screen crashed', error, info.componentStack);
    reportError('boundary', error);
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const stale = isChunkError(error);
    const base = import.meta.env.BASE_URL;
    return (
      <div role="alert" className={this.props.scope === 'app' ? 'mx-auto grid min-h-[calc(100dvh/var(--zoom))] w-full max-w-[560px] content-center bg-paper px-5 py-16 text-ink' : 'mx-auto w-full max-w-[560px] px-5 py-16'}>
        <h1 className="text-[20px] font-semibold tracking-[-0.01em] text-ink">{stale ? 'This screen did not finish loading' : 'This screen hit a problem'}</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
          {stale
            ? 'Peerhall may have been updated, or your connection dropped while it loaded. Reload to get the latest version. Anything you already saved is safe.'
            : 'Anything you already saved is safe. A short report of what broke, with none of your content in it, is recorded so we can fix it. Try again, or go back to Today.'}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          {stale ? (
            <button onClick={() => window.location.reload()} className="btn btn-primary">
              Reload
            </button>
          ) : (
            <button onClick={() => this.setState({ error: null })} className="btn btn-primary">
              Try again
            </button>
          )}
          <a href={base + 'today'} className="btn btn-secondary">
            Go to Today
          </a>
          <a href={base + 'help'} className="btn btn-tertiary">
            Report a problem
          </a>
        </div>
      </div>
    );
  }
}

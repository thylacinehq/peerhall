import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from '../data/telemetry';

/**
 * Catches a crash in one screen so the rest of the app keeps working. Without it, any thrown error
 * blanks the whole page with no message and no way back. Reset it by changing `resetKey` (the path).
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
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
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto w-full max-w-[560px] px-5 py-16">
        <h1 className="text-[20px] font-semibold tracking-[-0.01em] text-ink">This screen hit a problem</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
          The rest of Peerhall still works, and nothing you saved is lost. Try again, or go back to Today.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button onClick={() => this.setState({ error: null })} className="btn btn-primary">
            Try again
          </button>
          <a href={import.meta.env.BASE_URL + 'today'} className="btn btn-secondary">
            Go to Today
          </a>
        </div>
      </div>
    );
  }
}

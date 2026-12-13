import type { Api } from './types';

const METHODS = ['list', 'thread', 'send', 'reach', 'open', 'requests', 'sent', 'respond', 'request', 'report', 'block', 'counts'] as const;

/**
 * The chat adapter loads on demand: it carries the moderation rules (a dozen compiled patterns), which the
 * first screen does not need and the first-load budget cannot spare.
 */
export function lazyChat(load: () => Promise<Api['chat']>): Api['chat'] {
  let loaded: Promise<Api['chat']> | undefined;
  const get = () => (loaded ??= load());
  return Object.fromEntries(
    METHODS.map((k) => [k, (...args: unknown[]) => get().then((c) => (c[k] as (...a: unknown[]) => unknown)(...args))]),
  ) as unknown as Api['chat'];
}

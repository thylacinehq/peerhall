import type { QuestionsApi } from './questions-types';

const METHODS = ['list', 'counts', 'get', 'forMe', 'ask', 'answer', 'sameDoubt', 'helped', 'check', 'removeQuestion', 'removeAnswer', 'report'] as const;

/** The questions adapter loads on demand, like chat: it carries the moderation rules, which the first screen does not need. */
export function lazyQuestions(load: () => Promise<QuestionsApi>): QuestionsApi {
  let loaded: Promise<QuestionsApi> | undefined;
  const get = () => {
    if (!loaded) {
      const p = load();
      loaded = p;
      // A chunk that failed to arrive (offline) is asked for again next time.
      p.catch(() => loaded === p && (loaded = undefined));
    }
    return loaded;
  };
  return Object.fromEntries(
    METHODS.map((k) => [k, (...args: unknown[]) => get().then((q) => (q[k] as (...a: unknown[]) => unknown)(...args))]),
  ) as unknown as QuestionsApi;
}

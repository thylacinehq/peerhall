import type { ModApi } from './mod-types';

/** The console loads on demand: nobody but a moderator needs it, and the first-load budget is tight. */
export function lazyMod(load: () => Promise<ModApi>): ModApi {
  let loaded: Promise<ModApi> | undefined;
  const get = () => (loaded ??= load());
  return {
    access: () => get().then((m) => m.access()),
    queue: () => get().then((m) => m.queue()),
    open: (k, r) => get().then((m) => m.open(k, r)),
    act: (k, r, a, n) => get().then((m) => m.act(k, r, a, n)),
  };
}

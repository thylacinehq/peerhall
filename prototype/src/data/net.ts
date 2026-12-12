import { useSyncExternalStore } from 'react';

/**
 * Whether the browser thinks it has a connection. `navigator.onLine` is only a hint (true on a
 * captive portal), but false is reliable, which is the case the offline bar needs.
 */
export interface OnlineStore {
  get: () => boolean;
  subscribe: (cb: () => void) => () => void;
}

export function createOnlineStore(
  target: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>,
  read: () => boolean,
): OnlineStore {
  return {
    get: read,
    subscribe: (cb) => {
      target.addEventListener('online', cb);
      target.addEventListener('offline', cb);
      return () => {
        target.removeEventListener('online', cb);
        target.removeEventListener('offline', cb);
      };
    },
  };
}

const browser: OnlineStore | null =
  typeof window !== 'undefined' && typeof navigator !== 'undefined' ? createOnlineStore(window, () => navigator.onLine !== false) : null;

export function useOnline(store: OnlineStore | null = browser): boolean {
  return useSyncExternalStore(
    (cb) => (store ? store.subscribe(cb) : () => {}),
    () => (store ? store.get() : true),
    () => true,
  );
}

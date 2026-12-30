/**
 * Stands in for @supabase/realtime-js and @supabase/storage-js in the built app (see vite.config.ts). The app opens no
 * realtime channel and keeps its files in R2, but supabase-js loads and starts both. To use either one, delete its alias
 * there and its check in src/__tests__/supabase-lite.test.ts.
 */
const missing = (what: string) => {
  throw new Error(`${what} is left out of this build: see supabase-lite.ts`);
};

export class RealtimeClient {
  /** supabase-js calls this whenever the sign-in token changes. */
  setAuth() {
    return Promise.resolve();
  }
  channel() {
    return missing('Supabase Realtime');
  }
  getChannels() {
    return [];
  }
  removeChannel() {
    return Promise.resolve('ok');
  }
  removeAllChannels() {
    return Promise.resolve([]);
  }
}

export class StorageClient {
  from() {
    return missing('Supabase Storage');
  }
}
export class StorageApiError extends Error {}

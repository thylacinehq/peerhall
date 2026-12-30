import { demoApi } from './demo';
import { makeClient, supabaseEnv } from './client';
import { createSupabaseApi } from './supabase';
import { createAuthApi } from './auth';
import { createDemoAuth } from './demo-auth';
import { withLocalFiles } from './local-notes';
import { setSyncHooks } from '../local-files';
import { subjectCodeOf } from './subject-code';
import { setErrorSink } from '../telemetry';
import type { Api } from './types';

/**
 * The one place that picks a backend. Demo is the default; Supabase is used only when both
 * VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set at build time.
 */
// The test on the two raw reads is what lets the bundler see, in the demo build, that there is no backend and drop
// supabase-js and every adapter below. (supabaseEnv alone is a function call, which it does not always fold.)
const cfg =
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
    ? supabaseEnv({
        // Named reads, not the whole env object: the demo build then sees both as constants.
        VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
        VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
      })
    : null;
const client = cfg ? makeClient(cfg) : null;

export const api: Api = withLocalFiles(client ? createSupabaseApi(client) : demoApi);
/** Sign-in. In demo it is a pretend one kept in this browser, so the public demo walks the real first-run flow. */
export const auth = client ? createAuthApi(client) : createDemoAuth();
export const isSupabase = client !== null;
/** The raw client, for the few lazy features that call an Edge Function directly (explain-page). Null in the demo. */
export const supabaseClient = client;
// Crash reports go to Supabase only when there is one. Demo keeps them on the device (/dev/errors).
if (client) setErrorSink(async (rows) => !(await client.from('client_errors').insert(rows)).error);

if (client) {
  // A device copy that is also on the server tells the server when its placements change or it is removed here.
  // Sign-in is when the rest of the device catches up: notices from the class, practice state, files whose send failed.
  setSyncHooks({
    pagesChanged: (f) => {
      const code = f.serverId ? subjectCodeOf(f.subjectId) : '';
      if (f.serverId && code) void api.files.setPlacements(f.serverId, code, f.pages).catch(() => {});
    },
    removed: (f) => f.serverId && void api.files.remove(f.serverId).catch(() => {}),
  });
  const catchUp = () => {
    void import('./catch-up').then((m) => m.catchUp()).catch(() => {});
  };
  // At start both events arrive at once for the stored session: one catch-up answers them.
  let caught: { userId: string; at: number } | undefined;
  // Whose data this page holds. The class, timetable and notices are kept in memory, so when a different person signs in
  // the page starts over: nothing of the last person is shown to them or sent as them.
  let pageOf: string | undefined;
  client.auth.onAuthStateChange((event, session) => {
    if (!session || (event !== 'INITIAL_SESSION' && event !== 'SIGNED_IN')) return;
    if (pageOf && pageOf !== session.user.id) return window.location.reload();
    pageOf = session.user.id;
    if (caught?.userId === session.user.id && Date.now() - caught.at < 1000) return;
    caught = { userId: session.user.id, at: Date.now() };
    catchUp();
  });
  window.addEventListener('online', catchUp);
}

// A delete the student confirmed but closed the tab before it ran is done now, even if they never open Notes.
try {
  if (localStorage.getItem('peerhall-pending-delete')) void import('../pending-delete-run');
} catch {
  /* storage blocked: nothing was written down */
}

export type { Api } from './types';

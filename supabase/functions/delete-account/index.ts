// delete-account: really deletes an account (Deno, Supabase Edge Function).
//
// Order matters, and each step can be retried:
//   1. Verify the caller's JWT (the platform does it too: verify_jwt = true in config.toml).
//   2. erase_account_data(uid, delete_shared): wipes the person's data in SQL. Files that are deleted queue their
//      Storage objects (trigger). Shared files are kept and detached unless delete_shared is true.
//   3. Remove every queued object: from R2 for bucket 'r2' (file bytes), through the Storage API for the rest, and anything left under notes/{uid}/ that was
//      never in a files row. Kept shared files had their Storage ownership released in step 2 and stay.
//   4. Only if the queue is empty and the folder is clean: auth.admin.deleteUser. Supabase refuses to delete a user
//      who still owns Storage objects, so a failure in step 3 stops here and the person can simply try again.
// Body: { "deleteShared": true | false }  (default false: shared files stay, "a former member").
// Uses only SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, which the platform injects. No secret lives in the repo.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { drainQueue, listFolder, type QueueRow, type StorageLike } from './drain.ts';
import { r2Config, r2Delete } from '../_shared/r2.ts';

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'POST only' });

  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return json(401, { error: 'not signed in' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: who, error: whoErr } = await admin.auth.getUser(jwt);
  if (whoErr || !who.user) return json(401, { error: 'not signed in' });
  const uid = who.user.id;

  let deleteShared = false;
  try { deleteShared = (await req.json())?.deleteShared === true; } catch { /* empty body means the default */ }

  const { error: eraseErr } = await admin.rpc('erase_account_data', { p_user: uid, p_delete_shared: deleteShared });
  if (eraseErr) return json(500, { error: 'could not erase your data', step: 'data' });

  const storage: StorageLike = {
    async list(bucket, folder, offset, limit) {
      const { data, error } = await admin.storage.from(bucket).list(folder, { limit, offset });
      return { names: (data ?? []).filter((o) => o.id !== null).map((o) => o.name), error: error?.message };
    },
    async remove(bucket, paths) {
      // File bytes live in R2 now (bucket 'r2' in the queue, path = object key). Old rows still name Supabase Storage.
      if (bucket === 'r2') {
        try {
          const cfg = r2Config(Deno.env);
          for (const p of paths) await r2Delete(cfg, p);
          return {};
        } catch (e) {
          return { error: e instanceof Error ? e.message : String(e) };
        }
      }
      const { error } = await admin.storage.from(bucket).remove(paths);
      return { error: error?.message };
    },
  };

  // The queue may hold rows from other people's deletions or takedowns too; clearing them is harmless.
  const failed: { id: string; why: string }[] = [];
  for (let round = 0; round < 20; round++) {
    const { data: rows, error } = await admin.from('pending_storage_deletions')
      .select('id, bucket, path').is('done_at', null).order('queued_at').limit(200);
    if (error) return json(500, { error: 'could not read the deletion queue', step: 'queue' });
    if (!rows || rows.length === 0) break;
    const res = await drainQueue(storage, rows as QueueRow[]);
    if (res.done.length) {
      await admin.from('pending_storage_deletions').update({ done_at: new Date().toISOString() }).in('id', res.done);
    }
    failed.push(...res.failed);
    if (res.done.length === 0) break; // nothing moved: stop instead of looping on the same failures
  }

  // Strays: objects in the person's folder with no files row. Kept shared files are NOT here: their rows are still
  // in public.files, so skip any object that a row points at.
  const strays = await listUserFolder(storage, admin, uid);
  if (failed.length || strays.error) {
    return json(502, { error: 'some stored files could not be removed yet; your account is still open, try again', step: 'storage' });
  }

  const { error: delErr } = await admin.auth.admin.deleteUser(uid);
  if (delErr) return json(500, { error: 'your data is erased but the sign-in could not be closed; try again', step: 'auth' });
  return json(200, { ok: true });
});

async function listUserFolder(storage: StorageLike, admin: ReturnType<typeof createClient>, uid: string): Promise<{ error?: string }> {
  try {
    const { data: kept } = await admin.from('files').select('storage_path').not('storage_path', 'is', null).like('storage_path', `${uid}/%`);
    const keep = new Set((kept ?? []).map((r: { storage_path: string }) => r.storage_path));
    const { names, error } = await storage.list('notes', uid, 0, 1000);
    if (error) return { error };
    const stray = names.map((n) => `${uid}/${n}`).filter((p) => !keep.has(p));
    if (stray.length) {
      const { error: rmError } = await storage.remove('notes', stray);
      if (rmError) return { error: rmError };
    }
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

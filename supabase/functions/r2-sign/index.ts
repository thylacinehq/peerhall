// r2-sign: presigned URLs for file bytes in Cloudflare R2 (Deno, Supabase Edge Function, verify_jwt = true).
//
//   POST { action: "upload",   classId, title, kind, subjectId, pageCount, sizeBytes, sha256, ccBy, tags,
//                              origin (own|teacher|past_paper|book), shareLevel (class|ktu), attest: true }
//        -> { fileId, url, headers, expiresIn: 300 }     reserves the files row (membership + quota judged by the
//                                                        database as the caller), then a 5 minute PUT URL for exactly
//                                                        this content type and byte length
//   POST { action: "confirm",  fileId }                 -> { ok }   after the PUT: the object is there at the promised size
//   POST { action: "download", fileId }                 -> { url, expiresIn: 300 }   only if the caller can read the row
//   POST { action: "delete",   fileId }                 -> { ok }   uploader only; also removes the bytes from R2
//
// Secrets (set on the project, never in the repo): R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET.
// The platform injects SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY. The service role is used only to
// set the R2 path and status of a row the caller already created, and to close queue rows. Everything else runs
// with the caller's own JWT, so row-level security and the upload quota apply to them.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle, StoreError, type FileRec, type R2, type Store } from './logic.ts';
import { presignGet, presignPut, r2Config, r2Delete, r2Size } from '../_shared/r2.ts';

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
// No uploader_id: clients (and so the caller's JWT) cannot read that column (migration 20261214001350). The owner
// check reads it with the service role, after the caller's own read has shown the row is theirs to see.
const FILE_COLS = 'id, class_id, size_bytes, storage_path, status, taken_down_at';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  const header = req.headers.get('authorization') ?? '';
  const jwt = header.replace(/^Bearer\s+/i, '');
  if (!jwt) return json(401, { error: 'not signed in' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, opts);
  const { data: who, error: whoErr } = await admin.auth.getUser(jwt);
  if (whoErr || !who.user) return json(401, { error: 'not signed in' });
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { ...opts, global: { headers: { Authorization: `Bearer ${jwt}` } } });

  let cfg;
  try {
    cfg = r2Config(Deno.env);
  } catch {
    return json(503, { error: 'file storage is not set up yet' });
  }

  const err = (e: { message: string; code?: string }) => new StoreError(e.message, e.code);
  const store: Store = {
    async sweepStale() {
      // RLS (files_delete_own) limits this to the caller's own rows; there is no uploader_id filter to read.
      await user.from('files').delete().eq('status', 'queued').lt('created_at', new Date(Date.now() - 3600_000).toISOString());
    },
    async insertFile(row) {
      const { data, error } = await user.from('files').insert(row).select('id, class_id').single();
      if (error) throw err(error);
      // The insert policy made sure uploader_id is the caller.
      return { ...data, uploader_id: who.user.id };
    },
    async reserve(id, storagePath) {
      const { error } = await admin.from('files').update({ storage_path: storagePath, status: 'queued' }).eq('id', id);
      if (error) throw err(error);
    },
    async getFile(id) {
      const { data, error } = await user.from('files').select(FILE_COLS).eq('id', id).maybeSingle();
      if (error) throw err(error);
      if (!data) return null;
      const owner = await admin.from('files').select('uploader_id').eq('id', id).maybeSingle();
      if (owner.error) throw err(owner.error);
      return { ...(data as Omit<FileRec, 'uploader_id'>), uploader_id: (owner.data?.uploader_id as string | null) ?? null };
    },
    async markReady(id) {
      const { error } = await admin.from('files').update({ status: 'ready' }).eq('id', id);
      if (error) throw err(error);
    },
    async deleteFile(id) {
      const { data, error } = await user.from('files').delete().eq('id', id).select('id');
      if (error) throw err(error);
      return (data ?? []).length > 0;
    },
    async queueDone(key) {
      await admin.from('pending_storage_deletions').update({ done_at: new Date().toISOString() }).eq('bucket', 'r2').eq('path', key).is('done_at', null);
    },
  };
  const r2: R2 = {
    presignPut: (key, bytes) => presignPut(cfg, key, bytes),
    presignGet: (key) => presignGet(cfg, key),
    size: (key) => r2Size(cfg, key),
    delete: (key) => r2Delete(cfg, key),
  };

  let body: unknown = {};
  try {
    body = await req.json();
  } catch { /* handled as an unknown action */ }
  const reply = await handle(body, who.user.id, store, r2);
  return json(reply.status, reply.body);
});

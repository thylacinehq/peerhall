// r2-sign: what each action does, kept free of Deno and the network so vitest can drive it with fakes.
// index.ts supplies a Store (supabase-js, the caller's own JWT for everything RLS should judge) and an R2 client.
import { fileKey, KEY_OK } from '../_shared/r2.ts';

export const MAX_BYTES = 150 * 1024 * 1024; // the same number as migration 20261214000101 and the app
export const MAX_PAGES = 1500;
export const KINDS = ['notes', 'question_paper', 'slides', 'lab_manual', 'other'];
/** Who made the file (migration 20261214001200). A book or website stays in the class. */
export const ORIGINS = ['own', 'teacher', 'past_paper', 'book'];
/** The circles the upload step offers. Worldwide ('public') is not one of them yet. */
export const UPLOAD_SHARES = ['class', 'ktu'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX64 = /^[0-9a-f]{64}$/;

export interface FileRec {
  id: string;
  uploader_id: string | null;
  class_id: string | null;
  size_bytes: number | null;
  storage_path: string | null;
  status: string;
  taken_down_at: string | null;
}

export class StoreError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

/** Every call here runs as the signed-in person unless it says "service". */
export interface Store {
  /** Their own reservations that never got bytes (older than an hour). */
  sweepStale(): Promise<void>;
  /** Insert under their JWT: RLS (membership) and the quota trigger judge it. Throws StoreError. */
  insertFile(row: Record<string, unknown>): Promise<{ id: string; class_id: string | null; uploader_id: string }>;
  /** Service: set the R2 path and status 'queued' (a client may not set either). */
  reserve(id: string, storagePath: string): Promise<void>;
  /** Under their JWT, so a row they cannot read is simply null. */
  getFile(id: string): Promise<FileRec | null>;
  /** Service. */
  markReady(id: string): Promise<void>;
  /** Their JWT: only the uploader's own row goes. The trigger queues the R2 key. */
  deleteFile(id: string): Promise<boolean>;
  /** Service: the queue row for this key is finished. */
  queueDone(key: string): Promise<void>;
}

export interface R2 {
  presignPut(key: string, bytes: number): Promise<string>;
  presignGet(key: string): Promise<string>;
  size(key: string): Promise<number | null>;
  delete(key: string): Promise<void>;
}

export interface Reply { status: number; body: Record<string, unknown> }
const fail = (status: number, error: string, extra: Record<string, unknown> = {}): Reply => ({ status, body: { error, ...extra } });

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim().length > 0 && v.length <= max ? v.trim() : null);

export async function handle(body: unknown, userId: string, store: Store, r2: R2): Promise<Reply> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  try {
    switch (b.action) {
      case 'upload': return await upload(b, userId, store, r2);
      case 'confirm': return await confirm(b, userId, store, r2);
      case 'download': return await download(b, store, r2);
      case 'delete': return await remove(b, userId, store, r2);
      default: return fail(400, 'unknown action');
    }
  } catch (e) {
    if (e instanceof StoreError) return storeFailure(e);
    return fail(500, 'something went wrong; try again');
  }
}

/** Database errors in plain words, with the status a client can act on. */
export function storeFailure(e: StoreError): Reply {
  if (e.code === '42501') return fail(403, 'You are not in that class.');
  if (e.code === 'PHBLK') return fail(409, 'This file was removed after a complaint, so it cannot be shared again.', { reason: 'blocked' });
  if (e.code === 'PHUPL') return fail(403, 'Uploads are off for this account because 3 of your files were removed after copyright complaints.', { reason: 'upload_off' });
  // Both limits raise 54000: the daily count says "too many attempts", the space limit says "storage quota reached".
  if (e.code === '54000' && /too many/i.test(e.message)) return fail(429, 'Too many uploads today. Try again tomorrow.', { reason: 'rate' });
  if (e.code === '54000') return fail(413, 'You have used all your upload space (2 GiB).', { reason: 'quota' });
  if (e.code === '23502') return fail(400, 'Choose your college before uploading.');
  if (e.code === '23514') return fail(400, 'That file is not allowed.');
  return fail(500, 'could not save the file; try again');
}

async function upload(b: Record<string, unknown>, uid: string, store: Store, r2: R2): Promise<Reply> {
  const title = str(b.title, 200);
  const size = b.sizeBytes;
  const pages = b.pageCount;
  const sha = typeof b.sha256 === 'string' ? b.sha256.toLowerCase() : '';
  const kind = typeof b.kind === 'string' ? b.kind : 'notes';
  const classId = b.classId == null ? null : typeof b.classId === 'string' && UUID.test(b.classId) ? b.classId : undefined;
  const subjectId = b.subjectId == null ? null : typeof b.subjectId === 'string' && UUID.test(b.subjectId) ? b.subjectId : undefined;
  if (!title) return fail(400, 'title is required');
  if (!Number.isInteger(size) || (size as number) < 1 || (size as number) > MAX_BYTES) return fail(400, `sizeBytes must be 1 to ${MAX_BYTES}`);
  if (!Number.isInteger(pages) || (pages as number) < 1 || (pages as number) > MAX_PAGES) return fail(400, `pageCount must be 1 to ${MAX_PAGES}`);
  if (!HEX64.test(sha)) return fail(400, 'sha256 must be 64 hex characters');
  if (!KINDS.includes(kind)) return fail(400, 'unknown kind');
  if (classId === undefined || subjectId === undefined) return fail(400, 'classId and subjectId must be uuids');
  const origin = typeof b.origin === 'string' && ORIGINS.includes(b.origin) ? b.origin : null;
  if (!origin) return fail(400, 'say who made this file');
  if (b.attest !== true) return fail(400, 'tick that you are allowed to share this file');
  const share = typeof b.shareLevel === 'string' && UPLOAD_SHARES.includes(b.shareLevel) ? b.shareLevel : null;
  if (!share) return fail(400, 'unknown share level');
  if (origin === 'book' && share !== 'class') return fail(400, 'A book or website stays in your class.');
  if (b.ccBy === true && origin !== 'own') return fail(400, 'Only your own notes can be licensed CC BY.');
  const tags = (b.tags && typeof b.tags === 'object' ? b.tags : {}) as Record<string, unknown>;

  await store.sweepStale();
  const row = await store.insertFile({
    uploader_id: uid, class_id: classId, subject_id: subjectId, title, kind, page_count: pages, size_bytes: size, sha256: sha,
    cc_by: b.ccBy === true, share_level: share, origin,
    ...(typeof tags.form === 'string' ? { form: tags.form } : {}),
    ...(typeof tags.role === 'string' ? { role: tags.role } : {}),
    ...(typeof tags.language === 'string' ? { language: tags.language } : {}),
    ...(typeof tags.scheme === 'string' ? { scheme: tags.scheme } : {}),
    ...(Array.isArray(tags.modules) ? { modules: tags.modules.filter((m) => typeof m === 'string').slice(0, 20) } : {}),
    ...(typeof tags.legibility === 'number' && tags.legibility >= 0 && tags.legibility <= 1 ? { legibility: tags.legibility } : {}),
  });
  const key = fileKey(row.id, row.class_id, row.uploader_id);
  try {
    await store.reserve(row.id, `r2:${key}`);
  } catch (e) {
    await store.deleteFile(row.id).catch(() => {});
    throw e;
  }
  const url = await r2.presignPut(key, size as number);
  return { status: 200, body: { fileId: row.id, key, url, expiresIn: 300, headers: { 'content-type': 'application/pdf', 'content-length': String(size) } } };
}

/** The key of a file this caller may act on, from its row. */
function r2Key(f: FileRec): string | null {
  const p = f.storage_path ?? '';
  const key = p.startsWith('r2:') ? p.slice(3) : '';
  return KEY_OK.test(key) ? key : null;
}

async function confirm(b: Record<string, unknown>, uid: string, store: Store, r2: R2): Promise<Reply> {
  if (typeof b.fileId !== 'string' || !UUID.test(b.fileId)) return fail(400, 'fileId must be a uuid');
  const f = await store.getFile(b.fileId);
  if (!f || f.uploader_id !== uid) return fail(404, 'no such file');
  const key = r2Key(f);
  if (!key) return fail(400, 'that file is not in R2');
  if (f.status === 'ready') return { status: 200, body: { ok: true } };
  const have = await r2.size(key);
  if (have === null) return fail(409, 'the file has not arrived yet; upload it first', { reason: 'missing' });
  if (have !== f.size_bytes) {
    // Not the bytes that were promised (and quota was charged for). Remove both so nothing half-valid is left.
    await r2.delete(key).catch(() => {});
    await store.deleteFile(f.id).catch(() => {});
    return fail(409, 'the uploaded file is not the size it was announced as', { reason: 'size' });
  }
  await store.markReady(f.id);
  return { status: 200, body: { ok: true } };
}

async function download(b: Record<string, unknown>, store: Store, r2: R2): Promise<Reply> {
  if (typeof b.fileId !== 'string' || !UUID.test(b.fileId)) return fail(400, 'fileId must be a uuid');
  const f = await store.getFile(b.fileId); // RLS: only a file this person may read comes back
  if (!f || f.taken_down_at) return fail(404, 'no such file');
  // Only bytes confirm() checked. 'uploaded' is the insert default: an R2 row is in it only between insert and
  // reserve (no path yet), and rows from the old Storage bucket in it have no R2 key, so neither was ever servable.
  if (f.status !== 'ready') return fail(409, 'the file is still uploading', { reason: 'pending' });
  const key = r2Key(f);
  if (!key) return fail(400, 'that file is not in R2');
  return { status: 200, body: { url: await r2.presignGet(key), expiresIn: 300 } };
}

async function remove(b: Record<string, unknown>, uid: string, store: Store, r2: R2): Promise<Reply> {
  if (typeof b.fileId !== 'string' || !UUID.test(b.fileId)) return fail(400, 'fileId must be a uuid');
  const f = await store.getFile(b.fileId);
  if (!f || f.uploader_id !== uid) return fail(404, 'no such file');
  const key = r2Key(f);
  if (!(await store.deleteFile(f.id))) return fail(404, 'no such file');
  // The row is gone and its key is queued. Do the work now; if R2 is down the queue still holds it.
  if (key) {
    await r2.delete(key);
    await store.queueDone(key);
  }
  return { status: 200, body: { ok: true } };
}

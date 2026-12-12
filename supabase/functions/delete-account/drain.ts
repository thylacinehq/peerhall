// Storage side of account deletion, kept free of Deno and network imports so vitest can test it with a fake.

export interface QueueRow { id: string; bucket: string; path: string }

/** The slice of supabase-js storage this code uses. */
export interface StorageLike {
  list(bucket: string, folder: string, offset: number, limit: number): Promise<{ names: string[]; error?: string }>;
  remove(bucket: string, paths: string[]): Promise<{ error?: string }>;
}

const PAGE = 100;

/** Every object under a folder, one level deep (notes/{uid}/x.pdf and previews/{file_id}/{page}.webp). */
export async function listFolder(s: StorageLike, bucket: string, folder: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { names, error } = await s.list(bucket, folder, 0, PAGE);
    if (error) throw new Error(`list ${bucket}/${folder}: ${error}`);
    // Removing as we go means offset 0 is always the next page, so no offset walk is needed.
    if (names.length === 0 || offset > 100_000) break;
    const paths = names.map((n) => `${folder}/${n}`);
    const { error: rmError } = await s.remove(bucket, paths);
    if (rmError) throw new Error(`remove ${bucket}/${folder}: ${rmError}`);
    out.push(...paths);
    if (names.length < PAGE) break;
  }
  return out;
}

/**
 * Removes the object (or folder, when the path ends in "/") for each queue row. Returns the ids that are fully done.
 * Never throws for one bad row: that row simply stays open and is retried next time.
 */
export async function drainQueue(s: StorageLike, rows: QueueRow[]): Promise<{ done: string[]; failed: { id: string; why: string }[] }> {
  const done: string[] = [];
  const failed: { id: string; why: string }[] = [];
  for (const r of rows) {
    try {
      if (r.path.endsWith('/')) {
        await listFolder(s, r.bucket, r.path.slice(0, -1));
      } else {
        const { error } = await s.remove(r.bucket, [r.path]);
        if (error) throw new Error(error);
      }
      done.push(r.id);
    } catch (e) {
      failed.push({ id: r.id, why: e instanceof Error ? e.message : String(e) });
    }
  }
  return { done, failed };
}

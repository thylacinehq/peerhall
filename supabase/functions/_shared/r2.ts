// Cloudflare R2 over its S3 API, by presigned URL. The secrets come from the function environment
// (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET) and never reach the browser or a log.
import { presignUrl } from './sigv4.ts';

export interface R2Config { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string }

export function r2Config(env: { get(k: string): string | undefined }): R2Config {
  const get = (k: string) => {
    const v = env.get(k);
    if (!v) throw new Error(`${k} is not set`);
    return v;
  };
  return { accountId: get('R2_ACCOUNT_ID'), accessKeyId: get('R2_ACCESS_KEY_ID'), secretAccessKey: get('R2_SECRET_ACCESS_KEY'), bucket: get('R2_BUCKET') };
}

/** The object key of a file's PDF. A file with no class sits under its uploader. */
export const fileKey = (fileId: string, classId: string | null, uploaderId: string) =>
  classId ? `classes/${classId}/files/${fileId}.pdf` : `users/${uploaderId}/files/${fileId}.pdf`;

/** Only keys this system writes may be signed, whatever a caller asks for. */
export const KEY_OK = /^(classes|users)\/[0-9a-f-]{36}\/files\/[0-9a-f-]{36}\.pdf$/;

export const PUT_SECONDS = 300;
export const GET_SECONDS = 300;

const base = (c: R2Config, key: string) => ({
  host: `${c.accountId}.r2.cloudflarestorage.com`,
  path: `/${c.bucket}/${key}`,
  region: 'auto',
  service: 's3',
  accessKeyId: c.accessKeyId,
  secretAccessKey: c.secretAccessKey,
});

/** PUT URL good for 5 minutes, for exactly this content type and byte length. */
export const presignPut = (c: R2Config, key: string, bytes: number, now?: Date) =>
  presignUrl({ ...base(c, key), method: 'PUT', expires: PUT_SECONDS, headers: { 'content-type': 'application/pdf', 'content-length': String(bytes) }, now });

export const presignGet = (c: R2Config, key: string, now?: Date) => presignUrl({ ...base(c, key), method: 'GET', expires: GET_SECONDS, now });

/** The size of an object, or null when it is not there. */
export async function r2Size(c: R2Config, key: string): Promise<number | null> {
  const res = await fetch(await presignUrl({ ...base(c, key), method: 'HEAD', expires: 60 }), { method: 'HEAD' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 HEAD ${res.status}`);
  return Number(res.headers.get('content-length') ?? 0);
}

/** Deleting what is not there is success (S3 answers 204 either way). */
export async function r2Delete(c: R2Config, key: string): Promise<void> {
  const res = await fetch(await presignUrl({ ...base(c, key), method: 'DELETE', expires: 60 }), { method: 'DELETE' });
  if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE ${res.status}`);
}

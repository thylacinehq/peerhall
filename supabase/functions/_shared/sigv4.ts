// AWS Signature Version 4, query-string (presigned URL) form, on Web Crypto only. Works in Deno and Node 20+.
// Kept free of any import so a vitest can run it against AWS's published example (supabase/tests/sigv4.test.js).
// Presigned URLs carry the signature in the query, so the caller can PUT or GET with no Authorization header.

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** RFC 3986 encoding as AWS wants it: unreserved characters stay, everything else is %XX. "/" is kept only in paths. */
export function awsEncode(s: string, keepSlash = false): string {
  return [...enc.encode(s)]
    .map((b) => {
      const c = String.fromCharCode(b);
      return /[A-Za-z0-9\-._~]/.test(c) || (keepSlash && c === '/') ? c : '%' + b.toString(16).toUpperCase().padStart(2, '0');
    })
    .join('');
}

async function hmac(key: ArrayBuffer | Uint8Array | string, data: string): Promise<ArrayBuffer> {
  const raw = typeof key === 'string' ? enc.encode(key) : key;
  const k = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data));
}

export interface PresignInput {
  method: 'GET' | 'PUT' | 'HEAD' | 'DELETE';
  host: string;
  /** Absolute path, unencoded ("/bucket/classes/x/files/y.pdf"). */
  path: string;
  region: string;
  service: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Seconds the URL stays valid (1 to 604800). */
  expires: number;
  /** Headers the caller must send exactly as signed, besides host (for example content-type and content-length). */
  headers?: Record<string, string>;
  /** Extra query parameters to sign (for example response-content-disposition). */
  query?: Record<string, string>;
  now?: Date;
}

/** "20130524T000000Z" */
export const amzDate = (d: Date) => d.toISOString().replace(/[:-]|\.\d{3}/g, '');

export async function presignUrl(i: PresignInput): Promise<string> {
  if (!(i.expires >= 1 && i.expires <= 604800)) throw new Error('expires must be 1 to 604800 seconds');
  const stamp = amzDate(i.now ?? new Date());
  const day = stamp.slice(0, 8);
  const scope = `${day}/${i.region}/${i.service}/aws4_request`;

  const headers: Record<string, string> = { host: i.host };
  for (const [k, v] of Object.entries(i.headers ?? {})) headers[k.toLowerCase()] = v.trim().replace(/\s+/g, ' ');
  const names = Object.keys(headers).sort();
  const signedHeaders = names.join(';');

  const q: Record<string, string> = {
    ...(i.query ?? {}),
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${i.accessKeyId}/${scope}`,
    'X-Amz-Date': stamp,
    'X-Amz-Expires': String(i.expires),
    'X-Amz-SignedHeaders': signedHeaders,
  };
  const canonicalQuery = Object.entries(q)
    .map(([k, v]) => [awsEncode(k), awsEncode(v)] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

  const canonicalUri = awsEncode(i.path, true);
  const canonicalRequest = [
    i.method,
    canonicalUri,
    canonicalQuery,
    names.map((n) => `${n}:${headers[n]}\n`).join(''),
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const toSign = ['AWS4-HMAC-SHA256', stamp, scope, await sha256Hex(canonicalRequest)].join('\n');
  const kDate = await hmac('AWS4' + i.secretAccessKey, day);
  const kRegion = await hmac(kDate, i.region);
  const kService = await hmac(kRegion, i.service);
  const kSigning = await hmac(kService, 'aws4_request');
  const signature = hex(await hmac(kSigning, toSign));

  return `https://${i.host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

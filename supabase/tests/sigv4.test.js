// The presign signer against AWS's published example, and the R2 URL shapes built on it.
import { describe, it, expect } from 'vitest';
import { presignUrl, awsEncode, amzDate } from '../functions/_shared/sigv4.ts';
import { presignPut, presignGet, fileKey, KEY_OK } from '../functions/_shared/r2.ts';

// https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html (example: GET /test.txt, 24 hours)
const AWS = { accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' };

describe('SigV4 presign', () => {
  it('matches the AWS published example byte for byte', async () => {
    const url = await presignUrl({
      method: 'GET', host: 'examplebucket.s3.amazonaws.com', path: '/test.txt', region: 'us-east-1', service: 's3',
      ...AWS, expires: 86400, now: new Date('2013-05-24T00:00:00Z'),
    });
    expect(url).toBe(
      'https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256' +
        '&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request' +
        '&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host' +
        '&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    );
  });

  it('formats the date and encodes like AWS', () => {
    expect(amzDate(new Date('2013-05-24T00:00:00.000Z'))).toBe('20130524T000000Z');
    expect(awsEncode('a b/c~d')).toBe('a%20b%2Fc~d');
    expect(awsEncode('a b/c', true)).toBe('a%20b/c');
  });

  it('refuses an expiry outside 1 second to 7 days', async () => {
    const base = { method: 'GET', host: 'h', path: '/p', region: 'auto', service: 's3', ...AWS };
    await expect(presignUrl({ ...base, expires: 0 })).rejects.toThrow(/expires/);
    await expect(presignUrl({ ...base, expires: 604801 })).rejects.toThrow(/expires/);
  });

  it('signs the headers it is told to, and a different length gives a different signature', async () => {
    const mk = (len) => presignUrl({ method: 'PUT', host: 'h', path: '/b/k.pdf', region: 'auto', service: 's3', ...AWS, expires: 300,
      headers: { 'Content-Type': 'application/pdf', 'Content-Length': String(len) }, now: new Date('2026-12-13T10:00:00Z') });
    const a = await mk(100);
    expect(a).toContain('X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost');
    expect(a).not.toBe(await mk(101));
    expect(a).toBe(await mk(100));
  });
});

describe('R2 URLs', () => {
  const cfg = { accountId: 'acct123', accessKeyId: 'AK', secretAccessKey: 'SK', bucket: 'peerhall-files' };
  const id = '11111111-1111-4111-8111-111111111111';
  const cls = '22222222-2222-4222-8222-222222222222';
  const now = new Date('2026-12-13T10:00:00Z');

  it('builds a 5 minute path-style PUT on the account endpoint for the exact length', async () => {
    const url = new URL(await presignPut(cfg, fileKey(id, cls, 'u'), 4096, now));
    expect(url.host).toBe('acct123.r2.cloudflarestorage.com');
    expect(url.pathname).toBe(`/peerhall-files/classes/${cls}/files/${id}.pdf`);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(url.searchParams.get('X-Amz-Credential')).toBe('AK/20261213/auto/s3/aws4_request');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
    expect(url.search).not.toContain('SK');
  });

  it('builds a 5 minute GET', async () => {
    const url = new URL(await presignGet(cfg, fileKey(id, null, cls), now));
    expect(url.pathname).toBe(`/peerhall-files/users/${cls}/files/${id}.pdf`);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('host');
  });

  it('only keys this system writes pass KEY_OK', () => {
    expect(KEY_OK.test(fileKey(id, cls, 'u'))).toBe(true);
    expect(KEY_OK.test(fileKey(id, null, cls))).toBe(true);
    expect(KEY_OK.test('classes/../../secret.pdf')).toBe(false);
    expect(KEY_OK.test(`classes/${cls}/files/${id}.pdf/extra`)).toBe(false);
  });
});

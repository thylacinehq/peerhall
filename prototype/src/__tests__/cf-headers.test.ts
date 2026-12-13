import { describe, expect, it } from 'vitest';
import { buildHeadersFile, DEFAULT_SUPABASE_URL, R2_ORIGIN } from '../../vite-csp';

describe('buildHeadersFile (Cloudflare _headers)', () => {
  const h = buildHeadersFile();
  it('allows the backends the app talks to and nothing wider', () => {
    expect(h).toContain(DEFAULT_SUPABASE_URL);
    expect(h).toContain(DEFAULT_SUPABASE_URL.replace('https', 'wss'));
    expect(h).toContain(R2_ORIGIN);
    expect(h).not.toMatch(/\*\./);
  });
  it('sends the hardening headers and no unsafe script', () => {
    expect(h).toContain("frame-ancestors 'none'");
    expect(h).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
    for (const k of ['Strict-Transport-Security', 'X-Content-Type-Options: nosniff', 'Referrer-Policy: strict-origin-when-cross-origin', 'Permissions-Policy: camera=(), microphone=(), geolocation=()', 'Cross-Origin-Opener-Policy: same-origin'])
      expect(h).toContain(k);
  });
  it('caches assets for good and never caches the entry page', () => {
    expect(h).toMatch(/\/assets\/\*\n\s+Cache-Control: public, max-age=31536000, immutable/);
    expect(h).toMatch(/\/index\.html\n\s+Cache-Control: no-cache/);
  });
});

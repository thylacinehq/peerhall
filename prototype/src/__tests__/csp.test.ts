import { describe, expect, it } from 'vitest';
import { buildCsp, buildHeadersFile, R2_ORIGIN } from '../../vite-csp';

describe('buildCsp', () => {
  it('allows scripts only from this origin and never eval', () => {
    const csp = buildCsp();
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("worker-src 'self' blob:");
  });
  it('adds the Supabase host to connect-src only when configured', () => {
    expect(buildCsp()).not.toContain('supabase');
    const csp = buildCsp('https://abc.supabase.co');
    expect(csp).toContain('https://abc.supabase.co');
    expect(csp).toContain('wss://abc.supabase.co');
    expect(buildCsp('not a url')).toBe(buildCsp());
  });
  it('lets the app read and write file bytes at R2 only when a backend is configured, and follows a local http stack', () => {
    expect(buildCsp()).not.toContain('r2.cloudflarestorage.com');
    expect(buildCsp('https://abc.supabase.co')).toContain(R2_ORIGIN);
    // Never a wildcard: that would let injected code send data to any R2 account.
    expect(buildCsp('https://abc.supabase.co')).not.toContain('*.r2.cloudflarestorage.com');
    const local = buildCsp('http://127.0.0.1:54321');
    expect(local).toContain('http://127.0.0.1:54321');
    expect(local).toContain('ws://127.0.0.1:54321');
  });
  it('allows Google Identity Services only with a backend, and only its sign-in paths', () => {
    expect(buildCsp()).not.toContain('accounts.google.com');
    const csp = buildCsp('https://abc.supabase.co');
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client");
    expect(csp).toContain('frame-src https://accounts.google.com/gsi/');
    expect(csp).toMatch(/style-src [^;]*https:\/\/accounts\.google\.com\/gsi\/style/);
    expect(csp).toMatch(/connect-src [^;]*https:\/\/accounts\.google\.com(;|$| )/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
    expect(csp).toContain("default-src 'self'");
  });
  it("lets Google's popup hand the token back (COOP allows popups)", () => {
    expect(buildHeadersFile()).toContain('Cross-Origin-Opener-Policy: same-origin-allow-popups');
  });
});

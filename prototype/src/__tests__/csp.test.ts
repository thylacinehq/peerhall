import { describe, expect, it } from 'vitest';
import { buildCsp } from '../../vite-csp';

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
});

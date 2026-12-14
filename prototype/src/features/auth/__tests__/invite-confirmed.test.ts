import { describe, expect, it } from 'vitest';
import { clearCode, forgetConfirmed, rememberConfirmed, wasConfirmed } from '../onboarding';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('invite confirmed before sign-in', () => {
  it('auto-joins only the exact code that was confirmed', () => {
    const st = mem();
    expect(wasConfirmed('77bff90b', st)).toBe(false);
    rememberConfirmed('77bff90b', st);
    expect(wasConfirmed('77bff90b', st)).toBe(true);
    expect(wasConfirmed('aaaaaaaa', st)).toBe(false);
  });
  it('is forgotten after use and when the code is cleared', () => {
    const st = mem();
    rememberConfirmed('77bff90b', st);
    forgetConfirmed(st);
    expect(wasConfirmed('77bff90b', st)).toBe(false);
    rememberConfirmed('77bff90b', st);
    clearCode(st);
    expect(wasConfirmed('77bff90b', st)).toBe(false);
  });
  it('ignores an implausible code', () => {
    const st = mem();
    rememberConfirmed('x', st);
    expect(wasConfirmed('x', st)).toBe(false);
  });
});

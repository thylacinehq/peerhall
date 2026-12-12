import { describe, expect, it, vi } from 'vitest';
import { isStorageFull, requestPersist } from '../storage-errors';

const named = (name: string, extra: object = {}) => Object.assign(new Error(name), { name, ...extra });

describe('isStorageFull', () => {
  it('maps QuotaExceededError and AbortError to storage full', () => {
    expect(isStorageFull(named('QuotaExceededError'))).toBe(true);
    expect(isStorageFull(named('AbortError'))).toBe(true);
    expect(isStorageFull(named('NS_ERROR_DOM_QUOTA_REACHED'))).toBe(true);
    expect(isStorageFull(named('DOMException', { code: 22 }))).toBe(true);
  });
  it('leaves other faults alone', () => {
    expect(isStorageFull(new Error('boom'))).toBe(false);
    expect(isStorageFull(named('SecurityError'))).toBe(false);
    expect(isStorageFull(named('SyntaxError', { code: 22 }))).toBe(false);
    expect(isStorageFull(null)).toBe(false);
    expect(isStorageFull('QuotaExceededError')).toBe(false);
  });
});

describe('requestPersist', () => {
  it('asks once and reports the answer', async () => {
    const persist = vi.fn().mockResolvedValue(true);
    expect(await requestPersist({ persist, persisted: vi.fn().mockResolvedValue(false) })).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });
  it('does not ask again when already persisted', async () => {
    const persist = vi.fn();
    expect(await requestPersist({ persist, persisted: vi.fn().mockResolvedValue(true) })).toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });
  it('never throws', async () => {
    expect(await requestPersist({ persist: () => Promise.reject(new Error('x')), persisted: () => Promise.resolve(false) })).toBe(false);
    expect(await requestPersist(undefined)).toBe(false);
  });
});

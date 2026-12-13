import { describe, expect, it, vi } from 'vitest';
import { CONSENT_VERSION, type Consent } from '../../../data/legal-rules';
import { consentInserts, toConsent } from '../../../data/api/mappers';
import { syncConsent } from '../consent-sync';

const mine = (version = CONSENT_VERSION): Consent => ({ version, acceptedAt: '2026-12-01T00:00:00.000Z', age: 'adult' });
const api = (server: Consent | null | Error) => ({
  current: vi.fn(async () => {
    if (server instanceof Error) throw server;
    return server;
  }),
  record: vi.fn(async () => undefined),
});

describe('syncConsent', () => {
  it('new device: adopts the server consent and never writes or asks again', async () => {
    const a = api(mine()), adopt = vi.fn();
    expect(await syncConsent(a, null, adopt)).toBe('ok');
    expect(adopt).toHaveBeenCalledWith(mine());
    expect(a.record).not.toHaveBeenCalled();
  });
  it('device has it, server does not: writes the terms and age rows once', async () => {
    const a = api(null), adopt = vi.fn();
    await syncConsent(a, mine(), adopt);
    expect(a.record).toHaveBeenCalledTimes(1);
    expect(a.record).toHaveBeenCalledWith(CONSENT_VERSION, 'adult');
    expect(adopt).not.toHaveBeenCalled();
  });
  it('both current: touches nothing', async () => {
    const a = api(mine()), adopt = vi.fn();
    await syncConsent(a, mine(), adopt);
    expect(a.record).not.toHaveBeenCalled();
    expect(adopt).not.toHaveBeenCalled();
  });
  it('server has an OLD terms version: it does not count, so this device writes the current one', async () => {
    const a = api(mine('2026-01-old')), adopt = vi.fn();
    await syncConsent(a, mine(), adopt);
    expect(a.record).toHaveBeenCalledTimes(1);
    expect(adopt).not.toHaveBeenCalled();
  });
  it('neither side has it: writes nothing (the sheet will ask)', async () => {
    const a = api(null);
    expect(await syncConsent(a, null, vi.fn())).toBe('ok');
    expect(a.record).not.toHaveBeenCalled();
  });
  it('an unreachable server reports failed and never throws', async () => {
    expect(await syncConsent(api(new Error('Failed to fetch')), null, vi.fn())).toBe('failed');
    const a = api(null);
    a.record.mockRejectedValue(new Error('rls'));
    expect(await syncConsent(a, mine(), vi.fn())).toBe('failed');
  });
  it('the rows we write read back as current consent (terms version + age_18)', () => {
    const rows = consentInserts(CONSENT_VERSION, 'adult', 'u1').map((r, i) => ({ kind: r.kind, terms_version: 'terms_version' in r ? (r.terms_version as string) : null, granted: r.granted, created_at: `2026-12-01T00:00:0${i}Z` }));
    expect(rows.map((r) => r.kind)).toEqual(['terms', 'age_18']);
    expect(toConsent(rows)?.version).toBe(CONSENT_VERSION);
  });
  it('CONSENT_VERSION equals the version the server demands (private.current_terms_version in the migrations)', () => {
    const files = import.meta.glob('../../../../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const found = Object.keys(files).sort().flatMap((f) => [...files[f].matchAll(/function private\.current_terms_version\(\)[\s\S]*?select\s+'([^']+)'/g)].map((x) => x[1]));
    expect(found.length).toBeGreaterThan(0);
    expect(CONSENT_VERSION).toBe(found[found.length - 1]);
  });
});

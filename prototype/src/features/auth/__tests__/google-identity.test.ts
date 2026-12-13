// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAuthApi } from '../../../data/api/auth';
import { fakeClient } from '../../../data/api/__tests__/fake-client';
import { beginGoogle, GIS_SRC, loadGis, sha256Hex, type GisId, type GisNotification } from '../google-identity';

const note = (o: Partial<Record<'nd' | 'sk' | 'dm', boolean>> & { reason?: string } = {}): GisNotification => ({
  isNotDisplayed: () => !!o.nd,
  isSkippedMoment: () => !!o.sk,
  isDismissedMoment: () => !!o.dm,
  getDismissedReason: () => o.reason ?? 'cancel_called',
});
function fakeGis() {
  const g = { cfg: undefined as Record<string, unknown> | undefined, cb: undefined as ((n: GisNotification) => void) | undefined };
  const gis: GisId = { initialize: (c) => void (g.cfg = c), prompt: (cb) => void (g.cb = cb), renderButton: vi.fn() };
  return { g, gis };
}
const handlers = () => ({ onError: vi.fn(), onDismissed: vi.fn(), onNeedButton: vi.fn(), onSignedIn: vi.fn() });

// No DOM library here: a tiny stand-in for the two things loadGis touches (document.head scripts and window.google).
interface FakeScript { src: string; async: boolean; onload?: () => void; onerror?: () => void; remove(): void }
let scripts: FakeScript[] = [];
const win: { google?: unknown } = {};

describe('Google Identity Services sign-in', () => {
  beforeEach(() => {
    scripts = [];
    delete win.google;
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', {
      createElement: () => {
        const el: FakeScript = { src: '', async: false, remove: () => void (scripts = scripts.filter((x) => x !== el)) };
        return el;
      },
      head: { appendChild: (el: FakeScript) => void scripts.push(el) },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('gives Google the SHA-256 of the nonce and Supabase the raw nonce', async () => {
    const { client, raw } = fakeClient({});
    const { g, gis } = fakeGis();
    const h = handlers();
    await beginGoogle(gis, createAuthApi(client), h, 'client-x');
    expect(g.cfg).toMatchObject({ client_id: 'client-x', ux_mode: 'popup', use_fedcm_for_prompt: true, auto_select: false });
    (g.cfg!.callback as (r: { credential: string }) => void)({ credential: 'id-token' });
    await vi.waitFor(() => expect(h.onSignedIn).toHaveBeenCalled());
    const sent = (raw.auth as { idToken?: { provider: string; token: string; nonce: string } }).idToken!;
    expect(sent).toMatchObject({ provider: 'google', token: 'id-token' });
    expect(sent.nonce).toMatch(/^[0-9a-f]{64}$/);
    expect(await sha256Hex(sent.nonce)).toBe(g.cfg!.nonce);
    expect(g.cfg!.nonce).not.toBe(sent.nonce);
  });

  it('uses a fresh nonce for every attempt', async () => {
    const a = fakeGis(), b = fakeGis();
    const { client } = fakeClient({});
    await beginGoogle(a.gis, createAuthApi(client), handlers());
    await beginGoogle(b.gis, createAuthApi(client), handlers());
    expect(a.g.cfg!.nonce).not.toBe(b.g.cfg!.nonce);
  });

  it('shows a Supabase failure through onError', async () => {
    const { client } = fakeClient({}, { idTokenError: new Error('Nonces mismatch') });
    const { g, gis } = fakeGis();
    const h = handlers();
    await beginGoogle(gis, createAuthApi(client), h);
    (g.cfg!.callback as (r: { credential: string }) => void)({ credential: 't' });
    await vi.waitFor(() => expect(h.onError).toHaveBeenCalled());
    expect(h.onSignedIn).not.toHaveBeenCalled();
  });

  it('re-enables quietly on dismiss, and offers Google\'s button when the browser holds the prompt back', async () => {
    const { client } = fakeClient({});
    const { g, gis } = fakeGis();
    const h = handlers();
    const s = await beginGoogle(gis, createAuthApi(client), h);
    s.prompt();
    g.cb!(note({ dm: true }));
    expect(h.onDismissed).toHaveBeenCalledTimes(1);
    expect(h.onError).not.toHaveBeenCalled();
    g.cb!(note({ dm: true, reason: 'credential_returned' }));
    expect(h.onDismissed).toHaveBeenCalledTimes(1);
    g.cb!(note({ nd: true }));
    expect(h.onNeedButton).toHaveBeenCalledTimes(1);
    const el = { clientWidth: 300 } as HTMLElement;
    s.renderButton(el);
    expect(gis.renderButton).toHaveBeenCalledWith(el, expect.objectContaining({ text: 'continue_with', type: 'standard' }));
  });

  it('rejects when the script does not load in time, so the caller falls back to the redirect', async () => {
    vi.useFakeTimers();
    const r = expect(loadGis(8000)).rejects.toThrow(/too long/);
    expect(scripts.map((x) => x.src)).toEqual([GIS_SRC]);
    await vi.advanceTimersByTimeAsync(8000);
    await r;
    expect(scripts).toEqual([]);
  });

  it('rejects when the script fails to load, and a retry can succeed', async () => {
    const p = loadGis(8000);
    scripts[0].onerror!();
    await expect(p).rejects.toThrow(/could not load/);
    const gis = fakeGis().gis;
    const q = loadGis(8000);
    win.google = { accounts: { id: gis } };
    scripts[0].onload!();
    await expect(q).resolves.toBe(gis);
  });
});

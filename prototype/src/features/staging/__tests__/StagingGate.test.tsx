import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { checkTeam, PRODUCT_URL, StagingGate, StagingGateView, type GateState } from '../StagingGate';
import { Landing } from '../../auth/Landing';
import { createDemoAuth } from '../../../data/api/demo-auth';

const view = (state: GateState) =>
  renderToStaticMarkup(
    <StagingGateView state={state} onRetry={() => undefined} onSignOut={() => undefined}>
      <p>THE APP</p>
    </StagingGateView>,
  );

describe('checkTeam', () => {
  it('admin and developer are the team; no role is outside; a failed read fails closed', async () => {
    expect(await checkTeam(async () => 'admin')).toBe('team');
    expect(await checkTeam(async () => 'developer')).toBe('team');
    expect(await checkTeam(async () => null)).toBe('outside');
    expect(await checkTeam(async () => Promise.reject(new Error('offline')))).toBe('error');
  });
});

describe('StagingGateView', () => {
  it('team: the app, and nothing else', () => {
    expect(view('team')).toBe('<p>THE APP</p>');
  });

  it('checking: a progress state, never the app', () => {
    const out = view('checking');
    expect(out).toContain('Checking your access');
    expect(out).not.toContain('THE APP');
  });

  it('outside: the calm notice, a link to the real Peerhall and Sign out, never the app', () => {
    const out = view('outside');
    expect(out).toContain('data-testid="staging-notice"');
    expect(out).toContain('This is the Peerhall team\u2019s test site.');
    expect(out).toContain('Peerhall itself is at');
    expect(out).toContain(`href="${PRODUCT_URL}"`);
    expect(out).toContain('peerhall.pages.dev');
    expect(out).toContain('Sign out');
    expect(out).not.toContain('THE APP');
  });

  it('error: says so, offers a retry and Sign out, never the app', () => {
    const out = view('error');
    expect(out).toContain('Access could not be checked');
    expect(out).toContain('Try again');
    expect(out).toContain('Sign out');
    expect(out).not.toContain('THE APP');
  });
});

describe('StagingGate', () => {
  it('starts checking: the app is not shown before the server answers', () => {
    const auth = { staffRole: vi.fn(async () => 'developer' as const), signOut: vi.fn(async () => undefined) };
    const out = renderToStaticMarkup(
      <StagingGate auth={auth} userId="u1">
        <p>THE APP</p>
      </StagingGate>,
    );
    expect(out).toContain('Checking your access');
    expect(out).not.toContain('THE APP');
  });
});

describe('signed-out note', () => {
  const landing = (note?: string) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <Landing auth={createDemoAuth(null)} note={note} />
      </MemoryRouter>,
    );
  it('staging shows one line that the site is for the team, in the sign-in card', () => {
    const out = landing('This test site is for the Peerhall team.');
    const card = out.slice(out.indexOf('aria-label="Get started"'));
    expect(card).toContain('This test site is for the Peerhall team.');
  });
  it('without the note (production) the sign-in card is unchanged', () => {
    expect(landing()).not.toContain('test site');
  });
});

describe('demo staff role', () => {
  it('the demo treats its visitor as the team unless told otherwise', async () => {
    const store = new Map<string, string>();
    const st = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    const auth = createDemoAuth(st);
    expect(await auth.staffRole()).toBe('developer');
    store.set('peerhall-demo-staff', 'none');
    expect(await auth.staffRole()).toBeNull();
  });
});

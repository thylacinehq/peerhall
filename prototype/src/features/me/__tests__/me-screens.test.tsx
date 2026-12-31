import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ME_SCREENS, type MeScreenId } from '../me-logic';

// Demo mode (no Supabase env): the screens render against the demo api and demo auth.
const { MePage, MeRowList } = await import('../MePage');
const { MeScreen } = await import('../MeScreens');
const { MeSideView } = await import('../MeSide');
const { HelpPage } = await import('../../legal/HelpPage');
const { SignedInContext } = await import('../../auth/signedIn');

const at = (path: string, pattern: string, el: React.ReactElement) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={pattern} element={el} />
      </Routes>
    </MemoryRouter>,
  );
const screen = (id: string) => at(`/me/${id}`, '/me/:section', <MeScreen />);
const lines = Object.fromEntries(ME_SCREENS.map((s) => [s.id, `line for ${s.id}`])) as Record<MeScreenId, string>;
const rows = (staff: { alert: string | null } | null) => renderToStaticMarkup(<MemoryRouter><MeRowList lines={lines} staff={staff} /></MemoryRouter>);

describe('Me: one row per screen', () => {
  it('the Me page lists every screen as a link to its own route, with its one-line summary', () => {
    const html = at('/me', '/me', <MePage />);
    expect(html).toContain('data-testid="me-rows"');
    for (const s of ME_SCREENS) expect(html, s.id).toContain(`href="/me/${s.id}"`);
    expect(html).toMatch(/Download your data, sign out, or delete your account/);
    // The long scroll is gone: no region headings, no phone jump row of buttons, no actions inline.
    expect(html).not.toContain('r-account');
    expect(html).not.toContain('Delete account</button>');
  });

  it('rows come in page order with Account last; Moderation only for staff, just above Account, with its late count', () => {
    const everyone = rows(null);
    expect(everyone).not.toContain('Moderation');
    expect(everyone).not.toContain('href="/mod"');
    const order = [...everyone.matchAll(/href="\/me\/(\w+)"/g)].map((m) => m[1]);
    expect(order).toEqual(['people', 'settings', 'help', 'account']);
    const staff = rows({ alert: '2 late' });
    expect(staff).toContain('href="/mod"');
    expect(staff).toContain('data-testid="mod-alert"');
    expect(staff).toContain('2 late');
    expect(staff.indexOf('href="/mod"')).toBeLessThan(staff.indexOf('href="/me/account"'));
    expect(staff.indexOf('href="/mod"')).toBeGreaterThan(staff.indexOf('href="/me/help"'));
    expect(rows({ alert: null })).not.toContain('mod-alert');
  });

  it('an old /me#account link opens the Account screen; a notebook anchor stays on Me', () => {
    // <Navigate> renders nothing and moves in an effect, so on the server the page is empty instead of the rows.
    expect(at('/me#account', '/me', <MePage />)).toBe('');
    expect(at('/me#activity', '/me', <MePage />)).toContain('data-testid="me-rows"');
  });

  it('each screen has a way back and its own actions', () => {
    for (const s of ME_SCREENS) expect(screen(s.id), s.id).toContain('href="/me"');
    expect(screen('settings')).toContain('Choose notes for me');
    // Your data lives on Account and data, above sign out; an old /me/data link moves there.
    expect(screen('data')).toBe('');
    const data = screen('account');
    expect(data).toContain('>Download</button>');
    expect(data).toContain('Something about me is wrong');
    expect(data.indexOf('>Download</button>')).toBeLessThan(data.indexOf('Sign out'));
    const help = screen('help');
    // The form is on the page: no second page to open.
    expect(help).toContain('What went wrong, or what worries you?');
    expect(help).toContain('aria-label="What happened?"');
    expect(help).not.toContain('href="/help?about=account"');
    expect(help).toContain('href="/takedown/log"');
    expect(help).toContain('data-testid="grievance-contact"');
    const account = screen('account');
    expect(account).toMatch(/class="btn btn-danger"[^>]*>Delete account/);
    expect(account).toContain('Sign out');
    // Danger last: delete comes after sign out.
    expect(account.indexOf('Delete account')).toBeGreaterThan(account.indexOf('Sign out'));
    expect(screen('people')).toContain('Open messages');
  });

  it('each switch says what on and off do, and the strong line is the one that is true', () => {
    const html = screen('settings');
    expect(html).toMatch(/<dt>On<\/dt><dd>Picks fit your weak modules[^<]*<\/dd><dt>Off<\/dt><dd data-now="true">/);
    expect(html).toMatch(/Shows only when \d+ or more people are in it and \d+ or more in your class have said yes/);
    expect(html).toContain('Your marks, attendance and college portal are never used.');
    expect(html.match(/name="tone"/g)).toHaveLength(2);
  });

  it('/help and /me/help are the same screen; ?about= picks the topic; signed out there are no reports to show', () => {
    const inside = at('/help?about=account', '/help', <HelpPage />);
    expect(inside).toContain('data-testid="me-help"');
    expect(inside).toMatch(/checked=""[^>]*\/><span>My account or sign-in/);
    expect(inside).toContain('My reports');
    expect(inside).not.toContain('Cannot sign in at all');
    const out = at('/help', '/help', <SignedInContext.Provider value={false}><HelpPage /></SignedInContext.Provider>);
    expect(out).not.toContain('My reports');
    expect(out).toContain('Cannot sign in at all');
    expect(out).not.toContain('href="/me"');
  });

  it('at most one teal button on each screen', () => {
    for (const s of ME_SCREENS) expect((screen(s.id).match(/btn-primary/g) ?? []).length, s.id).toBeLessThanOrEqual(1);
  });

  it('an unknown screen goes back to Me', () => {
    expect(screen('nope')).toBe('');
    expect(screen('help')).not.toBe('');
  });
});

describe('the column beside the You pages', () => {
  const who = { name: 'Asha', college: 'Test College', short: 'TC', group: 'Class A' };
  const side = (path: string, staff: { alert: string | null } | null = null) => renderToStaticMarkup(<MemoryRouter><MeSideView path={path} who={who} staff={staff} /></MemoryRouter>);
  const lit = (html: string) => [...html.matchAll(/<a [^>]*>/g)].filter((m) => m[0].includes('aria-current="page"')).map((m) => /href="([^"]+)"/.exec(m[0])?.[1]);
  it('lights the page you are on, /help included, and holds the terms, the privacy notice and the version', () => {
    expect(lit(side('/me'))).toEqual(['/me']);
    expect(lit(side('/me/account'))).toEqual(['/me/account']);
    expect(lit(side('/help'))).toEqual(['/me/help']);
    for (const s of ['href="/terms"', 'href="/privacy"', __APP_VERSION__, 'Asha', 'Test College', 'Class A']) expect(side('/me')).toContain(s);
  });
  it('Moderation is there for a moderator only, with the late count', () => {
    expect(side('/me')).not.toContain('Moderation');
    expect(side('/me', { alert: '2 late' })).toMatch(/href="\/mod"[^>]*>Moderation<span[^>]*>2 late/);
  });
  it('the guide notes stand beside Profile only', () => {
    expect(side('/me')).toContain('What your guide has noted');
    expect(side('/me/settings')).not.toContain('What your guide has noted');
  });
});

describe('no link still points at a region of the old long Me page', () => {
  it('nothing in src links to /me#people, /me#settings or /me#account', () => {
    const src = import.meta.glob(['../../../**/*.{ts,tsx}', '!**/__tests__/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    expect(Object.keys(src).length).toBeGreaterThan(100);
    const stale = Object.entries(src)
      .filter(([, text]) => /['"`]\/me#(people|settings|account|notebook)\b|['"`]#?r-(account|settings|people)['"`]/.test(text))
      .map(([f]) => f);
    expect(stale).toEqual([]);
  });
});

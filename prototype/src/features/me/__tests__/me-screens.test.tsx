import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ME_SCREENS, type MeScreenId } from '../me-logic';

// Demo mode (no Supabase env): the screens render against the demo api and demo auth.
const { MePage, MeRowList } = await import('../MePage');
const { MeScreen } = await import('../MeScreens');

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
    expect(data).toContain('Ask for a correction');
    expect(data.indexOf('>Download</button>')).toBeLessThan(data.indexOf('Sign out'));
    const help = screen('help');
    expect(help).toContain('href="/help?about=account"');
    expect(help).toContain('href="/takedown/log"');
    expect(help).toContain('data-testid="grievance-contact"');
    const account = screen('account');
    expect(account).toMatch(/class="btn btn-danger"[^>]*>Delete account/);
    expect(account).toContain('Sign out');
    // Danger last: delete comes after sign out.
    expect(account.indexOf('Delete account')).toBeGreaterThan(account.indexOf('Sign out'));
    expect(screen('people')).toContain('Open messages');
  });

  it('an unknown screen goes back to Me', () => {
    expect(screen('nope')).toBe('');
    expect(screen('help')).not.toBe('');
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

import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { Rail } from '../Shell';

const show = { today: true, notes: true, search: true, classroom: true, me: true } as const;
const at = (path: string, requests = 0) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Rail show={show} inbox={{ chats: 0, requests }} />
    </MemoryRouter>,
  );
const links = (html: string) => html.match(/<a [\s\S]*?<\/a>/g) ?? [];
const current = (html: string) => links(html).filter((a) => a.includes('aria-current="page"')).map((a) => /href="([^"]+)"/.exec(a)?.[1]);

describe('rail', () => {
  it('names every place under its icon, in one order, with no second search tile', () => {
    const hrefs = links(at('/today')).map((a) => /href="([^"]+)"/.exec(a)?.[1]);
    expect(hrefs).toEqual(['/today', '/classroom', '/notes', '/search', '/messages', '/me']);
    const html = at('/today');
    for (const l of ['Home', 'Class', 'Notes', 'Search', 'People', 'You']) expect(html).toContain(`>${l}<`.slice(1, -1));
  });

  it('lights exactly one place, the wide search and Help included', () => {
    expect(current(at('/today'))).toEqual(['/today']);
    expect(current(at('/search?in=ktu'))).toEqual(['/search']);
    expect(current(at('/messages/x'))).toEqual(['/messages']);
    expect(current(at('/help'))).toEqual(['/me']);
  });

  it('People always shows, and says how many requests wait', () => {
    expect(at('/today')).toContain('href="/messages"');
    expect(at('/today', 2)).toContain('aria-label="People, 2 requests waiting"');
  });
});

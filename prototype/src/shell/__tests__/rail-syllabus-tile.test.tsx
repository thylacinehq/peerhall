import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { Rail } from '../Shell';
import { nodesById } from '../../data/store';
import { boardShort } from '../../features/notes/library-text';

// The rail's wide tile used to say "KTU" and open nothing; the honesty pass hid it. Now it opens search across every
// college on the syllabus (real search covers them through the server's university ring) and is named from the data.
const show = { today: true, notes: true, search: true, classroom: true, me: true } as const;
const at = (path: string) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Rail show={show} inbox={null} />
    </MemoryRouter>,
  );
const linkTo = (html: string, href: string) => html.match(new RegExp(`<a[^>]*href="${href.replace(/[?]/g, '\\?')}"[^>]*>[\\s\\S]*?</a>`))?.[0] ?? '';

describe('rail: the whole-syllabus tile', () => {
  const board = boardShort([...nodesById.values()]);

  it('is named from the syllabus data and opens search across every college', () => {
    expect(board).toBeTruthy();
    const tile = linkTo(at('/today'), '/search?in=ktu');
    expect(tile).toContain(`aria-label="All ${board}, search every college on this syllabus"`);
    expect(tile).toContain(`>${board!.slice(0, 5)}<`);
  });

  it('lights up instead of the Search tile when the wide circle is open', () => {
    const html = at('/search?in=ktu');
    expect(linkTo(html, '/search?in=ktu')).toContain('bg-rail-ink text-rail');
    expect(linkTo(html, '/search')).not.toContain('bg-rail-ink text-rail');
  });
});

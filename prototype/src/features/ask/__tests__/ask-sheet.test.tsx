import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from '../../../data/api';
import { ME } from '../../../data/seed';
import { peopleById } from '../../../data/store';
import { STRONG, helpers, matches } from '../ask-logic';

// The sheet draws into document.body; there is none here, so its parts are drawn in place.
vi.mock('../../../ui/Sheet', () => ({ Sheet: (p: { title: string; children: unknown }) => <section aria-label={p.title}>{p.children as never}</section> }));

const real = api.questions;
afterEach(() => {
  api.questions = real;
});
const html = async (nodeId: string, draft?: string) => {
  const { AskSheet } = await import('../AskSheet');
  return renderToStaticMarkup(<MemoryRouter><AskSheet nodeId={nodeId} draft={draft} onClose={() => {}} /></MemoryRouter>);
};

it('with no questions backend it says so and takes no question', async () => {
  api.questions = undefined;
  const h = await html('daa-m3');
  expect(h).toContain('Asking the class is not open yet.');
  expect(h).not.toContain('<textarea');
});

it('opens with the draft and the module filled in, class first', async () => {
  const h = await html('daa-m3', 'On page 4: ');
  expect(h).toContain('On page 4: ');
  expect(h).toMatch(/<option value="daa-m3" selected=""/);
  expect(h).toContain('Only your class sees it.');
  expect(h).not.toContain('margin');
});

it('opens from a place with no module', async () => {
  expect(await html('')).toContain('<textarea');
});

it('a close kept answer comes first, and only classmates can be asked by name', () => {
  const top = matches('daa-m3', 'Why does Dijkstra fail with negative edges?')[0];
  expect(top.k.title).toMatch(/Dijkstra/);
  expect(top.s).toBeGreaterThanOrEqual(STRONG);
  expect(matches(undefined, 'x')).toEqual([]);
  const me = peopleById.get(ME)!;
  for (const p of helpers('daa')) {
    expect(p.id).not.toBe(ME);
    expect(peopleById.get(p.id)).toMatchObject({ cohort: me.cohort, institutionId: me.institutionId });
  }
});

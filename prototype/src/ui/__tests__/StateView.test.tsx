import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import { COPY, StateView, type StateViewProps } from '../StateView';

const html = (p: StateViewProps) =>
  renderToStaticMarkup(
    <StaticRouter location="/">
      <StateView {...p} />
    </StaticRouter>,
  );

describe('StateView', () => {
  it('renders nothing for a skeleton on its first frame (the 300 ms wait)', () => {
    expect(html({ kind: 'loading', variant: 'list' })).toBe('');
  });

  it('draws a skeleton shaped like the content once the delay is 0', () => {
    for (const variant of ['list', 'tiles', 'page'] as const) {
      const out = html({ kind: 'loading', variant, delay: 0 });
      expect(out).toContain(`data-variant="${variant}"`);
      expect(out).toContain('aria-busy="true"');
    }
  });

  it('shows real counts for progress', () => {
    const out = html({ kind: 'progress', done: 12, total: 48, unit: 'pages', label: 'Reading pages' });
    expect(out).toContain('12 of 48 pages');
    expect(out).toContain('aria-valuenow="12"');
  });

  it('shows no fake count when the total is unknown', () => {
    const out = html({ kind: 'progress', done: 0, total: 0, label: 'Fetching' });
    expect(out).not.toContain(' of ');
    expect(out).not.toContain('aria-valuenow');
  });

  it('error and offline offer retry only when asked', () => {
    expect(html({ kind: 'error', onRetry: () => {} })).toContain('Try again');
    expect(html({ kind: 'error' })).not.toContain('Try again');
    expect(html({ kind: 'offline', onRetry: () => {} })).toContain('Try again');
  });

  it('not-found and not-allowed always carry a way back', () => {
    for (const what of ['link', 'removed', 'taken-down'] as const) expect(html({ kind: 'not-found', what })).toContain('href="/today"');
    for (const why of ['expired', 'not-member', 'wrong-institution'] as const) expect(html({ kind: 'not-allowed', why })).toContain('href="/today"');
    expect(html({ kind: 'not-found', what: 'taken-down' })).toContain('href="/terms"');
  });

  it('says which kind of not-found it is', () => {
    expect(html({ kind: 'not-found', what: 'link' })).toContain(COPY['not-found'].link.title);
    expect(html({ kind: 'not-found', what: 'removed' })).toContain(COPY['not-found'].removed.title);
    expect(html({ kind: 'not-found', what: 'taken-down' })).toContain('copyright');
  });

  it('empty uses the title and action it is given', () => {
    const out = html({ kind: 'empty', title: 'No notes here yet', primary: { label: 'Add a file', onClick: () => {} } });
    expect(out).toContain('No notes here yet');
    expect(out).toContain('Add a file');
  });

  it('default copy is generic and never blames the user', () => {
    const all = JSON.stringify(COPY);
    expect(all).not.toMatch(/KTU|semester|S5|CSE|you (did|forgot)|your fault|!/i);
  });
});

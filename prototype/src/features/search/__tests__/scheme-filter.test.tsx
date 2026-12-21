import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SchemeToggle, groupScheme } from '../scheme-filter';
import type { Group } from '../../../data/search';
import type { LocalFile } from '../../../data/local-db';
import type { Resource } from '../../../data/types';

const page = (ref: string, file?: Partial<Resource>): Group =>
  ({ key: `file:${ref}`, kind: 'page', score: 1, hits: [{ doc: { id: `${ref}#1`, kind: 'page', ref, page: 1, title: '', topic: '', where: '', text: '', circle: 'class', ...(file ? { file } : {}) }, terms: [] }] }) as unknown as Group;

describe('search: which scheme a hit was written for (#12)', () => {
  const demo = [{ id: 'd1', scheme: 'R19' }, { id: 'd2' }] as Resource[];
  it('from the server copy, the demo file, or the device copy; never for other kinds', () => {
    expect(groupScheme(page('s1', { scheme: 'R24' }), [], demo)).toBe('R24');
    expect(groupScheme(page('d1'), [], demo)).toBe('R19');
    expect(groupScheme(page('d2'), [], demo)).toBeUndefined();
    const local = { id: 'local-1', tags: { scheme: { value: 'R19' } } } as unknown as LocalFile;
    expect(groupScheme(page('local-1'), [local], demo)).toBe('R19');
    expect(groupScheme({ ...page('d1'), kind: 'pyq' }, [], demo)).toBeUndefined();
  });
  it('one quiet row: hidden when nothing is held back, "show" closed, "hide" open', () => {
    expect(renderToStaticMarkup(<SchemeToggle n={0} schemes={[]} open={false} onToggle={() => {}} />)).toBe('');
    expect(renderToStaticMarkup(<SchemeToggle n={1} schemes={['R19']} open={false} onToggle={() => {}} />)).toContain('1 file from the R19 scheme: show');
    const open = renderToStaticMarkup(<SchemeToggle n={3} schemes={['R19', 'R15']} open onToggle={() => {}} />);
    expect(open).toContain('3 files from other schemes: hide');
    expect(open).toContain('aria-expanded="true"');
  });
});

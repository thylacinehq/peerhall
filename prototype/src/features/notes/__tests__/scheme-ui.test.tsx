import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { settled, type Syllabus } from '../../../data/api/types';
import type { LocalFile } from '../../../data/local-db';
import type { FileTags } from '../../../data/tags';

const syl: Syllabus = { nodes: [], subjectIds: [], examPortion: [], scheme: 'R24', schemes: ['R24', 'R19'] };
vi.mock('../../../data/api', () => ({ api: { backend: 'demo', subscribe: () => () => undefined, syllabus: () => settled(syl) } }));
vi.mock('../../../data/real-boot', () => ({ refreshRealSyllabus: async () => undefined }));
// A server render reads a zustand store's initial state, so the device files are a plain object here.
const store: { files: LocalFile[] } = { files: [] };
vi.mock('../../../data/local-files', () => ({ useLocalFiles: Object.assign(<T,>(sel: (s: typeof store) => T) => sel(store), { getState: () => store }) }));
const { TagChips } = await import('../TagChips');
const { OtherTerms } = await import('../OtherTerms');
const { otherSchemesLabel } = await import('../../../data/scheme');

const tags = (scheme: FileTags['scheme']): FileTags => ({
  form: { value: null, confidence: 0, ask: true, by: 'rule' },
  role: { value: 'notes', confidence: 0.8, ask: false, by: 'rule' },
  language: { value: 'en', confidence: 0.8, ask: false, by: 'rule' },
  scheme,
  modules: [],
  legibility: 1,
});
const withFile = (t: FileTags) => (store.files = [{ id: 'local-1', name: 'a.pdf', subjectId: 's', pages: [], addedAt: '', tags: t } as unknown as LocalFile]);

describe('upload Done screen: the scheme is shown and can be changed (#12)', () => {
  it('names the scheme from placement, and offers the syllabus schemes, own first', () => {
    withFile(tags({ value: 'R24', confidence: 0.95, ask: false, by: 'rule' }));
    const out = renderToStaticMarkup(<TagChips fileId="local-1" />);
    expect(out).toContain('R24 scheme');
    expect(out).toContain('Written for');
    expect(out.indexOf('R24 scheme</button>')).toBeLessThan(out.indexOf('R19 scheme</button>'));
  });
  it("the uploader's pick is the one shown as chosen", () => {
    withFile(tags({ value: 'R19', confidence: 1, ask: false, by: 'uploader' }));
    const out = renderToStaticMarkup(<TagChips fileId="local-1" />);
    expect(out).toMatch(/aria-checked="true"[^>]*>(<svg[\s\S]*?<\/svg>)?R19 scheme/);
  });
});

describe('Notes: files of another scheme fold into one quiet row', () => {
  const list = [{ f: { id: 'x', nodeId: 'n', scheme: 'R19' } }, { f: { id: 'y', nodeId: 'n', scheme: 'R19' } }];
  it('closed by default, counted, and named by its scheme', () => {
    const out = renderToStaticMarkup(<OtherTerms list={list} label={(n, open) => `${otherSchemesLabel(n, ['R19'])}: ${open ? 'hide' : 'show'}`} card={(x) => <li key={x.f.id}>card {x.f.id}</li>} />);
    expect(out).toContain('2 files from the R19 scheme: show');
    expect(out).toContain('aria-expanded="false"');
    expect(out).not.toContain('card x');
  });
});

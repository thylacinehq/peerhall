import { describe, expect, it } from 'vitest';
import { circleOfRing, mergeHits, readHeadline, search, serverHits, syncLocalFiles } from '../search';
import { nodes } from '../seed';
import type { ServerHit } from '../api/types';
import type { LocalFile } from '../local-db';
import type { Resource } from '../types';

const res = (id: string, nodeId = 'daa', institutionId = 'other-college'): Resource => ({
  id, title: `Title ${id}`, kind: 'notes', nodeId, institutionId, uploaderId: '', source: { kind: 'native' }, at: '2026-12-01', scope: 'global', excerpt: '',
});
const hit = (refId: string, page: number, ring: number, rank: number, snippet = 'the <b>quokkas</b> hop', file: Resource | undefined = res(refId)): ServerHit => ({
  kind: 'page', refId, page, ring, rank, snippet, ...(file ? { file } : {}),
});

describe('server hits', () => {
  it('maps rings to circles: 0 class, 1 college, anything wider the university', () => {
    expect([0, 1, 2, 3].map(circleOfRing)).toEqual(['class', 'college', 'ktu', 'ktu']);
  });

  it('reads a ts_headline as plain text plus the marked words, never as HTML', () => {
    expect(readHeadline('a <b>Dijkstra</b> run on <b>graphs</b>  and <b>dijkstra</b>')).toEqual({ text: 'a Dijkstra run on graphs and dijkstra', terms: ['dijkstra', 'graphs'] });
    expect(readHeadline('<script>x</script>').text).toBe('<script>x</script>');
  });

  it('keeps page hits only, each with its file, page and circle', () => {
    const hs = serverHits([hit('f1', 3, 1, 0.4), { kind: 'message', refId: 'm1', ring: 0, rank: 0.9, snippet: 'x' }, { kind: 'page', refId: 'f2', ring: 0, rank: 0.1, snippet: 'y' }]);
    expect(hs).toHaveLength(1);
    expect(hs[0].doc).toMatchObject({ id: 'page:f1:3', ref: 'f1', page: 3, circle: 'college', title: 'Title f1', nodeId: 'daa' });
    expect(hs[0].doc.file?.id).toBe('f1');
  });

  it('merges by file and page, keeping the better score on one scale', () => {
    const local = serverHits([hit('f1', 1, 0, 10), hit('f1', 2, 0, 5)]);
    const server = serverHits([hit('f1', 2, 0, 0.8), hit('f3', 1, 2, 0.4)]);
    const m = mergeHits(local, server);
    expect(m.map((h) => h.doc.id)).toEqual(['page:f1:1', 'page:f1:2', 'page:f3:1']);
    // f1 p2 was 0.5 of the local best and 1.0 of the server best: the better one stays.
    expect(m[1].score).toBe(1);
    expect(m[2].score).toBe(0.5);
  });
});

describe('search with the server', () => {
  it("finds a classmate's page this device never had, in the right circle", () => {
    const r = search('quokkas', 'class', undefined, false, { server: [hit('srv-1', 4, 0, 0.3)] });
    expect(r.groups).toHaveLength(1);
    expect(r.groups[0].key).toBe('file:srv-1');
    expect(r.groups[0].hits[0].doc).toMatchObject({ page: 4, circle: 'class' });
    expect(r.counts).toEqual({ class: 1, college: 1, ktu: 1 });
  });

  it('counts wider circles, and shows them only when widened', () => {
    const server = [hit('srv-a', 1, 0, 0.5), hit('srv-b', 1, 1, 0.5), hit('srv-c', 2, 2, 0.5), hit('srv-c', 3, 2, 0.2)];
    // Four matching pages in three files: the counts are pages, the files ride alongside (#13).
    expect(search('quokkas', 'ktu', undefined, false, { server }).counts).toEqual({ class: 1, college: 2, ktu: 4 });
    expect(search('quokkas', 'ktu', undefined, false, { server }).files).toEqual({ class: 1, college: 2, ktu: 3 });
    expect(search('quokkas', 'class', undefined, false, { server }).groups.map((g) => g.key)).toEqual(['file:srv-a']);
    const wide = search('quokkas', 'ktu', undefined, false, { server });
    expect(wide.groups.find((g) => g.key === 'file:srv-c')?.hits).toHaveLength(2);
  });

  it('puts the current stage first, then the rest by score', () => {
    const server = [hit('old', 1, 0, 0.9, undefined, res('old', 'old-subject')), hit('now', 1, 0, 0.2, undefined, res('now', 'now-subject'))];
    const plain = search('quokkas', 'class', undefined, false, { server });
    expect(plain.groups.map((g) => g.key)).toEqual(['file:old', 'file:now']);
    const ranked = search('quokkas', 'class', undefined, false, { server, preferred: (n) => n === 'now-subject' });
    expect(ranked.groups.map((g) => g.key)).toEqual(['file:now', 'file:old']);
  });

  it('a file shared from this device is one result, under its server id, with the server record', () => {
    const subjectId = nodes.find((n) => n.kind === 'subject')!.id;
    const mine = {
      id: 'local-shared', serverId: 'srv-mine', name: 'mine.pdf', subjectId, size: 1, addedAt: '2026-12-13', ccBy: false,
      timings: { text: 0, place: 0, total: 0 }, pages: [{ page: 2, text: 'wombats and quokkas', topic: null, module: null, confidence: 'high', checked: false, reason: '' }],
    } as unknown as LocalFile;
    syncLocalFiles([mine]);
    try {
      const r = search('quokkas', 'class', undefined, false, { server: [hit('srv-mine', 2, 0, 0.5)] });
      expect(r.groups).toHaveLength(1);
      expect(r.groups[0].key).toBe('file:srv-mine');
      expect(r.groups[0].hits).toHaveLength(1);
      expect(r.groups[0].hits[0].doc.ref).toBe('local-shared');
      expect(r.groups[0].hits[0].doc.file?.id).toBe('srv-mine');
    } finally {
      syncLocalFiles([]);
    }
  });

  it('with no server answer the demo search is unchanged', () => {
    expect(search('dijkstra', 'ktu', undefined, false, {})).toEqual(search('dijkstra', 'ktu'));
    expect(search('dijkstra', 'ktu', undefined, false, { server: [] }).counts).toEqual({ class: 23, college: 24, ktu: 28 });
  });
});

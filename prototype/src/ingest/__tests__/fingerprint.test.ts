import { describe, expect, it } from 'vitest';
import { containment, findMatch, matchNotice, pageHash, pageHashes, sha256Hex, type Known } from '../fingerprint';

// Generated pages: each is a distinct run of words, long enough to be hashable.
const words = (seed: string, n = 60) => Array.from({ length: n }, (_, i) => `${seed}${i * 7}`).join(' ');
const doc = (seed: string, pages: number) => Array.from({ length: pages }, (_, i) => words(`${seed}p${i}w`));
const HAS = (id: string, texts: string[], sha = id): Known => ({ id, sha256: sha, hashes: pageHashes(texts) });

describe('sha256Hex', () => {
  it('matches a known vector and differs by one byte', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await sha256Hex(new TextEncoder().encode('abd'))).not.toBe(await sha256Hex(new TextEncoder().encode('abc')));
  });
});

describe('pageHash', () => {
  it('ignores case, spacing, punctuation and layout', () => {
    expect(pageHash('Dijkstra finds the shortest path from one vertex to every other vertex in a graph.')).toBe(
      pageHash('  dijkstra FINDS the shortest path,\n from one vertex to every other vertex, in a graph '),
    );
  });
  it('hashes Malayalam, which has no spaces to rely on, and keeps vowel signs', () => {
    const a = pageHash('ഒരു ഗ്രാഫിലെ ഏറ്റവും ചെറിയ പാത കണ്ടെത്താൻ ഡിജ്ക്സ്ട്ര അൽഗോരിതം ഉപയോഗിക്കുന്നു ഓരോ ശീർഷകവും');
    expect(a).not.toBeNull();
    expect(a).not.toBe(pageHash('ഒരു ഗ്രാഫിലെ ഏറ്റവും വലിയ പാത കണ്ടെത്താൻ ഡിജ്ക്സ്ട്ര അൽഗോരിതം ഉപയോഗിക്കുന്നു ഓരോ ശീർഷകവും'));
  });
  it('gives null for a page with too little text (a scan, a title)', () => {
    expect(pageHash('')).toBeNull();
    expect(pageHash('Module 3')).toBeNull();
  });
});

describe('containment and findMatch', () => {
  const base = doc('daa', 10);
  const known = [HAS('first', base, 'sha-first')];

  it('same bytes: same-file', () => {
    expect(findMatch('sha-first', pageHashes(doc('other', 5)), known)?.kind).toBe('same-file');
  });
  it('a re-saved copy (different bytes, same text, extra whitespace) is already-have', () => {
    const resaved = base.map((t) => ` ${t.replace(/ /g, '  ')}\n`);
    const m = findMatch('sha-new', pageHashes(resaved), known);
    expect(m?.kind).toBe('already-have');
    expect(m?.fileId).toBe('first');
    expect(m?.sharedPages).toBe(10);
  });
  it('a copy with pages removed (still >= 90%) is already-have; with too many removed it is not', () => {
    expect(findMatch('s', pageHashes(base.slice(0, 9)), known)?.kind).toBe('already-have');
    expect(findMatch('s', pageHashes([...base.slice(0, 6), ...doc('new', 4)]), known)).toBeNull();
  });
  it('a copy with pages added is extends, and counts the extra pages', () => {
    const m = findMatch('s', pageHashes([...base, ...doc('extra', 3)]), known);
    expect(m?.kind).toBe('extends');
    expect(m?.extraPages).toBe(3);
    expect(matchNotice(m!, "Arjun's notes")).toBe("This looks like Arjun's notes with 3 extra pages. It was added as a new file.");
  });
  it('different notes on the same topic do NOT match', () => {
    const other = Array.from({ length: 10 }, (_, i) => `Dijkstra shortest path greedy relax edge priority queue vertex distance graph weight number ${i} ${words(`mine${i}x`, 40)}`);
    const mixed = base.map((t) => `Dijkstra shortest path greedy relax edge priority queue vertex distance ${t.slice(0, 30)} ${words('else', 40)}`);
    expect(findMatch('s', pageHashes(other), known)).toBeNull();
    expect(findMatch('s', pageHashes(mixed), known)).toBeNull();
  });
  it('image-only pages are never matched: two scans of 20 blank-text pages are not duplicates', () => {
    const scanA = Array(20).fill('');
    const scanB = Array(20).fill('');
    expect(containment(pageHashes(scanA), pageHashes(scanB)).shared).toBe(0);
    expect(findMatch('x', pageHashes(scanA), [HAS('scan', scanB, 'other')])).toBeNull();
  });
  it('a tiny file (under 3 text pages) is not judged by pages alone', () => {
    const small = doc('tiny', 2);
    expect(findMatch('s', pageHashes(small), [HAS('t', small, 'zzz')])).toBeNull();
  });
  it('picks the closest of several', () => {
    const k = [HAS('a', doc('x', 10), 'a'), HAS('b', base, 'b')];
    expect(findMatch('s', pageHashes(base), k)?.fileId).toBe('b');
  });
});

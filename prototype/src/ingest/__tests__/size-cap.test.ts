import { describe, expect, it } from 'vitest';
import { MAX_BYTES, MAX_PAGES, checkFile } from '../../features/notes/upload';

const pdf = (size: number) => ({ name: 'a.pdf', size, type: 'application/pdf' });

describe('size cap', () => {
  it('is 150 MB per file, with the page cap kept', () => {
    expect(MAX_BYTES).toBe(150 * 1024 * 1024);
    expect(MAX_PAGES).toBe(1500);
  });
  it('accepts up to the cap and refuses above it with a clear message', () => {
    expect(checkFile(pdf(MAX_BYTES))).toBeNull();
    expect(checkFile(pdf(MAX_BYTES + 1))).toBe('That file is 150 MB. The limit is 150 MB.');
    expect(checkFile(pdf(200 * 1048576))).toBe('That file is 200 MB. The limit is 150 MB.');
  });
});

import { fromPlacement } from '../../placement/review';
describe('unreadable pages', () => {
  it('keep the neighbours place at low confidence, drop the junk text, and are flagged', () => {
    const pl = (page: number, needs: boolean) => ({ page, needs_vision: needs, module: 'M2', topic: 'Heaps', confidence: 'high' as const });
    const out = fromPlacement(['a', '', 'c'], [pl(1, false), pl(2, true), pl(3, false)], [false, true, false]);
    expect(out[1]).toMatchObject({ textUnreadable: true, needsVision: false, module: 'M2', topic: 'Heaps', confidence: 'low', text: '' });
    expect(out[0].textUnreadable).toBeUndefined();
  });
});

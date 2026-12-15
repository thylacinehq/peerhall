import { describe, expect, it } from 'vitest';
import { asResource } from '../local-files';
import type { LocalFile } from '../local-db';

const file = (extra: Partial<LocalFile> = {}) =>
  ({ id: 'local-1', name: 'graphs.pdf', subjectId: 'daa', size: 1, addedAt: '2026-12-13', ccBy: false, timings: { text: 0, place: 0, total: 0 }, pages: [], ...extra }) as unknown as LocalFile;

describe('asResource', () => {
  it('marks a file that never left the device as only on this device', () => {
    expect(asResource(file()).source.label).toBe('Only on this device');
  });
  it('does not say so once the file is shared', () => {
    expect(asResource(file({ serverId: 'srv-1' })).source.label).toBeUndefined();
  });
});

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocalFile } from '../../../data/local-db';

const publish = vi.fn();
vi.mock('../../../data/api', () => ({ api: { backend: 'supabase', files: { publish: (i: unknown) => publish(i) } } }));
vi.mock('../../../data/local-db', async (orig) => ({
  ...(await orig<typeof import('../../../data/local-db')>()),
  dbGetBytes: vi.fn(async () => new Uint8Array([1, 2, 3])),
  dbSaveMeta: vi.fn(async () => undefined),
  dbListFiles: vi.fn(async () => []),
}));

const { publishLocal, retryUnsent } = await import('../publish');
const { useLocalFiles } = await import('../../../data/local-files');

const file = (o: Partial<LocalFile> = {}): LocalFile => ({
  id: 'up-1', name: 'a.pdf', subjectId: 'daa', size: 3, addedAt: '2026-12-13T00:00:00Z', ccBy: false, pages: [], timings: { text: 0, place: 0, total: 0 },
  origin: 'own', share: 'ktu', attestedAt: '2026-12-13T00:00:00Z', ...o,
});

describe('publishLocal', () => {
  // The first load reads the (empty) device database once; after that the tests set the state themselves.
  beforeAll(() => useLocalFiles.getState().load());
  beforeEach(() => {
    publish.mockReset();
    useLocalFiles.setState({ files: [file()], ready: true });
  });

  it('sends the bytes with the subject code and remembers the server id on the device copy', async () => {
    publish.mockResolvedValue({ fileId: 'srv-1' });
    const out = await publishLocal(file());
    expect(out.serverId).toBe('srv-1');
    expect(publish.mock.calls[0][0]).toMatchObject({ subjectCode: 'DAA' });
    expect(new Uint8Array(publish.mock.calls[0][0].bytes)).toEqual(new Uint8Array([1, 2, 3]));
    expect(useLocalFiles.getState().files[0].serverId).toBe('srv-1');
  });

  it('keeps the device copy and records why when the send fails, then retries it later', async () => {
    publish.mockRejectedValueOnce(new Error('You have used all your upload space (2 GiB).'));
    const out = await publishLocal(file());
    expect(out.serverId).toBeUndefined();
    expect(out.syncError).toMatch(/upload space/);
    expect(useLocalFiles.getState().files[0].syncError).toMatch(/upload space/);

    publish.mockResolvedValue({ fileId: 'srv-2' });
    expect(await retryUnsent()).toBe(1);
    expect(useLocalFiles.getState().files[0]).toMatchObject({ serverId: 'srv-2', syncError: undefined });
  });

  it('sends nothing until the student has answered who made it and ticked that they may share it', async () => {
    publish.mockResolvedValue({ fileId: 'srv-1' });
    for (const o of [{ origin: undefined }, { share: undefined }, { attestedAt: undefined }]) {
      const out = await publishLocal(file(o));
      expect(out.serverId).toBeUndefined();
    }
    expect(publish).not.toHaveBeenCalled();
    useLocalFiles.setState({ files: [file({ attestedAt: undefined, syncError: 'offline' })], ready: true });
    expect(await retryUnsent()).toBe(0);
  });

  it('leaves a failed file alone until its subject is known, so its real reason is kept', async () => {
    publish.mockResolvedValue({ fileId: 'srv-1' });
    useLocalFiles.setState({ files: [file({ subjectId: 'not-loaded-yet', syncError: 'offline' })], ready: true });
    expect(await retryUnsent()).toBe(0);
    expect(publish).not.toHaveBeenCalled();
    expect(useLocalFiles.getState().files[0].syncError).toBe('offline');
  });

  it('does not send a file twice, and never retries files the person did not try to share', async () => {
    publish.mockResolvedValue({ fileId: 'srv-1' });
    await publishLocal(file({ serverId: 'already' }));
    expect(publish).not.toHaveBeenCalled();
    useLocalFiles.setState({ files: [file()], ready: true });
    expect(await retryUnsent()).toBe(0);
    expect(publish).not.toHaveBeenCalled();
  });
});

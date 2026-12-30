/**
 * Sends a file added on this device to the server (R2 for the bytes, the database for the pages), then remembers its
 * server id on the device copy. The device copy stays as the offline cache; the server's copy is what the class sees.
 * In the demo there is no server, so nothing here does anything.
 */
import { dbGetBytes, type LocalFile } from '../../data/local-db';
import { useLocalFiles } from '../../data/local-files';
import { subjectCodeOf } from '../../data/api/subject-code';
import { explain } from '../../data/api/errors';
import { features } from '../../data/features';

const inFlight = new Set<string>();

type Step = 'reserve' | 'send' | 'confirm' | 'pages';

/**
 * Returns the file as it is after the try: with `serverId` when it went through, with `syncError` when it did not
 * (the device copy is kept either way), unchanged in the demo.
 */
export async function publishLocal(file: LocalFile, onStep?: (s: Step) => void): Promise<LocalFile> {
  // Loaded on use: the upload sheet is a lazy chunk and the data layer already sits in the first load.
  // Until the file store is switched on, nothing is sent and nothing is marked as failed: the file is simply on this device.
  if (!features.fileSharing) return file;
  const { api } = await import('../../data/api');
  if (api.backend !== 'supabase' || file.serverId || inFlight.has(file.id)) return file;
  // Nothing leaves the device until the student has said who made it and ticked that they may share it.
  if (!file.origin || !file.share || !file.attestedAt) return file;
  inFlight.add(file.id);
  const store = useLocalFiles.getState();
  try {
    const raw = await dbGetBytes(file.id);
    if (!raw) throw new Error('The file is no longer on this device.');
    const bytes = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
    const sent = await api.files.publish({ local: file, bytes, subjectCode: subjectCodeOf(file.subjectId), onStep });
    if (!sent) return file;
    const next: LocalFile = { ...file, serverId: sent.fileId, syncError: undefined };
    await store.update(next);
    return next;
  } catch (e) {
    const next: LocalFile = { ...file, syncError: explain(e) };
    await store.update(next).catch(() => {});
    return next;
  } finally {
    inFlight.delete(file.id);
  }
}

/**
 * Tries again for files whose last send failed (offline, or the server was down). Once per call; never loops.
 * A file whose subject is not known yet is left for later: at sign-in this can run before the class's syllabus is in,
 * so real-boot.ts calls it again once it is.
 */
export async function retryUnsent(): Promise<number> {
  const { api } = await import('../../data/api');
  if (api.backend !== 'supabase') return 0;
  const store = useLocalFiles.getState();
  await store.load();
  let sent = 0;
  for (const f of useLocalFiles.getState().files.filter((x) => x.syncError && !x.serverId && x.attestedAt && subjectCodeOf(x.subjectId))) {
    if ((await publishLocal(f)).serverId) sent++;
  }
  return sent;
}

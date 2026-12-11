/**
 * A tiny IndexedDB wrapper for files that live only on this device. Two stores: `meta` holds each
 * file's details and placements, `bytes` holds the PDF itself. Kept apart so listing files never
 * reads the PDFs.
 */
import type { PlacedPage } from '../placement/review';

export interface LocalFile {
  id: string;
  /** The name the file had when it was added, e.g. "DAA module 3.pdf". Used as the file column in the labels CSV. */
  name: string;
  subjectId: string;
  size: number;
  addedAt: string;
  ccBy: boolean;
  pages: PlacedPage[];
  /** How long each step took, in milliseconds. */
  timings: { text: number; place: number; total: number };
}

/** Every local file id starts with this; the seeded demo files never do. */
export const LOCAL_PREFIX = 'up-';
export const isLocalId = (id: string) => id.startsWith(LOCAL_PREFIX);

const DB = 'peerhall-local';

let opened: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('meta', { keyPath: 'id' });
      req.result.createObjectStore('bytes');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      opened = null;
      reject(req.error ?? new Error('IndexedDB is not available'));
    };
  });
  return opened;
}

function run<T>(stores: string[], mode: IDBTransactionMode, fn: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  return db().then(
    (d) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = d.transaction(stores, mode);
        const req = fn(tx);
        tx.oncomplete = () => resolve(req ? (req.result as T) : undefined);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write was aborted'));
      }),
  );
}

export const dbListFiles = async (): Promise<LocalFile[]> => ((await run<LocalFile[]>(['meta'], 'readonly', (tx) => tx.objectStore('meta').getAll())) ?? []);

export async function dbSaveFile(meta: LocalFile, bytes: ArrayBuffer): Promise<void> {
  await run(['meta', 'bytes'], 'readwrite', (tx) => {
    tx.objectStore('bytes').put(bytes, meta.id);
    tx.objectStore('meta').put(meta);
  });
}

export async function dbSaveMeta(meta: LocalFile): Promise<void> {
  await run(['meta'], 'readwrite', (tx) => {
    tx.objectStore('meta').put(meta);
  });
}

export async function dbGetBytes(id: string): Promise<Uint8Array | null> {
  const buf = await run<ArrayBuffer>(['bytes'], 'readonly', (tx) => tx.objectStore('bytes').get(id));
  return buf ? new Uint8Array(buf) : null;
}

export async function dbDeleteFile(id: string): Promise<void> {
  await run(['meta', 'bytes'], 'readwrite', (tx) => {
    tx.objectStore('meta').delete(id);
    tx.objectStore('bytes').delete(id);
  });
}

export async function dbClear(): Promise<void> {
  await run(['meta', 'bytes'], 'readwrite', (tx) => {
    tx.objectStore('meta').clear();
    tx.objectStore('bytes').clear();
  });
}

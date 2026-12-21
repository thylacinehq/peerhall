/**
 * A tiny IndexedDB wrapper for files that live only on this device. Two stores: `meta` holds each
 * file's details and placements, `bytes` holds the PDF itself. Kept apart so listing files never
 * reads the PDFs.
 */
import type { PlacedPage } from '../placement/review';
import type { DuplicateMatch } from '../ingest/fingerprint';
import type { PdfMeta } from '../ingest/pdf-text';
import type { FileTags, LocalTagEvent } from './tags';
import type { Origin, UploadShare } from './legal-rules';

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
  /** SHA-256 of the stored bytes (the clean copy when `cleaned`), hex. Absent on files added before DB version 2. */
  sha256?: string;
  /** One hash per page of its normalised text, null for pages with too little text. Absent before version 2. */
  pageHashes?: (string | null)[];
  /** Title, author and so on from the PDF's own Info/XMP. Read only; the PDF is rewritten only to remove active content. */
  pdfMeta?: PdfMeta;
  /** Set when the PDF carried scripts or attachments and the stored bytes are a clean copy without them. */
  cleaned?: boolean;
  /** Set when this file looked like one already on the device. Both copies are kept. */
  duplicateOf?: DuplicateMatch;
  /** Later uploads that looked like this file. Credit stays here: nothing is dropped. */
  alsoAdded?: { fileId: string; kind: DuplicateMatch['kind']; at: string }[];
  /** What kind of file this is (form, role, language, scheme, modules, legibility). Absent before DB version 3. */
  tags?: FileTags;
  /** "Who made this?" Absent on files added before the question existed; those are never sent. */
  origin?: Origin;
  /** The circle the student chose: the class, or everyone on the syllabus. */
  share?: UploadShare;
  /** When the student ticked "I'm allowed to share this, and the answer above is true". Nothing is sent without it. */
  attestedAt?: string;
  /** Set once the file is on the server. The server's copy is the one other people see; this one is the offline cache. */
  serverId?: string;
  /** Why the last try to send it failed, in plain words. Cleared when it goes through. */
  syncError?: string;
}

/** Every local file id starts with this; the seeded demo files never do. */
export const LOCAL_PREFIX = 'up-';
export const isLocalId = (id: string) => id.startsWith(LOCAL_PREFIX);

const DB = 'peerhall-local';
/**
 * v1: meta + bytes. v2: an index on meta.sha256. v3: a `tag_events` store, the on-device log of who set each tag.
 * Existing records are kept as they are: an upgrade only adds.
 */
export const DB_VERSION = 3;

/** The part of IDBDatabase the upgrade touches, so a test can run it without a browser. */
export interface UpgradeDb {
  objectStoreNames: { contains(name: string): boolean };
  createObjectStore(name: string, opts?: { keyPath?: string }): unknown;
}
export interface UpgradeTx {
  objectStore(name: string): { indexNames: { contains(name: string): boolean }; createIndex(name: string, keyPath: string, opts?: { unique?: boolean }): unknown };
}

/** Runs on open when the stored version is older. Adds what is missing and never rewrites or deletes a record. */
export function upgradeLocalDb(d: UpgradeDb, tx: UpgradeTx, oldVersion: number): void {
  if (oldVersion < 1) {
    if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id' });
    if (!d.objectStoreNames.contains('bytes')) d.createObjectStore('bytes');
  }
  if (oldVersion < 2) {
    const meta = tx.objectStore('meta');
    if (!meta.indexNames.contains('sha256')) meta.createIndex('sha256', 'sha256', { unique: false });
  }
  if (oldVersion < 3) {
    if (!d.objectStoreNames.contains('tag_events')) d.createObjectStore('tag_events', { keyPath: 'id' });
  }
}

let opened: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, DB_VERSION);
    req.onupgradeneeded = (e) => upgradeLocalDb(req.result, req.transaction as IDBTransaction, e.oldVersion);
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

/** Files whose original bytes hash to this SHA-256, through the v2 index. */
export async function dbFindBySha(sha256: string): Promise<LocalFile[]> {
  return (await run<LocalFile[]>(['meta'], 'readonly', (tx) => tx.objectStore('meta').index('sha256').getAll(sha256))) ?? [];
}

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

/** Appends one event to the tag log. Events are never edited or removed one by one. */
export async function dbAddTagEvent(e: LocalTagEvent): Promise<void> {
  await run(['tag_events'], 'readwrite', (tx) => {
    tx.objectStore('tag_events').add(e);
  });
}

export async function dbListTagEvents(): Promise<LocalTagEvent[]> {
  return (await run<LocalTagEvent[]>(['tag_events'], 'readonly', (tx) => tx.objectStore('tag_events').getAll())) ?? [];
}

export async function dbClear(): Promise<void> {
  await run(['meta', 'bytes', 'tag_events'], 'readwrite', (tx) => {
    tx.objectStore('meta').clear();
    tx.objectStore('bytes').clear();
    tx.objectStore('tag_events').clear();
  });
}

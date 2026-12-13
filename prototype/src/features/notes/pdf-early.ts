/**
 * The parts of opening a PDF that do not need pdf.js itself, so they can start the moment a viewer
 * mounts instead of waiting for pdf.js (about 150 KB gzip) to arrive first:
 *   - the pdf.js worker (about 370 KB gzip), started as a real Worker so its download runs alongside;
 *   - the file's bytes, fetched here with progress and handed to pdf.js later;
 *   - the page preview, a small WebP made at upload time, shown until the crisp page is drawn.
 * Before this, the three downloads ran one after another and a cold open took 6 s or more on a
 * throttled phone.
 */
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import shapes from '../../data/page-shapes.json';
import { dbGetBytes, isLocalId } from '../../data/local-db';
import { useLocalFiles } from '../../data/local-files';

export { workerUrl };

/** Where a seeded file's PDF is served from. Goes through BASE_URL so Pages' /peerhall/ works. */
export const pdfUrl = (fileId: string) => `${import.meta.env.BASE_URL}samples/${encodeURIComponent(fileId)}.pdf`;

/** The small picture of a page shown while pdf.js loads (see scripts/make-previews.mjs). */
export const previewUrl = (fileId: string, page: number) => `${import.meta.env.BASE_URL}previews/${encodeURIComponent(fileId)}/${page}.webp`;

/** Width over height of a page, if the preview step recorded it. */
export const pageShape = (fileId: string, page: number): number | undefined => (shapes as Record<string, number[]>)[fileId]?.[page - 1];

let worker: Worker | null | undefined;
/** Starts the pdf.js worker once per session. Null where module workers are not available. */
export function warmWorker(): Worker | null {
  if (worker === undefined) {
    try {
      worker = new Worker(workerUrl, { type: 'module' });
    } catch {
      worker = null;
    }
  }
  return worker;
}

/** Loads pdf.js and its worker together. Safe to call many times. */
export function warmReader() {
  warmWorker();
  return import('./pdf');
}

/** Files pdf.js has already parsed this session; their bytes are not fetched again. */
export const parsed = new Set<string>();

type Bytes = (loaded: number, total: number) => void;
interface Fetch {
  bytes: Promise<Uint8Array>;
  listeners: Set<Bytes>;
  last?: [number, number];
}
const fetching = new Map<string, Fetch>();

/**
 * Fetches a file's bytes once, reporting progress to every listener, including one that joins
 * mid-download (React's dev double-mount does that). pdf.js takes the bytes with `take`.
 */
export function fetchPdf(fileId: string, onBytes: Bytes): { bytes: Promise<Uint8Array>; stop: () => void } {
  let e = fetching.get(fileId);
  if (!e) {
    const entry: Fetch = { bytes: Promise.resolve(new Uint8Array()), listeners: new Set() };
    const tell = (loaded: number, total: number) => {
      entry.last = [loaded, total];
      entry.listeners.forEach((l) => l(loaded, total));
    };
    entry.bytes = (async () => {
      if (isLocalId(fileId)) {
        // A file added on this device: its bytes are in IndexedDB, not on the server.
        const local = await dbGetBytes(fileId);
        if (!local) throw Object.assign(new Error('missing'), { name: 'MissingPDFException' });
        tell(local.length, local.length);
        return local;
      }
      // On a server, the bytes live in R2. A copy this device sent is its own cache; anything else is fetched by a
      // short-lived signed URL (pdf.js reads it whole, so the 5 minutes only has to cover the start of the request).
      const mine = useLocalFiles.getState().files.find((f) => f.serverId === fileId);
      if (mine) {
        const cached = await dbGetBytes(mine.id).catch(() => null);
        if (cached) {
          tell(cached.length, cached.length);
          return cached;
        }
      }
      // A dynamic import: this module is loaded early and must not pull the data layer's graph into its own chunk.
      const signed = await import('../../data/api').then(({ api }) => api.files.url(fileId));
      const res = await fetch(signed ?? pdfUrl(fileId));
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { name: 'MissingPDFException' });
      const total = Number(res.headers.get('content-length')) || 0;
      if (!res.body) {
        const buf = new Uint8Array(await res.arrayBuffer());
        tell(buf.length, buf.length);
        return buf;
      }
      const reader = res.body.getReader();
      const parts: Uint8Array[] = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        loaded += value.length;
        tell(loaded, total);
      }
      const buf = new Uint8Array(loaded);
      let at = 0;
      for (const p of parts) {
        buf.set(p, at);
        at += p.length;
      }
      return buf;
    })().catch((err: unknown) => {
      fetching.delete(fileId);
      throw err;
    });
    fetching.set(fileId, entry);
    e = entry;
  }
  const entry = e;
  entry.listeners.add(onBytes);
  if (entry.last) onBytes(...entry.last);
  return {
    bytes: entry.bytes,
    stop: () => {
      entry.listeners.delete(onBytes);
    },
  };
}

/** Hands the bytes over. pdf.js moves them to its worker, so they cannot be used twice. */
export function take(fileId: string): Promise<Uint8Array> {
  const e = fetching.get(fileId);
  fetching.delete(fileId);
  return e ? e.bytes : fetchPdf(fileId, () => {}).bytes.finally(() => fetching.delete(fileId));
}

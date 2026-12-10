/**
 * The pdf.js side of the viewer. Only ever loaded through `import('./pdf')`, so pdf.js and its
 * worker stay out of the Home bundle. The worker is a Vite `?url` asset, which means its URL already
 * carries the base path (`/peerhall/` on Pages).
 */
import { GlobalWorkerOptions, getDocument, RenderingCancelledException, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

export type { PDFDocumentProxy };
export { RenderingCancelledException };

/** Where a seeded file's PDF is served from. Goes through BASE_URL so Pages' /peerhall/ works. */
export const pdfUrl = (fileId: string) => `${import.meta.env.BASE_URL}samples/${encodeURIComponent(fileId)}.pdf`;

type Bytes = (loaded: number, total: number) => void;
interface Entry {
  doc: Promise<PDFDocumentProxy>;
  listeners: Set<Bytes>;
  last?: [number, number];
}
const open = new Map<string, Entry>();

/**
 * Opens a file once per session; later opens reuse the parsed document. Every caller hears the byte
 * progress, including one that subscribes mid-download (React's dev double-mount does exactly that).
 * Returns the document and an unsubscribe.
 */
export function openPdf(fileId: string, onBytes: Bytes): { doc: Promise<PDFDocumentProxy>; stop: () => void } {
  let e = open.get(fileId);
  if (!e) {
    const task = getDocument({ url: pdfUrl(fileId) });
    const entry: Entry = { doc: task.promise, listeners: new Set() };
    task.onProgress = ({ loaded, total }: { loaded: number; total: number }) => {
      entry.last = [loaded, total];
      entry.listeners.forEach((l) => l(loaded, total));
    };
    entry.doc = task.promise.catch((err: unknown) => {
      open.delete(fileId);
      throw err;
    });
    open.set(fileId, entry);
    e = entry;
  }
  const entry = e;
  entry.listeners.add(onBytes);
  if (entry.last) onBytes(...entry.last);
  return {
    doc: entry.doc,
    stop: () => {
      entry.listeners.delete(onBytes);
    },
  };
}

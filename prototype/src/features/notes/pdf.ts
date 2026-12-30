/**
 * The pdf.js side of the viewer. Only ever loaded through `import('./pdf')`, so pdf.js stays out of
 * the Home bundle. The worker and the file's bytes are started earlier, in pdf-early.ts, so they
 * download alongside this module instead of after it.
 */
import { GlobalWorkerOptions, PDFWorker, getDocument, RenderingCancelledException, type PDFDocumentProxy } from 'pdfjs-dist';
import { parsed, take, warmWorker, workerUrl } from './pdf-early';

const port = warmWorker();
if (port) GlobalWorkerOptions.workerPort = port;
else GlobalWorkerOptions.workerSrc = workerUrl;
/** One pdf.js worker for every document, owned here: a document that did not make its worker leaves it alone when closed. */
const worker = port ? PDFWorker.create({ port }) : undefined;

export type { PDFDocumentProxy };
export { RenderingCancelledException };

/**
 * Every PDF here is a stranger's. pdf.js 6 has no eval path for fonts (isEvalSupported is gone) and
 * only runs PDF JavaScript if a viewer turns scripting on, which this app never does. Images are
 * capped so a tiny file that declares a gigapixel image cannot exhaust memory; XFA forms stay off.
 */
const SAFE = { maxImageSize: 16 * 1024 * 1024, enableXfa: false } as const;

interface Opened {
  doc: Promise<PDFDocumentProxy>;
  bytes: number;
}
/** Least recently opened first. */
const open = new Map<string, Opened>();
/** Room for parsed files. The last two always stay, whatever their size: one is on screen. */
const KEEP_BYTES = 100 * 1024 * 1024;

/** Closes the files opened longest ago once they take too much memory. Opening one again fetches it again. */
function trim() {
  let total = 0;
  for (const e of open.values()) total += e.bytes;
  for (const [id, e] of open) {
    if (total <= KEEP_BYTES || open.size <= 2) return;
    if (!parsed.has(id)) continue;
    open.delete(id);
    parsed.delete(id);
    total -= e.bytes;
    void e.doc.then((d) => d.loadingTask.destroy()).catch(() => {});
  }
}

/** Parses a file once; later opens reuse the document while it is kept (see trim). */
export function openPdf(fileId: string): Promise<PDFDocumentProxy> {
  const had = open.get(fileId);
  if (had) {
    open.delete(fileId);
    open.set(fileId, had);
    return had.doc;
  }
  const entry: Opened = {
    bytes: 0,
    doc: take(fileId)
      .then((data) => {
        entry.bytes = data.length;
        return getDocument({ data, worker, ...SAFE }).promise;
      })
      .then((d) => {
        parsed.add(fileId);
        trim();
        return d;
      })
      .catch((err: unknown) => {
        open.delete(fileId);
        parsed.delete(fileId);
        throw err;
      }),
  };
  open.set(fileId, entry);
  return entry.doc;
}

/** Opens a PDF from bytes the caller owns (pdf.js moves them to its worker, so pass a copy). */
export function openBytes(data: Uint8Array): Promise<PDFDocumentProxy> {
  return getDocument({ data, worker, ...SAFE }).promise;
}

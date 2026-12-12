/**
 * The pdf.js side of the viewer. Only ever loaded through `import('./pdf')`, so pdf.js stays out of
 * the Home bundle. The worker and the file's bytes are started earlier, in pdf-early.ts, so they
 * download alongside this module instead of after it.
 */
import { GlobalWorkerOptions, getDocument, RenderingCancelledException, type PDFDocumentProxy } from 'pdfjs-dist';
import { parsed, take, warmWorker, workerUrl } from './pdf-early';

const port = warmWorker();
if (port) GlobalWorkerOptions.workerPort = port;
else GlobalWorkerOptions.workerSrc = workerUrl;

export type { PDFDocumentProxy };
export { RenderingCancelledException };

/**
 * Every PDF here is a stranger's. pdf.js 6 has no eval path for fonts (isEvalSupported is gone) and
 * only runs PDF JavaScript if a viewer turns scripting on, which this app never does. Images are
 * capped so a tiny file that declares a gigapixel image cannot exhaust memory; XFA forms stay off.
 */
const SAFE = { maxImageSize: 16 * 1024 * 1024, enableXfa: false } as const;

const open = new Map<string, Promise<PDFDocumentProxy>>();

/** Parses a file once per session; later opens reuse the document. */
export function openPdf(fileId: string): Promise<PDFDocumentProxy> {
  let doc = open.get(fileId);
  if (!doc) {
    doc = take(fileId)
      .then((data) => getDocument({ data, ...SAFE }).promise)
      .then((d) => {
        parsed.add(fileId);
        return d;
      })
      .catch((err: unknown) => {
        open.delete(fileId);
        parsed.delete(fileId);
        throw err;
      });
    open.set(fileId, doc);
  }
  return doc;
}

/** Opens a PDF from bytes the caller owns (pdf.js moves them to its worker, so pass a copy). */
export function openBytes(data: Uint8Array): Promise<PDFDocumentProxy> {
  return getDocument({ data, ...SAFE }).promise;
}

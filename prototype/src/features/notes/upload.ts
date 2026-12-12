/**
 * Adds a PDF from the student's device: read it, pull the text out of every page, place every page
 * on the syllabus, keep it all in IndexedDB. Runs in the browser, no server. Placement itself is
 * src/placement, the same code the Node scripts use.
 */
import { nodes } from '../../data/seed';
import { isStorageFull, requestPersist } from '../../data/storage-errors';
import { LOCAL_PREFIX, dbGetBytes, type LocalFile } from '../../data/local-db';
import { useLocalFiles } from '../../data/local-files';
import keywords from '../../../scripts/placement/keywords.json';
import { noProvider, placePages } from '../../placement/pipeline';
import { syllabusFromNodes } from '../../placement/syllabus';
import { cleanText, needsVision } from '../../placement/text';
import { fromPlacement } from '../../placement/review';
import { checkPdfBytes, checkPdfDocument } from '../../ingest/pdf-active';

export const MAX_BYTES = 50 * 1024 * 1024;
/** A 50 MB file can still hold tens of thousands of tiny pages; reading each one would hang the tab. */
export const MAX_PAGES = 1500;
/** Longest page text kept for search and for placing again. */
const KEEP_CHARS = 8000;

export type Progress =
  | { step: 'read' }
  | { step: 'text'; page: number; total: number }
  | { step: 'place' }
  | { step: 'save' };

export class UploadError extends Error {
  /** 'storage-full' when the device ran out of room, so the sheet can say so and not blame the file. */
  constructor(
    message: string,
    readonly kind: 'problem' | 'storage-full' = 'problem',
  ) {
    super(message);
  }
}

/** Returns a reason the file cannot be added, or null. */
export function checkFile(file: { name: string; size: number; type: string }): string | null {
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return 'Only PDF files can be added for now.';
  if (file.size === 0) return 'That file is empty.';
  if (file.size > MAX_BYTES) return `That file is ${Math.round(file.size / 1048576)} MB. The limit is 50 MB.`;
  return null;
}

const now = () => performance.now();

export async function addPdf(
  file: File,
  opts: { subjectId: string; ccBy: boolean },
  onProgress: (p: Progress) => void,
): Promise<LocalFile> {
  const bad = checkFile(file);
  if (bad) throw new UploadError(bad);
  const t0 = now();
  onProgress({ step: 'read' });
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf, 0, Math.min(1024, buf.byteLength));
  if (!new TextDecoder('latin1').decode(head).includes('%PDF-')) throw new UploadError('That file is not a PDF.');
  const active = await checkPdfBytes(new Uint8Array(buf));
  if (active) throw new UploadError(active);

  const lib = await import('./pdf');
  let doc;
  try {
    doc = await lib.openBytes(new Uint8Array(buf.slice(0)));
  } catch (err) {
    const name = (err as { name?: string })?.name;
    throw new UploadError(name === 'PasswordException' ? 'This PDF is locked with a password. Remove the password and try again.' : 'This PDF is damaged and could not be read.');
  }

  const activeDoc = await checkPdfDocument(doc);
  if (activeDoc) {
    void doc.loadingTask.destroy();
    throw new UploadError(activeDoc);
  }

  if (doc.numPages > MAX_PAGES) {
    void doc.loadingTask.destroy();
    throw new UploadError(`That PDF has ${doc.numPages} pages. The limit is ${MAX_PAGES}.`);
  }

  const tText = now();
  const raw: { page: number; text: string; needsVision: boolean }[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    onProgress({ step: 'text', page: p, total: doc.numPages });
    const pg = await doc.getPage(p);
    const tc = await pg.getTextContent();
    const text = cleanText(tc.items.map((it) => ('str' in it ? it.str : '')).join(' ')).slice(0, KEEP_CHARS);
    raw.push({ page: p, text, needsVision: needsVision(text) });
    pg.cleanup();
  }
  void doc.loadingTask.destroy();
  const textMs = now() - tText;

  onProgress({ step: 'place' });
  const tPlace = now();
  const placed = await placePages(raw, { subjects: syllabusFromNodes(nodes), subjectId: opts.subjectId, provider: noProvider, keywords });
  const placeMs = now() - tPlace;
  const pages = fromPlacement(raw.map((r) => r.text), placed);

  onProgress({ step: 'save' });
  const meta: LocalFile = {
    id: `${LOCAL_PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    subjectId: opts.subjectId,
    size: file.size,
    addedAt: new Date().toISOString(),
    ccBy: opts.ccBy,
    pages,
    timings: { text: Math.round(textMs), place: Math.round(placeMs * 10) / 10, total: Math.round(now() - t0) },
  };
  try {
    await useLocalFiles.getState().add(meta, buf);
  } catch (err) {
    if (isStorageFull(err)) throw new UploadError('There is no space left on this device for this file.', 'storage-full');
    throw new UploadError('This browser would not save the file. It may be in private mode.');
  }
  // After the first save, ask the browser to keep our files when it clears space. Never blocks the upload.
  void requestPersist();
  return meta;
}

/** The bytes of a stored file, for the viewer. */
export async function localBytes(id: string): Promise<Uint8Array> {
  const b = await dbGetBytes(id);
  if (!b) throw Object.assign(new Error('missing'), { name: 'MissingPDFException' });
  return b;
}

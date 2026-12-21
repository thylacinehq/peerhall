/**
 * Adds a PDF from the student's device: read it, pull the text out of every page, place every page
 * on the syllabus, keep it all in IndexedDB. Runs in the browser, no server. Placement itself is
 * src/placement, the same code the Node scripts use.
 */
import { nodes } from '../../data/seed';
import { SUBJECTS } from '../../data/seed-student';
import { makeStageLookup } from '../../data/stage';
import { isStorageFull, requestPersist } from '../../data/storage-errors';
import { LOCAL_PREFIX, dbAddTagEvent, dbGetBytes, type LocalFile } from '../../data/local-db';
import { useLocalFiles } from '../../data/local-files';
import keywords from '../../../scripts/placement/keywords.json';
import { noProvider, placePages } from '../../placement/pipeline';
import { syllabusFromNodes } from '../../placement/syllabus';
import { cleanText } from '../../placement/text';
import { fromPlacement } from '../../placement/review';
import type { DuplicateMatch, Known } from '../../ingest/fingerprint';
import type { Item } from '../../ingest/pdf-text';
import { publishLocal } from './publish';
import { BLOCKED_TEXT, UPLOAD_OFF_TEXT, ccByAllowed, shareFor, type Origin, type UploadShare } from '../../data/legal-rules';

/** Hard cap per file. The server's bucket limit is the same number (migration 20261214000101). */
export const MAX_BYTES = 150 * 1024 * 1024;
/** A 50 MB file can still hold tens of thousands of tiny pages; reading each one would hang the tab. */
export const MAX_PAGES = 1500;
/** Longest page text kept for search and for placing again. */
const KEEP_CHARS = 8000;

export type Progress =
  | { step: 'read' }
  | { step: 'text'; page: number; total: number }
  | { step: 'place' }
  | { step: 'save' }
  /** Sending to the server (supabase only): asking for room, the bytes, checking they arrived, the page text. */
  | { step: 'send'; part: 'reserve' | 'send' | 'confirm' | 'pages' };

export class UploadError extends Error {
  /** 'storage-full' when the device ran out of room, so the sheet can say so and not blame the file. */
  constructor(
    message: string,
    readonly kind: 'problem' | 'storage-full' | 'refused' = 'problem',
  ) {
    super(message);
  }
}

/** Returns a reason the file cannot be added, or null. */
export function checkFile(file: { name: string; size: number; type: string }): string | null {
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return 'Only PDF files can be added for now.';
  if (file.size === 0) return 'That file is empty.';
  if (file.size > MAX_BYTES) return `That file is ${Math.round(file.size / 1048576)} MB. The limit is ${MAX_BYTES / 1048576} MB.`;
  return null;
}

const now = () => performance.now();

/**
 * Refuses, before any reading, bytes that were removed after a complaint and accounts whose uploads are off. The
 * server checks both again on send; if it cannot be asked now (offline), the read goes on.
 */
export async function uploadGate(sha256: string): Promise<void> {
  const { api } = await import('../../data/api');
  let s;
  try {
    s = await api.files.check(sha256);
  } catch {
    return;
  }
  if (!s.canUpload) throw new UploadError(UPLOAD_OFF_TEXT, 'refused');
  if (s.blocked) throw new UploadError(BLOCKED_TEXT, 'refused');
}

/**
 * Read, place and keep the file on this device. Nothing is sent: the student answers "Who made this?" first, and
 * shareLocal sends it.
 */
export async function addPdf(
  file: File,
  opts: {
    subjectId: string;
    ccBy?: boolean;
    /** The title the student typed; the file's own name when left out. */
    name?: string;
    /** The scheme of the syllabus the file goes on (issue #12): the file's scheme, unless the uploader says otherwise. */
    scheme?: string;
  },
  onProgress: (p: Progress) => void,
): Promise<LocalFile> {
  const bad = checkFile(file);
  if (bad) throw new UploadError(bad);
  const t0 = now();
  onProgress({ step: 'read' });
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf, 0, Math.min(1024, buf.byteLength));
  if (!new TextDecoder('latin1').decode(head).includes('%PDF-')) throw new UploadError('That file is not a PDF.');
  const lib = await import('./pdf');
  // Loaded with the PDF reader, so the Home bundle does not carry the text rules.
  const { joinItems, judgePages, readMeta } = await import('../../ingest/pdf-text');
  const { classify } = await import('../../ingest/classify');
  const { PdfRefused, preparePdf } = await import('../../ingest/pdf-strip');
  // A file with scripts or attachments is rewritten to a clean copy, and that copy is what is kept and shared.
  // pdf-lib runs on this thread (there is no upload worker); a typical notes PDF takes well under a second.
  let prepared;
  try {
    prepared = await preparePdf(
      new Uint8Array(buf),
      (b) => lib.openBytes(b.slice()),
      (d) => void d.loadingTask.destroy(),
    );
  } catch (err) {
    if (err instanceof PdfRefused) throw new UploadError(err.message);
    const name = (err as { name?: string })?.name;
    throw new UploadError(name === 'PasswordException' ? 'This PDF is locked with a password. Remove the password and try again.' : 'This PDF is damaged and could not be read.');
  }
  const { doc, cleaned } = prepared;
  const bytes = prepared.bytes;
  const kept: ArrayBuffer = cleaned ? (bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer) : buf;
  const { findMatch, pageHashes, sha256Hex } = await import('../../ingest/fingerprint');
  const sha256 = await sha256Hex(kept);
  try {
    await uploadGate(sha256);
  } catch (err) {
    void doc.loadingTask.destroy();
    throw err;
  }

  if (doc.numPages > MAX_PAGES) {
    void doc.loadingTask.destroy();
    throw new UploadError(`That PDF has ${doc.numPages} pages. The limit is ${MAX_PAGES}.`);
  }

  // The PDF's own title and author, kept as fields. The bytes are only rewritten to remove active content.
  let pdfMeta: LocalFile['pdfMeta'];
  try {
    pdfMeta = readMeta((await doc.getMetadata()) as Parameters<typeof readMeta>[0]);
  } catch {
    pdfMeta = undefined;
  }

  const tText = now();
  const joined: string[] = [];
  const aspects: number[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    onProgress({ step: 'text', page: p, total: doc.numPages });
    const pg = await doc.getPage(p);
    const vp = pg.getViewport({ scale: 1 });
    aspects.push(vp.height > 0 ? vp.width / vp.height : 0);
    const tc = await pg.getTextContent();
    joined.push(joinItems(tc.items.filter((it): it is typeof it & Item => 'str' in it && 'transform' in it) as Item[]));
    pg.cleanup();
  }
  void doc.loadingTask.destroy();
  // Footers and watermarks go first, then each page is judged: readable, unreadable (legacy-font junk), or a scan.
  const judged = judgePages(joined);
  const full = judged.map((j) => (j.state === 'ok' ? cleanText(j.text) : ''));
  const raw = judged.map((j, i) => ({ page: j.page, text: full[i].slice(0, KEEP_CHARS), needsVision: j.state !== 'ok' }));
  const unreadable = judged.map((j) => j.state === 'unreadable');
  const textMs = now() - tText;

  onProgress({ step: 'place' });
  const tPlace = now();
  const placed = await placePages(raw, { subjects: syllabusFromNodes(nodes), subjectId: opts.subjectId, provider: noProvider, keywords });
  const placeMs = now() - tPlace;
  const pages = fromPlacement(raw.map((r) => r.text), placed, unreadable);
  // What kind of file this is, from free signals only. The uploader confirms it on the next screen.
  const tags = classify({
    pages: pages.map((pg, i) => ({ text: pg.text, needsVision: pg.needsVision, unreadable: unreadable[i], aspect: aspects[i], module: pg.module, confidence: pg.confidence, checked: pg.checked })),
    meta: pdfMeta,
    scheme: opts.scheme,
  });

  onProgress({ step: 'save' });
  const hashes = pageHashes(full);
  const store = useLocalFiles.getState();
  await store.load();
  const known: Known[] = store.files.map((f) => ({ id: f.id, sha256: f.sha256, hashes: f.pageHashes ?? pageHashes(f.pages.map((p) => p.text)) }));
  const duplicateOf = findMatch(sha256, hashes, known) ?? undefined;
  const meta: LocalFile = {
    id: `${LOCAL_PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name: opts.name ?? file.name,
    subjectId: opts.subjectId,
    size: kept.byteLength,
    addedAt: new Date().toISOString(),
    ccBy: opts.ccBy ?? false,
    pages,
    timings: { text: Math.round(textMs), place: Math.round(placeMs * 10) / 10, total: Math.round(now() - t0) },
    sha256,
    pageHashes: hashes,
    tags,
    ...(pdfMeta && Object.keys(pdfMeta).length ? { pdfMeta } : {}),
    ...(duplicateOf ? { duplicateOf } : {}),
    ...(cleaned ? { cleaned: true } : {}),
  };
  try {
    await useLocalFiles.getState().add(meta, kept);
    // The earlier copy keeps its credit and learns about the later one. Nothing is dropped or merged.
    const first = duplicateOf && store.files.find((f) => f.id === duplicateOf.fileId);
    if (duplicateOf && first) await useLocalFiles.getState().update({ ...first, alsoAdded: [...(first.alsoAdded ?? []), { fileId: meta.id, kind: duplicateOf.kind, at: duplicateOf.at }] });
  } catch (err) {
    if (isStorageFull(err)) throw new UploadError('There is no space left on this device for this file.', 'storage-full');
    throw new UploadError('This browser would not save the file. It may be in private mode.');
  }
  // The rules' first word goes in the tag log; the uploader's confirmation is appended after it.
  const at = new Date().toISOString();
  for (const axis of ['form', 'role', 'language', 'scheme'] as const) {
    const value = tags[axis].value;
    if (value) void dbAddTagEvent({ id: `${meta.id}-${axis}-rule`, fileId: meta.id, axis, old: null, new: value, source: 'rule', at }).catch(() => {});
  }
  return meta;
}

/**
 * The student's answer to "Who made this?", the circle and the tick, stored on the device copy, then the file goes up
 * (with a server). A book or website is stored as class-only whatever was asked, and only own notes keep CC BY.
 * A failure keeps the device copy and says why on the returned file.
 */
export async function shareLocal(
  file: LocalFile,
  choice: { origin: Origin; share: UploadShare; ccBy: boolean },
  onProgress: (p: Progress) => void,
): Promise<LocalFile> {
  const next: LocalFile = {
    ...file,
    origin: choice.origin,
    share: shareFor(choice.origin, choice.share),
    ccBy: choice.ccBy && ccByAllowed(choice.origin),
    attestedAt: new Date().toISOString(),
  };
  try {
    await useLocalFiles.getState().update(next);
  } catch (err) {
    if (isStorageFull(err)) throw new UploadError('There is no space left on this device for this file.', 'storage-full');
    throw new UploadError('This browser would not save your answer. It may be in private mode.');
  }
  const out = await publishLocal(next, (part) => onProgress({ step: 'send', part }));
  // Only a file that lives on this device alone needs the browser to keep it when space runs low. Firefox asks the
  // person about this with a permission prompt, so never ask for a file that is safely on the server.
  if (!out.serverId) void requestPersist();
  return out;
}

export interface SubjectGuess {
  id: string;
  code: string;
  name: string;
  /** Set when the guessed subject sits in another stage than the student's own subjects ("This looks like S5 ML"). */
  stage?: number;
}

/** The subject most pages look like, when it is not the one picked ("Most pages look like CN, not DAA"). */
export async function subjectCheck(file: LocalFile): Promise<SubjectGuess | null> {
  const { betterSubject, withModuleNames } = await import('../../placement/subject-check');
  const v = betterSubject(
    file.pages.map((p) => p.text),
    withModuleNames(syllabusFromNodes(nodes)),
    file.subjectId,
    keywords,
  );
  const n = v && nodes.find((x) => x.id === v.better);
  if (!n) return null;
  const other = makeStageLookup(nodes, SUBJECTS).elsewhere(n.id);
  return { id: n.id, code: n.code ?? n.name, name: n.name, ...(other?.stage ? { stage: other.stage } : {}) };
}

/** Places every page again under another subject and saves it; the tags and the student's answers stay. */
export async function moveSubject(file: LocalFile, subjectId: string): Promise<LocalFile> {
  const raw = file.pages.map((p) => ({ page: p.page, text: p.text, needsVision: p.needsVision }));
  const placed = await placePages(raw, { subjects: syllabusFromNodes(nodes), subjectId, provider: noProvider, keywords });
  const next: LocalFile = { ...file, subjectId, pages: fromPlacement(raw.map((r) => r.text), placed, file.pages.map((p) => !!p.textUnreadable)) };
  await useLocalFiles.getState().update(next);
  return next;
}

/** The bytes of a stored file, for the viewer. */
export async function localBytes(id: string): Promise<Uint8Array> {
  const b = await dbGetBytes(id);
  if (!b) throw Object.assign(new Error('missing'), { name: 'MissingPDFException' });
  return b;
}

/** The line to show a student after adding a file that looked like one they already have, or null. */
export async function duplicateNotice(file: LocalFile, all: LocalFile[]): Promise<string | null> {
  const m: DuplicateMatch | undefined = file.duplicateOf;
  if (!m) return null;
  const other = all.find((f) => f.id === m.fileId);
  if (!other) return null;
  const author = other.pdfMeta?.author;
  const { matchNotice } = await import('../../ingest/fingerprint');
  return matchNotice(m, author ? `${author}'s notes` : `"${other.name.replace(/\.pdf$/i, '')}"`);
}

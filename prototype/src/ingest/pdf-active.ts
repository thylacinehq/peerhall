/**
 * Finds active content in a PDF: JavaScript, launch and remote-go-to actions, embedded files, XFA, form submits and
 * rich media. Lecture notes almost never need any of it; an attacker's PDF almost always has one. Students also open
 * these files outside the app (Acrobat, a phone viewer), so a file with any of it is either rewritten to a clean copy
 * (pdf-strip.ts) or turned away.
 *
 * Two layers, because neither is enough alone:
 *   1. findActiveContent: reads the file's own syntax. Compressed streams are skipped (random bytes would give false
 *      hits), but object streams (/ObjStm), which hide whole dictionaries in modern PDFs, are inflated and read too.
 *      Names written with #xx escapes (/J#61vaScript) are decoded first. It fails closed: an object stream it cannot
 *      read (too many, over the inflate budget, a filter it does not know, a broken zlib stream) is reported as
 *      'Unchecked', which the upload treats like active content.
 *   2. checkPdfDocument: asks pdf.js, which has parsed the real structure, for scripts, attachments and XFA.
 * Not a malware scanner: it looks for the doors, not for what is behind them.
 */

/** Names that mean active content, mapped to the name they are reported as. */
const BAD = new Map<string, string>([
  ['JavaScript', 'JavaScript'], ['JS', 'JS'], ['Launch', 'Launch'], ['XFA', 'XFA'],
  ['EmbeddedFile', 'EmbeddedFile'], ['EmbeddedFiles', 'EmbeddedFile'], ['EF', 'EmbeddedFile'], ['FileAttachment', 'EmbeddedFile'],
  ['RichMedia', 'Media'], ['Rendition', 'Media'], ['Sound', 'Media'], ['Movie', 'Media'], ['3D', 'Media'],
  ['ImportData', 'FormAction'], ['SubmitForm', 'FormAction'],
  ['GoToE', 'GoToR'], ['GoToR', 'GoToR'],
]);
/** Reported when part of the file could not be read, so it cannot be called clean. */
export const UNCHECKED = 'Unchecked';
const MAX_OBJSTM = 200;
const MAX_INFLATED = 32 * 1024 * 1024;

const latin1 = new TextDecoder('latin1');

const decodeName = (n: string) => n.replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
const NAME = /\/([^\s/<>[\](){}%]+)/g;

function namesIn(text: string, into: Set<string>) {
  for (const m of text.matchAll(NAME)) {
    const bad = BAD.get(decodeName(m[1]));
    if (bad) into.add(bad);
  }
}

async function inflate(data: Uint8Array, room: number): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > room) { void reader.cancel(); return null; }
      parts.push(value);
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  } catch {
    return null;
  }
}

export interface PdfScan {
  /** Active-content names found, sorted; may include UNCHECKED. */
  found: string[];
  /** The file names an /Encrypt dictionary. Names are never encrypted, so the outer syntax still reads. */
  encrypted: boolean;
}

/** Each stream in the file: its dictionary text and where its data starts and ends. */
function* streams(text: string): Generator<{ dict: string; start: number; end: number }> {
  const re = /\bstream\r?\n/g;
  let from = 0;
  for (;;) {
    re.lastIndex = from;
    const m = re.exec(text);
    if (!m) return;
    const start = m.index + m[0].length;
    const end = text.indexOf('endstream', start);
    // The dictionary sits between this object's "obj" and "stream" (an indirect object's stream always has one).
    const before = text.slice(Math.max(from, m.index - 65536), m.index);
    let objAt = 0;
    for (const h of before.matchAll(/\d+\s+\d+\s+obj\b/g)) objAt = h.index;
    const dict = before.slice(objAt);
    if (end < 0) { yield { dict, start, end: text.length }; return; }
    yield { dict, start, end };
    from = end + 'endstream'.length;
  }
}

/** The file's own syntax: active-content names, whether it is encrypted. `maxInflated` caps object-stream inflation. */
export async function scanPdf(bytes: Uint8Array, maxInflated = MAX_INFLATED): Promise<PdfScan> {
  const found = new Set<string>();
  const text = latin1.decode(bytes);

  // Layer 1a: everything outside stream bodies.
  const outside = text.replace(/\bstream\r?\n[\s\S]*?\bendstream/g, 'stream endstream');
  namesIn(outside, found);
  const encrypted = [...outside.matchAll(NAME)].some((m) => decodeName(m[1]) === 'Encrypt');

  // Layer 1b: object streams carry ordinary objects, compressed. Inflate each (bounded) and read the names.
  let budget = maxInflated;
  let seen = 0;
  for (const s of streams(text)) {
    const names = [...s.dict.matchAll(NAME)].map((m) => decodeName(m[1]));
    if (!names.includes('ObjStm')) continue;
    if (++seen > MAX_OBJSTM || budget <= 0) { found.add(UNCHECKED); break; }
    const raw = bytes.subarray(s.start, s.end);
    // Only no filter or one /FlateDecode with no predictor can be read here. Anything else is not called clean.
    const filters = names.filter((n) => /Decode$/.test(n) || n === 'Fl' || n === 'AHx' || n === 'A85' || n === 'LZW' || n === 'RL' || n === 'Crypt');
    const flate = filters.length === 1 && (filters[0] === 'FlateDecode' || filters[0] === 'Fl');
    if ((filters.length && !flate) || names.includes('Predictor')) { found.add(UNCHECKED); continue; }
    // The EOL before "endstream" is not part of the data, but a real zlib stream may end in a 0x0A byte: try both.
    const eol = raw.length >= 2 && raw[raw.length - 2] === 13 && raw[raw.length - 1] === 10 ? 2
      : raw.length >= 1 && (raw[raw.length - 1] === 10 || raw[raw.length - 1] === 13) ? 1 : 0;
    const out = flate
      ? (await inflate(raw.subarray(0, raw.length - eol), budget)) ?? (eol ? await inflate(raw, budget) : null)
      : raw;
    if (!out) { found.add(UNCHECKED); continue; }
    budget -= out.length;
    namesIn(latin1.decode(out), found);
  }
  return { found: [...found].sort(), encrypted };
}

/** The names of active-content keys the file's own syntax uses, sorted (UNCHECKED when part could not be read). */
export async function findActiveContent(bytes: Uint8Array, maxInflated = MAX_INFLATED): Promise<string[]> {
  return (await scanPdf(bytes, maxInflated)).found;
}

/** The slice of a pdf.js document this check uses, so it can be tested without pdf.js. */
export interface PdfDocLike {
  getJavaScript?: () => Promise<string[] | null>;
  getJSActions?: () => Promise<unknown>;
  getAttachments?: () => Promise<unknown>;
  isPureXfa?: boolean;
}

/** pdf.js returns a Map in some versions and a plain object in others. */
const count = (x: unknown): number => (x instanceof Map ? x.size : x && typeof x === 'object' ? Object.keys(x).length : 0);

/** What pdf.js sees in the parsed structure. */
export async function findActiveContentInDocument(doc: PdfDocLike): Promise<string[]> {
  const found = new Set<string>();
  const ask = async <T,>(f: (() => Promise<T>) | undefined): Promise<T | null> => {
    try { return f ? await f.call(doc) : null; } catch { return null; }
  };
  const js = await ask(doc.getJavaScript);
  if (js && js.length) found.add('JavaScript');
  const acts = await ask(doc.getJSActions);
  if (count(acts)) found.add('JavaScript');
  const att = await ask(doc.getAttachments);
  if (count(att)) found.add('EmbeddedFile');
  if (doc.isPureXfa === true) found.add('XFA');
  return [...found].sort();
}

const WHAT: Record<string, string> = {
  JavaScript: 'scripts', JS: 'scripts', Launch: 'a program launcher', EmbeddedFile: 'embedded files', XFA: 'an XFA form',
  Media: 'embedded media', FormAction: 'form actions', GoToR: 'links into other files', [UNCHECKED]: 'parts that could not be checked',
};

/** One sentence for the person, or null when the list is empty. */
export function activeContentMessage(found: string[]): string | null {
  if (found.length === 0) return null;
  const parts = [...new Set(found.map((n) => WHAT[n] ?? n))];
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `This PDF contains ${list}. For everyone's safety it cannot be added. Print it to a new PDF and add that one.`;
}

/** Null when the bytes look clean, else the sentence to show. */
export async function checkPdfBytes(bytes: Uint8Array): Promise<string | null> {
  return activeContentMessage(await findActiveContent(bytes));
}

export async function checkPdfDocument(doc: PdfDocLike): Promise<string | null> {
  return activeContentMessage(await findActiveContentInDocument(doc));
}

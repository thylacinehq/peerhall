/**
 * Refuses PDFs that carry active content: JavaScript, launch actions, embedded files, XFA forms.
 * Lecture notes almost never do; an attacker's PDF almost always has one. Students also open these files outside
 * the app (Acrobat, a phone viewer), so we do not sanitise, we turn the file away and say why.
 *
 * Two layers, because neither is enough alone:
 *   1. checkPdfBytes: reads the file's own syntax. Compressed streams are skipped (random bytes would give false
 *      hits), but object streams (/ObjStm), which hide whole dictionaries in modern PDFs, are inflated and read too.
 *      Names written with #xx escapes (/J#61vaScript) are decoded first.
 *   2. checkPdfDocument: asks pdf.js, which has parsed the real structure, for scripts, attachments and XFA.
 * Not a malware scanner: it looks for the doors, not for what is behind them.
 */

/** Names that mean active content. /EmbeddedFiles is the name tree that holds /EmbeddedFile entries. */
const BAD = new Set(['JavaScript', 'JS', 'Launch', 'EmbeddedFile', 'EmbeddedFiles', 'XFA']);
const MAX_OBJSTM = 200;
const MAX_INFLATED = 32 * 1024 * 1024;

const latin1 = new TextDecoder('latin1');

function namesIn(text: string, into: Set<string>) {
  for (const m of text.matchAll(/\/([^\s/<>[\](){}%]+)/g)) {
    const name = m[1].replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
    if (BAD.has(name)) into.add(name === 'EmbeddedFiles' ? 'EmbeddedFile' : name);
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

/** The names of active-content keys the file's own syntax uses, sorted. */
/** `maxInflated` is the total bytes object streams may inflate to; tests pass a small one. */
export async function findActiveContent(bytes: Uint8Array, maxInflated = MAX_INFLATED): Promise<string[]> {
  const found = new Set<string>();
  const text = latin1.decode(bytes);

  // Layer 1a: everything outside stream bodies.
  namesIn(text.replace(/\bstream\r?\n[\s\S]*?\bendstream/g, 'stream endstream'), found);

  // Layer 1b: object streams carry ordinary objects, compressed. Inflate each (bounded) and read the names.
  let budget = maxInflated;
  let seen = 0;
  for (const m of text.matchAll(/<<([^>]|>(?!>))*\/ObjStm([^>]|>(?!>))*>>\s*stream\r?\n/g)) {
    if (++seen > MAX_OBJSTM || budget <= 0) break;
    const start = (m.index ?? 0) + m[0].length;
    const end = text.indexOf('endstream', start);
    if (end < 0) continue;
    const raw = bytes.subarray(start, end);
    // The EOL before "endstream" is not part of the data, but a real zlib stream may end in a 0x0A byte: try both.
    const eol = raw.length >= 2 && raw[raw.length - 2] === 13 && raw[raw.length - 1] === 10 ? 2
      : raw.length >= 1 && (raw[raw.length - 1] === 10 || raw[raw.length - 1] === 13) ? 1 : 0;
    const out = /FlateDecode/.test(m[0])
      ? (await inflate(raw.subarray(0, raw.length - eol), budget)) ?? (eol ? await inflate(raw, budget) : null)
      : raw;
    if (!out) continue;
    budget -= out.length;
    namesIn(latin1.decode(out), found);
  }
  return [...found].sort();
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

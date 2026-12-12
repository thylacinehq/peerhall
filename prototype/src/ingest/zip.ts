/**
 * A minimal in-browser zip reader, just enough for a WhatsApp export: find the chat text file in the
 * archive and read it (stored or deflated). Uses DecompressionStream, so no dependency is needed.
 */

export interface ZipEntry {
  name: string;
  method: number;
  compSize: number;
  size: number;
  offset: number;
}

/** Limits for a zip that comes from a stranger's phone. A real WhatsApp export is one text file plus media. */
export const MAX_ZIP_BYTES = 300 * 1024 * 1024;
export const MAX_TEXT_BYTES = 25 * 1024 * 1024;
export const MAX_ENTRIES = 5000;
/** Largest chat text we will inflate. Real chats are a few MB; this stops a zip bomb. */
export const MAX_ENTRY_BYTES = 50 * 1024 * 1024;
/** Text deflates about 5 to 20 times; a bomb is a thousand times or more. */
export const MAX_RATIO = 200;

/** Names a zip can carry that must never be trusted: parent segments, absolute paths, drive letters, NUL, backslashes. */
export function isUnsafeName(name: string): boolean {
  return (
    name.includes('\0') ||
    name.includes('\\') ||
    name.startsWith('/') ||
    /^[a-z]:/i.test(name) ||
    name.split('/').some((seg) => seg === '..')
  );
}

export const isZip = (b: Uint8Array) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5);

export function listZip(bytes: Uint8Array): ZipEntry[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('This does not look like a zip file.');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  if (count === 0xffff || p === 0xffffffff) throw new Error('This zip is too large or uses a format this reader does not support.');
  if (count > MAX_ENTRIES) throw new Error('This zip has too many files. Export the chat again without media.');
  const out: ZipEntry[] = [];
  const dec = new TextDecoder('utf-8');
  for (let i = 0; i < count; i++) {
    if (p < 0 || p + 46 > bytes.length || v.getUint32(p, true) !== 0x02014b50) throw new Error('The zip is damaged.');
    const method = v.getUint16(p + 10, true);
    const compSize = v.getUint32(p + 20, true);
    const size = v.getUint32(p + 24, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const offset = v.getUint32(p + 42, true);
    if (p + 46 + nameLen > bytes.length) throw new Error('The zip is damaged.');
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    if (isUnsafeName(name)) throw new Error('This zip has an unsafe file name and was not opened.');
    out.push({ name, method, compSize, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

export async function readEntry(bytes: Uint8Array, e: ZipEntry, maxBytes = MAX_ENTRY_BYTES): Promise<Uint8Array> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (e.offset + 30 > bytes.length || v.getUint32(e.offset, true) !== 0x04034b50) throw new Error('The zip is damaged.');
  if (e.size > maxBytes) throw new Error('A file inside this zip is too large to read.');
  if (e.method === 8 && e.size > MAX_RATIO * Math.max(e.compSize, 1)) throw new Error('This zip is not a normal chat export.');
  const start = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
  if (start > bytes.length || start + e.compSize > bytes.length) throw new Error('The zip is damaged.');
  const data = bytes.subarray(start, start + e.compSize);
  if (e.method === 0) return data;
  if (e.method !== 8) throw new Error('This zip uses a compression this reader does not support.');
  // The sizes in a header can lie, so count what actually comes out and stop at the cap.
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error('A file inside this zip is too large to read.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Pick the chat file: `_chat.txt`, else the only .txt, else the shallowest .txt. */
export function pickChatEntry(entries: ZipEntry[]): ZipEntry | undefined {
  const txt = entries.filter((e) => /\.txt$/i.test(e.name) && !e.name.endsWith('/'));
  return (
    txt.find((e) => /(^|\/)_chat\.txt$/i.test(e.name)) ??
    [...txt].sort((a, b) => a.name.split('/').length - b.name.split('/').length || b.size - a.size)[0]
  );
}

export interface ChatSource {
  text: string;
  /** Group name guessed from the file name, e.g. "S5 CSE B". */
  groupName?: string;
  /** Names of the other files that came in the zip (photos, PDFs). */
  files: string[];
}

const decode = (b: Uint8Array) => new TextDecoder('utf-8').decode(b).replace(/^﻿/, '');

export function groupNameFrom(fileName: string): string | undefined {
  const m = /WhatsApp Chat (?:with|-)\s*(.+?)(?:\.(?:txt|zip))?$/i.exec(fileName.replace(/^.*[\\/]/, ''));
  return m?.[1]?.trim() || undefined;
}

/** Turn a dropped .txt or .zip into chat text. */
export async function readChatBytes(bytes: Uint8Array, fileName: string): Promise<ChatSource> {
  if (!isZip(bytes)) return { text: decode(bytes), groupName: groupNameFrom(fileName), files: [] };
  const entries = listZip(bytes);
  const chat = pickChatEntry(entries);
  if (!chat) throw new Error('No chat text file inside this zip. Export the chat again from WhatsApp.');
  const text = decode(await readEntry(bytes, chat));
  return {
    text,
    groupName: groupNameFrom(fileName) ?? groupNameFrom(chat.name),
    files: entries.filter((e) => e !== chat && !e.name.endsWith('/')).map((e) => e.name.replace(/^.*\//, '')),
  };
}

export async function readChatFile(file: File): Promise<ChatSource> {
  const zipLike = /\.zip$/i.test(file.name) || file.type === 'application/zip';
  if (file.size > (zipLike ? MAX_ZIP_BYTES : MAX_TEXT_BYTES)) {
    throw new Error(zipLike ? 'That file is too large. Export the chat again without media.' : 'That text file is too large to be a chat export.');
  }
  return readChatBytes(new Uint8Array(await file.arrayBuffer()), file.name);
}

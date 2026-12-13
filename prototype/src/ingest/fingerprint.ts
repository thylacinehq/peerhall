/**
 * Fingerprints for "do we already have this?". Two layers:
 *   1. SHA-256 of the original bytes: the same file, byte for byte.
 *   2. A hash per page of its normalised text, and a containment score between two files. This catches a
 *      re-saved or recompressed copy, and a copy with pages added or removed, because those keep the page text.
 * Page hashes are NOT a similarity score for two students' notes on the same topic: they only match when a
 * page's words are the same, in the same order. Image-only pages have no text, so they have no hash and are
 * never matched (never auto-merged).
 *
 * Start values below, to be tuned on the founder's real PDFs.
 */
import { normalise } from '../data/search';

/** Pages with fewer letters than this are too generic to identify a file (a title page, "Module 3"). */
export const MIN_PAGE_LETTERS = 40;
/** Only this many letters of a page go into its hash, so a page stored with truncated text still matches. */
export const HASH_LETTERS = 2000;
/** A file whose text pages are at least this share contained in another counts as the same notes. */
export const CONTAINED_AT = 0.9;
/** Below this many hashable pages in the smaller file there is not enough to say anything. */
export const MIN_COMPARABLE_PAGES = 3;

export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const data = bytes instanceof Uint8Array ? (bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer) : bytes;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Letters, combining marks and digits of any script, lower-cased, with the search normaliser applied. */
export function pageKey(text: string): string {
  return (normalise(text).toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).join('');
}

/** cyrb53: a fast 53-bit string hash. Not cryptographic, and it does not need to be: it only names a page. */
function cyrb53(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** The hash of one page's text, or null when the page has too little text to identify it. */
export function pageHash(text: string): string | null {
  const key = pageKey(text);
  return key.length < MIN_PAGE_LETTERS ? null : cyrb53(key.slice(0, HASH_LETTERS));
}

export const pageHashes = (texts: string[]): (string | null)[] => texts.map(pageHash);

export interface Containment {
  /** Hashable pages of A, and of B. */
  aPages: number;
  bPages: number;
  /** Distinct page hashes both have. */
  shared: number;
  /** Share of A's hashable pages that B has, and the other way round. 0 when there is nothing to compare. */
  aInB: number;
  bInA: number;
}

export function containment(a: (string | null)[], b: (string | null)[]): Containment {
  const sa = new Set(a.filter((h): h is string => !!h));
  const sb = new Set(b.filter((h): h is string => !!h));
  let shared = 0;
  for (const h of sa) if (sb.has(h)) shared++;
  return { aPages: sa.size, bPages: sb.size, shared, aInB: sa.size ? shared / sa.size : 0, bInA: sb.size ? shared / sb.size : 0 };
}

export type MatchKind =
  /** Same bytes. */
  | 'same-file'
  /** The new file's pages are all (>= 90%) in the existing one: nothing new. */
  | 'already-have'
  /** The existing file's pages are all in the new one, which also has more: the new file extends it. */
  | 'extends';

export interface DuplicateMatch {
  /** The id of the file the student already has. */
  fileId: string;
  kind: MatchKind;
  sharedPages: number;
  /** For 'extends': how many text pages the new file has that the old one lacks. */
  extraPages: number;
  at: string;
}

export interface Known {
  id: string;
  sha256?: string;
  hashes: (string | null)[];
}

/** Best match for a new file among the files already held, or null. Same bytes win; then the largest overlap. */
export function findMatch(sha256: string, hashes: (string | null)[], known: Known[], at = new Date().toISOString()): DuplicateMatch | null {
  let best: { m: DuplicateMatch; score: number } | null = null;
  for (const k of known) {
    if (k.sha256 && k.sha256 === sha256) return { fileId: k.id, kind: 'same-file', sharedPages: containment(hashes, k.hashes).shared, extraPages: 0, at };
    const c = containment(hashes, k.hashes);
    if (Math.min(c.aPages, c.bPages) < MIN_COMPARABLE_PAGES) continue;
    let m: DuplicateMatch | null = null;
    if (c.aInB >= CONTAINED_AT) m = { fileId: k.id, kind: 'already-have', sharedPages: c.shared, extraPages: 0, at };
    else if (c.bInA >= CONTAINED_AT) m = { fileId: k.id, kind: 'extends', sharedPages: c.shared, extraPages: c.aPages - c.shared, at };
    if (m && (!best || c.shared > best.score)) best = { m, score: c.shared };
  }
  return best?.m ?? null;
}

/** What to tell the student. `who` is the other copy's author or file name. */
export function matchNotice(m: DuplicateMatch, who: string): string {
  if (m.kind === 'same-file') return `You already have this: it is the same file as ${who}. It was added again and both copies are kept.`;
  if (m.kind === 'already-have') return `You already have this. It looks like ${who}. It was added anyway, and the first copy keeps its credit.`;
  const n = m.extraPages;
  return `This looks like ${who} with ${n} extra page${n === 1 ? '' : 's'}. It was added as a new file.`;
}

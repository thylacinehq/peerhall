/**
 * Rewrites a PDF that carries active content (pdf-active.ts) into a clean copy: the same pages, nothing that runs.
 * Notes websites attach files and scripts to otherwise plain handwritten-notes PDFs, so refusing those turned away
 * real notes. The copy is what gets stored and shared; the original bytes never leave the device.
 *
 * How: every page of the source is cleaned in place (page keys allowlisted, annotations allowlisted, actions cut),
 * then copied into a brand-new document. Cleaning happens BEFORE the copy because pdf-lib writes every object in a
 * document's context, referenced or not: anything copied and then unlinked would still be in the output bytes. A new
 * document has no catalog-level actions, name trees (/JavaScript, /EmbeddedFiles), AcroForm/XFA, outlines or XMP.
 * The caller rescans the result with the same checks and refuses it if anything is left.
 *
 * Deterministic: no new dates or ids and no object streams, so the same input always gives the same bytes and the
 * same SHA-256 (the takedown blocklist matches by SHA).
 */
import type { PDFArray as PDFArrayT, PDFDict as PDFDictT, PDFObject, PDFRef as PDFRefT } from 'pdf-lib';
import { UNCHECKED, activeContentMessage, findActiveContent, findActiveContentInDocument, scanPdf, type PdfDocLike } from './pdf-active';

/** Page keys a page needs to look the same. Everything else (/AA, /B, /PieceInfo, /Metadata...) goes. */
const PAGE_KEYS = new Set(['Type', 'Resources', 'MediaBox', 'CropBox', 'BleedBox', 'TrimBox', 'ArtBox', 'Rotate', 'Contents', 'Group', 'UserUnit', 'Annots']);
/** Markup a student or a scanner app adds. Link is kept separately, only for a web or mail address. */
const ANNOTS = new Set(['Text', 'Popup', 'Highlight', 'Underline', 'StrikeOut', 'Squiggly', 'Ink', 'Square', 'Circle', 'Line', 'Polygon', 'PolyLine', 'FreeText', 'Stamp', 'Caret']);
/** Keys on a kept annotation that point at actions, other pages or other objects (which would be copied with it). */
const ANNOT_CUT = ['AA', 'A', 'Dest', 'Parent', 'P', 'IRT'];

const decode = (n: string) => n.replace(/^\//, '').replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));

export class StripError extends Error {}

/** A clean copy of `bytes`. Throws StripError when the file cannot be read or rewritten. */
export async function stripPdf(bytes: Uint8Array): Promise<Uint8Array> {
  const { PDFDocument, PDFArray, PDFDict, PDFName, PDFRef, PDFString, PDFHexString } = await import('pdf-lib');
  let src;
  try {
    src = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: false });
  } catch {
    throw new StripError('unreadable');
  }
  const ctx = src.context;
  const look = (o: PDFObject | undefined): PDFObject | undefined => (o instanceof PDFRef ? ctx.lookup(o) : o);
  const nameOf = (o: PDFObject | undefined): string | null => {
    const v = look(o);
    return v instanceof PDFName ? decode(v.asString()) : null;
  };
  const text = (o: PDFObject | undefined): string | null => {
    const v = look(o);
    return v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : null;
  };

  /** A Link's /A rebuilt as a bare URI action, or null when it is anything else. */
  const safeUri = (a: PDFObject | undefined): PDFDictT | null => {
    const act = look(a);
    if (!(act instanceof PDFDict) || nameOf(act.get(PDFName.of('S'))) !== 'URI') return null;
    const uri = text(act.get(PDFName.of('URI')));
    if (!uri || !/^(https?:|mailto:)/i.test(uri.trim())) return null;
    const out = ctx.obj({ S: 'URI' });
    out.set(PDFName.of('URI'), (look(act.get(PDFName.of('URI'))) as PDFObject).clone());
    return out;
  };

  /** A form field with something filled in (its own value or its parent field's). */
  const filled = (widget: PDFDictT): boolean => {
    let d: PDFObject | undefined = widget;
    for (let up = 0; d instanceof PDFDict && up < 8; up++) {
      const v = look(d.get(PDFName.of('V')));
      if (v instanceof PDFName ? nameOf(v) !== 'Off' : v instanceof PDFArray ? v.size() > 0 : v !== undefined && text(v) !== '') return true;
      d = look(d.get(PDFName.of('Parent')));
    }
    return false;
  };
  /** Text on a kept annotation as hex, so words in it ("HTML/CSS/JS", a /JavaScript web address) do not read as PDF keys. */
  const hexText = (d: PDFDictT) => {
    for (const [k, o] of d.entries()) {
      const v = look(o);
      if (v instanceof PDFString) d.set(k, PDFHexString.of(Array.from(v.asBytes(), (b) => b.toString(16).padStart(2, '0')).join('')));
    }
  };

  const pages = src.getPages();
  if (!pages.length) throw new StripError('no pages');
  const kept: (PDFRefT | PDFDictT)[][] = [];
  for (const page of pages) {
    const node = page.node;
    for (const key of node.keys()) {
      const k = decode(key.asString());
      if (k !== 'Parent' && !PAGE_KEYS.has(k)) node.delete(key);
    }
    const list = look(node.get(PDFName.of('Annots')));
    const keep: (PDFRefT | PDFDictT)[] = [];
    if (list instanceof PDFArray) {
      for (let i = 0; i < list.size(); i++) {
        const entry = list.get(i);
        const annot = look(entry);
        if (!(annot instanceof PDFDict)) continue;
        const sub = nameOf(annot.get(PDFName.of('Subtype')));
        // The copy has no form, so answers typed into one would vanish. The file is refused instead: printing it keeps them.
        if (sub === 'Widget' && filled(annot)) throw new StripError('filled form');
        const uri = sub === 'Link' ? safeUri(annot.get(PDFName.of('A'))) : null;
        if (!(sub && ANNOTS.has(sub)) && !uri) continue;
        for (const k of ANNOT_CUT) annot.delete(PDFName.of(k));
        // A markup note's popup is copied with it; it must not lead back to the page or carry actions either.
        const popup = look(annot.get(PDFName.of('Popup')));
        if (popup instanceof PDFDict && nameOf(popup.get(PDFName.of('Subtype'))) === 'Popup') {
          for (const k of ANNOT_CUT) popup.delete(PDFName.of(k));
          hexText(popup);
        }
        else annot.delete(PDFName.of('Popup'));
        hexText(annot);
        if (uri) {
          hexText(uri);
          annot.set(PDFName.of('A'), uri);
        }
        keep.push(entry instanceof PDFRef ? entry : annot);
      }
    }
    node.delete(PDFName.of('Annots'));
    if (keep.length) node.set(PDFName.of('Annots'), ctx.obj(keep));
    kept.push(keep);
  }

  try {
    const out = await PDFDocument.create({ updateMetadata: false });
    const copied = await out.copyPages(src, pages.map((_, i) => i));
    copied.forEach((p, i) => {
      out.addPage(p);
      // Each kept annotation points back at its new page.
      const annots = p.node.lookupMaybe(PDFName.of('Annots'), PDFArray) as PDFArrayT | undefined;
      if (!annots || !kept[i].length) return;
      for (let j = 0; j < annots.size(); j++) {
        const a = annots.lookup(j);
        if (a instanceof PDFDict) a.set(PDFName.of('P'), p.ref);
      }
    });
    // The title and author help the student find the file again; only plain strings are carried over.
    const title = src.getTitle();
    const author = src.getAuthor();
    const subject = src.getSubject();
    if (title) out.setTitle(title);
    if (author) out.setAuthor(author);
    if (subject) out.setSubject(subject);
    return await out.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false });
  } catch {
    throw new StripError('unwritable');
  }
}

/** The file was turned away; `message` is the sentence to show. */
export class PdfRefused extends Error {}

const refuse = (found: string[]): never => {
  throw new PdfRefused(activeContentMessage(found) ?? activeContentMessage([UNCHECKED])!);
};

/**
 * The bytes to keep for a PDF, opened and checked by both layers. A file with nothing active is returned as it came;
 * one with active content is rewritten by stripPdf, checked again by both layers, and refused if anything is left.
 * An encrypted file cannot be rewritten here, so encrypted and active is refused. `open` is pdf.js (errors from it,
 * such as a password, pass through); `close` releases a document that is not returned.
 */
export async function preparePdf<D extends PdfDocLike>(
  bytes: Uint8Array,
  open: (b: Uint8Array) => Promise<D>,
  close: (d: D) => void,
): Promise<{ bytes: Uint8Array; doc: D; cleaned: boolean }> {
  const scan = await scanPdf(bytes);
  let found = scan.found;
  if (scan.encrypted && found.length) {
    const named = found.filter((n) => n !== UNCHECKED);
    if (named.length) refuse(named);
    // Encrypted object streams cannot be read here; pdf.js, which can decrypt them, is asked next.
    found = [];
  }
  if (!found.length) {
    const doc = await open(bytes);
    const seen = await findActiveContentInDocument(doc);
    if (!seen.length) return { bytes, doc, cleaned: false };
    close(doc);
    if (scan.encrypted) refuse(seen);
    found = seen;
  }
  let clean: Uint8Array;
  try {
    clean = await stripPdf(bytes);
  } catch {
    return refuse(found);
  }
  const left = await findActiveContent(clean);
  if (left.length) refuse(left);
  const doc = await open(clean);
  const seen = await findActiveContentInDocument(doc);
  if (seen.length) {
    close(doc);
    refuse(seen);
  }
  return { bytes: clean, doc, cleaned: true };
}

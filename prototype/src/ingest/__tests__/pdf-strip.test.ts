// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts, type PDFRef } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { UNCHECKED, findActiveContent, findActiveContentInDocument, type PdfDocLike } from '../pdf-active';
import { PdfRefused, preparePdf, stripPdf } from '../pdf-strip';

const enc = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const latin1 = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
const PAYLOAD = 'SECRET-PAYLOAD-7f3a9c-DO-NOT-KEEP';

/** A one-page notes PDF with real text, plus whatever `dirty` adds. Saved without object streams unless asked. */
async function make(dirty: (d: PDFDocument, page: PDFRef) => void = () => {}, useObjectStreams = false): Promise<Uint8Array> {
  const d = await PDFDocument.create({ updateMetadata: false });
  const font = await d.embedFont(StandardFonts.Helvetica);
  const p = d.addPage([400, 300]);
  p.drawText('Module 3: Greedy algorithms', { x: 30, y: 250, size: 14, font });
  p.drawText('Kruskal picks the lightest safe edge.', { x: 30, y: 220, size: 12, font });
  dirty(d, p.ref);
  return d.save({ useObjectStreams });
}

const annot = (d: PDFDocument, page: PDFRef, fields: Record<string, unknown>) => {
  const ref = d.context.register(d.context.obj({ Type: 'Annot', Rect: [10, 10, 60, 60], ...fields } as never));
  const node = d.context.lookup(page) as PDFDict;
  const list = (node.lookupMaybe(PDFName.of('Annots'), PDFArray) ?? d.context.obj([])) as PDFArray;
  list.push(ref);
  node.set(PDFName.of('Annots'), list);
  return ref;
};
const js = (d: PDFDocument) => d.context.obj({ S: 'JavaScript', JS: PDFString.of('app.alert(1)') });

async function pdfjs(bytes: Uint8Array) {
  return getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
}
async function pageText(bytes: Uint8Array): Promise<string> {
  const doc = await pdfjs(bytes);
  const pg = await doc.getPage(1);
  const tc = await pg.getTextContent();
  const out = tc.items.map((it) => ('str' in it ? it.str : '')).join('|');
  await doc.loadingTask.destroy();
  return out;
}
async function subtypes(bytes: Uint8Array): Promise<string[]> {
  const d = await PDFDocument.load(bytes);
  const list = d.getPages()[0].node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!list) return [];
  return list.asArray().map((_, i) => ((list.lookup(i, PDFDict).get(PDFName.of('Subtype')) as PDFName).asString()));
}
async function links(bytes: Uint8Array): Promise<string[]> {
  const doc = await pdfjs(bytes);
  const out = (await (await doc.getPage(1)).getAnnotations()).map((a: { url?: string }) => a.url).filter((u): u is string => !!u);
  await doc.loadingTask.destroy();
  return out;
}
const sha = async (b: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b as BlobPart as ArrayBuffer)), (x) => x.toString(16).padStart(2, '0')).join('');

/** Strips, then checks the result against both layers and that the page still reads the same. */
async function stripAndCheck(dirty: Uint8Array): Promise<Uint8Array> {
  expect((await findActiveContent(dirty)).length).toBeGreaterThan(0);
  const clean = await stripPdf(dirty);
  expect(await findActiveContent(clean)).toEqual([]);
  const doc = await pdfjs(clean);
  expect(await findActiveContentInDocument(doc as unknown as PdfDocLike)).toEqual([]);
  await doc.loadingTask.destroy();
  expect(await pageText(clean)).toBe(await pageText(dirty));
  return clean;
}

describe('stripPdf', () => {
  it('drops an OpenAction script', async () => {
    await stripAndCheck(await make((d) => d.catalog.set(PDFName.of('OpenAction'), js(d))));
  });
  it('drops a document-level script in the Names tree', async () => {
    await stripAndCheck(await make((d) => {
      const tree = d.context.obj({ Names: [PDFHexString.fromText('init'), d.context.register(js(d))] });
      d.catalog.set(PDFName.of('Names'), d.context.obj({ JavaScript: d.context.register(tree) }));
    }));
  });
  it('drops embedded files in the Names tree, payload bytes included', async () => {
    const dirty = await make((d) => { void d.attach(enc(PAYLOAD), 'tool.exe', { mimeType: 'application/octet-stream' }); });
    expect(await findActiveContent(dirty)).toContain('EmbeddedFile');
    const clean = await stripAndCheck(dirty);
    expect(latin1(clean)).not.toContain('tool.exe');
  });
  it('drops a FileAttachment annotation and its payload bytes are gone from the output', async () => {
    const dirty = await make((d, page) => {
      const file = d.context.register(d.context.stream(PAYLOAD, { Type: 'EmbeddedFile' }));
      const spec = d.context.register(d.context.obj({ Type: 'Filespec', F: PDFString.of('x.bin'), EF: { F: file } }));
      annot(d, page, { Subtype: 'FileAttachment', FS: spec, P: page });
      annot(d, page, { Subtype: 'Ink', InkList: [[10, 10, 20, 20]], P: page });
    });
    expect(latin1(dirty)).toContain(PAYLOAD);
    const clean = await stripAndCheck(dirty);
    expect(latin1(clean)).not.toContain(PAYLOAD);
    expect(await subtypes(clean)).toEqual(['/Ink']);
  });
  it('drops a Launch link, a javascript: link and a link to another file; keeps a web link but not its /Next script', async () => {
    const dirty = await make((d, page) => {
      annot(d, page, { Subtype: 'Link', A: { S: 'Launch', F: PDFString.of('calc.exe') } });
      annot(d, page, { Subtype: 'Link', A: { S: 'URI', URI: PDFString.of('javascript:alert(1)') } });
      annot(d, page, { Subtype: 'Link', A: { S: 'GoToR', F: PDFString.of('other.pdf'), D: [0, 'Fit'] } });
      annot(d, page, { Subtype: 'Link', A: { S: 'URI', URI: PDFString.of('https://ktu.edu.in/'), Next: js(d) } });
    });
    const clean = await stripAndCheck(dirty);
    expect(await subtypes(clean)).toEqual(['/Link']);
    expect(await links(clean)).toEqual(['https://ktu.edu.in/']);
    expect(latin1(clean)).not.toMatch(/javascript:|calc\.exe|other\.pdf|app\.alert/);
  });
  it('drops a form widget with /AA, a RichMedia annotation and the page /AA; keeps Ink and Highlight', async () => {
    const dirty = await make((d, page) => {
      annot(d, page, { Subtype: 'Widget', FT: 'Tx', AA: { K: js(d) } });
      annot(d, page, { Subtype: 'RichMedia', RichMediaContent: { Assets: { Names: [] } } });
      annot(d, page, { Subtype: 'Highlight', QuadPoints: [10, 60, 60, 60, 10, 10, 60, 10], AA: { E: js(d) }, P: page });
      annot(d, page, { Subtype: 'Ink', InkList: [[10, 10, 20, 20]] });
      (d.context.lookup(page) as PDFDict).set(PDFName.of('AA'), d.context.obj({ O: js(d) }));
    });
    const clean = await stripAndCheck(dirty);
    expect(await subtypes(clean)).toEqual(['/Highlight', '/Ink']);
    expect(latin1(clean)).not.toContain('app.alert');
  });
  it('keeps a link to a page about JavaScript, and a comment that names it', async () => {
    const url = 'https://developer.mozilla.org/en-US/docs/Web/JavaScript';
    const clean = await stripAndCheck(await make((d, page) => {
      annot(d, page, { Subtype: 'Link', A: { S: 'URI', URI: PDFString.of(url) } });
      annot(d, page, { Subtype: 'Highlight', QuadPoints: [10, 60, 60, 60, 10, 10, 60, 10], Contents: PDFString.of('HTML/CSS/JS') });
    }));
    expect(await links(clean)).toEqual([url]);
    expect(await subtypes(clean)).toEqual(['/Link', '/Highlight']);
  });
  it('refuses a form with answers typed in, which the copy would lose; an empty or unticked one is fine', async () => {
    const form = (v: object) => make((d, page) => {
      d.catalog.set(PDFName.of('OpenAction'), js(d));
      annot(d, page, { Subtype: 'Widget', FT: 'Tx', ...v });
    });
    await expect(stripPdf(await form({ V: PDFString.of('ANSWER 42') }))).rejects.toThrow('filled form');
    await expect(stripPdf(await form({ Parent: { V: PDFString.of('ANSWER 42') } }))).rejects.toThrow('filled form');
    await stripAndCheck(await form({ V: PDFString.of('') }));
    await stripAndCheck(await form({ V: PDFName.of('Off') }));
  });
  it('drops an XFA form', async () => {
    await stripAndCheck(await make((d) => d.catalog.set(PDFName.of('AcroForm'), d.context.obj({ Fields: [], XFA: [PDFString.of('template'), PDFString.of('<xdp/>')] }))));
  });
  it('drops a script whose name is written with #xx escapes', async () => {
    const plain = await make((d) => d.catalog.set(PDFName.of('OpenAction'), js(d)));
    const escaped = enc(latin1(plain).replace('/JavaScript', '/J#61vaScript'));
    expect(await findActiveContent(escaped)).toEqual(['JS', 'JavaScript']);
    await stripAndCheck(escaped);
  });
  it('rewrites a file saved with object streams into one without', async () => {
    const dirty = await make((d) => d.catalog.set(PDFName.of('OpenAction'), js(d)), true);
    expect(latin1(dirty)).toContain('/ObjStm');
    const clean = await stripAndCheck(dirty);
    expect(latin1(clean)).not.toContain('/ObjStm');
  });
  it('the same input gives the same bytes, so the same SHA-256', async () => {
    const dirty = await make((d) => { void d.attach(enc(PAYLOAD), 'a.bin'); });
    expect(await sha(await stripPdf(dirty))).toBe(await sha(await stripPdf(dirty)));
  });
});

describe('preparePdf', () => {
  const open = async (b: Uint8Array) => (await pdfjs(b)) as unknown as PdfDocLike & { loadingTask: { destroy(): Promise<void> } };
  const close = (d: { loadingTask: { destroy(): Promise<void> } }) => void d.loadingTask.destroy();

  it('a clean file comes back as the very same bytes', async () => {
    const plain = await make();
    const got = await preparePdf(plain, open, close);
    expect(got.cleaned).toBe(false);
    expect(got.bytes).toBe(plain);
    close(got.doc);
  });
  it('an active file comes back stripped and clean', async () => {
    const dirty = await make((d) => { void d.attach(enc(PAYLOAD), 'a.bin'); });
    const got = await preparePdf(dirty, open, close);
    expect(got.cleaned).toBe(true);
    expect(latin1(got.bytes)).not.toContain(PAYLOAD);
    close(got.doc);
  });
  it('encrypted and active is refused with the usual sentence; encrypted with nothing named goes to pdf.js', async () => {
    const opened: Uint8Array[] = [];
    const fake = async (b: Uint8Array) => { opened.push(b); return {} as PdfDocLike; };
    const dirty = enc('%PDF-1.7\n1 0 obj << /OpenAction << /S /JavaScript /JS (x) >> >> endobj\ntrailer << /Encrypt 5 0 R >>\n%%EOF');
    await expect(preparePdf(dirty, fake, () => {})).rejects.toThrow(PdfRefused);
    await expect(preparePdf(dirty, fake, () => {})).rejects.toThrow(/scripts/);
    expect(opened).toEqual([]);
    // An encrypted object stream cannot be inflated, so the bytes say only "unchecked"; pdf.js decides.
    const sealed = enc('%PDF-1.7\n5 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length 6 >>\nstream\n\x01\x02\x03\x04\x05\x06\nendstream\nendobj\ntrailer << /Encrypt 9 0 R >>\n%%EOF');
    const got = await preparePdf(sealed, fake, () => {});
    expect(got.cleaned).toBe(false);
    expect(got.bytes).toBe(sealed);
    await expect(preparePdf(sealed, async () => ({ getAttachments: async () => ({ 'a.exe': {} }) }), () => {})).rejects.toThrow(/embedded files/);
  });
  it('a file pdf-lib cannot read is refused, not passed', async () => {
    const junk = enc('%PDF-1.7\n1 0 obj << /OpenAction << /S /JavaScript /JS (x) >> >> endobj\n%%EOF');
    await expect(preparePdf(junk, async () => ({}), () => {})).rejects.toThrow(PdfRefused);
  });
  it('a file the byte scan cannot fully read is rewritten, not passed as it came', async () => {
    const broken = await make();
    const withBadStream = enc(latin1(broken).replace('%%EOF', '99 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length 4 >>\nstream\nnope\nendstream\nendobj\n%%EOF'));
    expect(await findActiveContent(withBadStream)).toEqual([UNCHECKED]);
    const got = await preparePdf(withBadStream, open, close);
    expect(got.cleaned).toBe(true);
    expect(await findActiveContent(got.bytes)).toEqual([]);
    close(got.doc);
  });
});

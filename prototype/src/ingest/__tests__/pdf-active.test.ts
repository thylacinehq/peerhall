// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { activeContentMessage, checkPdfBytes, checkPdfDocument, findActiveContent } from '../pdf-active';

const enc = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const cat = (a: Uint8Array[]) => {
  const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of a) { out.set(x, at); at += x.length; }
  return out;
};
async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const buf = await new Response(new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  return new Uint8Array(buf);
}
const pdf = (body: string) => enc(`%PDF-1.7\n${body}\n%%EOF\n`);
const CLEAN = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj';

describe('findActiveContent (file syntax)', () => {
  it('passes a plain PDF', async () => {
    expect(await findActiveContent(pdf(CLEAN))).toEqual([]);
    expect(await checkPdfBytes(pdf(CLEAN))).toBeNull();
  });
  it('flags each of the five keys', async () => {
    expect(await findActiveContent(pdf('1 0 obj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj'))).toEqual(['JS', 'JavaScript']);
    expect(await findActiveContent(pdf('1 0 obj << /A << /S /Launch /F (calc.exe) >> >> endobj'))).toEqual(['Launch']);
    expect(await findActiveContent(pdf('1 0 obj << /Type /EmbeddedFile /Length 0 >> endobj'))).toEqual(['EmbeddedFile']);
    expect(await findActiveContent(pdf('1 0 obj << /Names << /EmbeddedFiles 5 0 R >> >> endobj'))).toEqual(['EmbeddedFile']);
    expect(await findActiveContent(pdf('1 0 obj << /AcroForm << /XFA [ (template) 4 0 R ] >> >> endobj'))).toEqual(['XFA']);
  });
  it('sees through #xx name escapes', async () => {
    expect(await findActiveContent(pdf('1 0 obj << /S /J#61vaScr#69pt /#4AS (x) >> endobj'))).toEqual(['JS', 'JavaScript']);
  });
  it('does not match longer names that only start the same way', async () => {
    expect(await findActiveContent(pdf('1 0 obj << /JSON 1 /Launcher 2 /JavaScripted 3 /XFAx 4 >> endobj'))).toEqual([]);
  });
  it('ignores bytes inside compressed stream bodies (random data must not cause false alarms)', async () => {
    const body = enc('1 0 obj << /Length 40 /Filter /FlateDecode >>\nstream\n/JS /JavaScript /Launch binary\nendstream\nendobj');
    expect(await findActiveContent(cat([enc('%PDF-1.7\n'), body, enc('\n%%EOF')]))).toEqual([]);
  });
  it('finds a dictionary hidden inside a compressed object stream', async () => {
    const inner = await deflate(enc('<< /S /Launch /F (cmd.exe) >> << /S /JavaScript /JS (x) >>'));
    const file = cat([
      enc('%PDF-1.7\n5 0 obj\n<< /Type /ObjStm /N 2 /First 10 /Filter /FlateDecode /Length ' + inner.length + ' >>\nstream\n'),
      inner,
      enc('\nendstream\nendobj\n%%EOF'),
    ]);
    expect(await findActiveContent(file)).toEqual(['JS', 'JavaScript', 'Launch']);
  });
  it('a clean compressed object stream passes', async () => {
    const inner = await deflate(enc('<< /Type /Page /Parent 2 0 R >>'));
    const file = cat([
      enc('%PDF-1.7\n5 0 obj\n<< /Type /ObjStm /N 1 /First 5 /Filter /FlateDecode /Length ' + inner.length + ' >>\nstream\n'),
      inner,
      enc('\nendstream\nendobj\n%%EOF'),
    ]);
    expect(await findActiveContent(file)).toEqual([]);
  });
  it('a decompression bomb in an object stream is not inflated past the cap and does not hang', async () => {
    // Same shape as a real bomb at a scale that stays fast under a parallel run: 4 MB against a 1 MB cap.
    const bomb = await deflate(new Uint8Array(4 * 1024 * 1024).fill(32));
    const file = cat([
      enc('%PDF-1.7\n5 0 obj\n<< /Type /ObjStm /Filter /FlateDecode /Length ' + bomb.length + ' >>\nstream\n'),
      bomb,
      enc('\nendstream\nendobj\n%%EOF'),
    ]);
    expect(await findActiveContent(file, 1024 * 1024)).toEqual([]);
  });
});

describe('checkPdfDocument (what pdf.js parsed)', () => {
  it('passes a document with nothing active', async () => {
    expect(await checkPdfDocument({ getJavaScript: async () => null, getAttachments: async () => null, isPureXfa: false })).toBeNull();
    expect(await checkPdfDocument({})).toBeNull();
  });
  it('flags scripts, attachments and XFA', async () => {
    expect(await checkPdfDocument({ getJavaScript: async () => ['app.alert(1)'] })).toMatch(/scripts/);
    expect(await checkPdfDocument({ getJSActions: async () => ({ Open: ['x'] }) })).toMatch(/scripts/);
    expect(await checkPdfDocument({ getAttachments: async () => ({ 'a.exe': {} }) })).toMatch(/embedded files/);
    expect(await checkPdfDocument({ isPureXfa: true })).toMatch(/XFA/);
  });
  it('an error from pdf.js is not a verdict', async () => {
    expect(await checkPdfDocument({ getJavaScript: async () => { throw new Error('x'); } })).toBeNull();
  });
});

describe('message', () => {
  it('names what was found and what to do', () => {
    expect(activeContentMessage([])).toBeNull();
    expect(activeContentMessage(['JS', 'JavaScript'])).toBe("This PDF contains scripts. For everyone's safety it cannot be added. Print it to a new PDF and add that one.");
    expect(activeContentMessage(['EmbeddedFile', 'Launch'])).toMatch(/embedded files and a program launcher|a program launcher and embedded files/);
  });
});


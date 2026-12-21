/**
 * Reads a file dropped on the add box just far enough to decide where it goes: a PDF's text layer page by page, or
 * "this is a photo". Runs in the browser; nothing is sent and the file is not kept. pdf.js and the text rules load
 * only when a PDF arrives, so Home does not carry them.
 */
import type { AddInput } from '../../ingest/smart-add';

/** The upload's own cap (MAX_BYTES in notes/upload.ts, pinned equal in a test). Not imported: that module is heavy. */
export const MAX_BYTES = 150 * 1024 * 1024;

/** Enough pages to tell a calendar from notes; the upload reads the whole file again if it goes there. */
export const READ_PAGES = 40;

const IMAGE = /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i;
export const isImage = (f: { name: string; type: string }) => f.type.startsWith('image/') || IMAGE.test(f.name);
export const isPdf = (f: { name: string; type: string }) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

export class ReadProblem extends Error {}

export async function readForAdd(file: File): Promise<AddInput> {
  if (isImage(file)) return { kind: 'image', name: file.name };
  if (!isPdf(file)) throw new ReadProblem('This box takes text, a PDF or a photo. For a chat export, use "import a chat export".');
  if (file.size === 0) throw new ReadProblem('That file is empty.');
  if (file.size > MAX_BYTES) throw new ReadProblem(`That file is ${Math.round(file.size / 1048576)} MB. The limit is ${MAX_BYTES / 1048576} MB.`);
  const buf = new Uint8Array(await file.arrayBuffer());
  if (!new TextDecoder('latin1').decode(buf.subarray(0, 1024)).includes('%PDF-')) throw new ReadProblem('That file is not a PDF.');
  const lib = await import('../notes/pdf');
  const { joinItems, judgePages } = await import('../../ingest/pdf-text');
  let doc;
  try {
    doc = await lib.openBytes(buf.slice());
  } catch (err) {
    const name = (err as { name?: string })?.name;
    throw new ReadProblem(name === 'PasswordException' ? 'This PDF is locked with a password.' : 'This PDF is damaged and could not be read.');
  }
  const raw: string[] = [];
  const aspects: number[] = [];
  try {
    for (let p = 1; p <= Math.min(doc.numPages, READ_PAGES); p++) {
      const pg = await doc.getPage(p);
      const vp = pg.getViewport({ scale: 1 });
      aspects.push(vp.height > 0 ? vp.width / vp.height : 0);
      const tc = await pg.getTextContent();
      raw.push(joinItems(tc.items.filter((it) => 'str' in it && 'transform' in it) as Parameters<typeof joinItems>[0]));
      pg.cleanup();
    }
  } finally {
    void doc.loadingTask.destroy();
  }
  const pages = judgePages(raw).map((j, i) => ({
    text: j.state === 'ok' ? j.text : '',
    needsVision: j.state === 'no-text',
    unreadable: j.state === 'unreadable',
    aspect: aspects[i],
  }));
  return { kind: 'pdf', name: file.name, pages };
}

/**
 * A photo as a one-page PDF, so it can go to the notes upload (which takes PDFs). JPG and PNG only: pdf-lib can draw
 * those without a decoder. Nothing reads the photo's content.
 */
export async function photoToPdf(file: File): Promise<File> {
  const jpg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name);
  const png = file.type === 'image/png' || /\.png$/i.test(file.name);
  if (!jpg && !png) throw new ReadProblem('Only JPG and PNG photos can be added as notes for now. Save it as one of those and try again.');
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const img = jpg ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
  const page = pdf.addPage([img.width, img.height]);
  page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
  const out = await pdf.save();
  return new File([out as BlobPart], `${file.name.replace(/\.[^.]+$/, '')}.pdf`, { type: 'application/pdf' });
}

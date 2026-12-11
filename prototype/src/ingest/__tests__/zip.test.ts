import { describe, expect, it } from 'vitest';
import { groupNameFrom, isZip, listZip, pickChatEntry, readChatBytes } from '../zip';
import { parseWhatsApp } from '../whatsapp';
import * as F from './fixtures';

const enc = (s: string) => new TextEncoder().encode(s);

async function deflate(data: Uint8Array) {
  const s = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** Build a zip by hand: local headers + central directory. CRC is left 0; the reader does not check it. */
async function makeZip(files: { name: string; data: Uint8Array; deflated: boolean }[]) {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const body = f.deflated ? await deflate(f.data) : f.data;
    const name = enc(f.name);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, f.deflated ? 8 : 0, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, f.data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    const cd = new Uint8Array(46 + name.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, f.deflated ? 8 : 0, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cd.set(name, 46);
    parts.push(local, body);
    central.push(cd);
    offset += local.length + body.length;
  }
  const cdSize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let p = 0;
  for (const a of all) {
    out.set(a, p);
    p += a.length;
  }
  return out;
}

describe('zip reader', () => {
  it('reads _chat.txt from a deflated zip and lists the other files', async () => {
    const zip = await makeZip([
      { name: 'IMG-0001.jpg', data: enc('not really a jpg'), deflated: false },
      { name: '_chat.txt', data: enc(F.ANDROID_12H), deflated: true },
      { name: 'Series2.pdf', data: enc('%PDF'), deflated: false },
    ]);
    expect(isZip(zip)).toBe(true);
    expect(listZip(zip)).toHaveLength(3);
    const src = await readChatBytes(zip, 'WhatsApp Chat with S5 CSE B.zip');
    expect(src.groupName).toBe('S5 CSE B');
    expect(src.files).toEqual(['IMG-0001.jpg', 'Series2.pdf']);
    expect(parseWhatsApp(src.text).messages).toHaveLength(4);
  });

  it('reads a stored single .txt entry that is not named _chat.txt', async () => {
    const zip = await makeZip([{ name: 'WhatsApp Chat with Lab Group.txt', data: enc(F.IOS), deflated: false }]);
    expect(pickChatEntry(listZip(zip))?.name).toBe('WhatsApp Chat with Lab Group.txt');
    const src = await readChatBytes(zip, 'export.zip');
    expect(src.groupName).toBe('Lab Group');
    expect(parseWhatsApp(src.text).messages).toHaveLength(3);
  });

  it('passes a plain .txt straight through and strips a BOM', async () => {
    const src = await readChatBytes(enc('﻿' + F.ANDROID_24H), 'WhatsApp Chat with ML.txt');
    expect(src.groupName).toBe('ML');
    expect(src.files).toEqual([]);
    expect(parseWhatsApp(src.text).messages).toHaveLength(3);
  });

  it('refuses a zip with no chat text', async () => {
    const zip = await makeZip([{ name: 'a.jpg', data: enc('x'), deflated: false }]);
    await expect(readChatBytes(zip, 'x.zip')).rejects.toThrow(/No chat text/);
  });

  it('guesses group names', () => {
    expect(groupNameFrom('WhatsApp Chat - S5 CSE B.zip')).toBe('S5 CSE B');
    expect(groupNameFrom('notes.txt')).toBeUndefined();
  });
});

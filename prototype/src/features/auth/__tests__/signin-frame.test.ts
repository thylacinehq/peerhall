import { describe, expect, it } from 'vitest';

// The landing page ends in this frame, first.js paints it before the app has loaded, and the app sits in it. If one of
// the three moves, the page visibly jumps between them, so they are one text in three places.
const fsName = 'node:fs';
const read = async (p: string) => ((await import(/* @vite-ignore */ fsName)) as { readFileSync: (u: URL, e: string) => string }).readFileSync(new URL(p, import.meta.url), 'utf8');

describe('the sign-in frame', () => {
  it('is the same on the landing page, in first.js and in the app', async () => {
    const css = await read('../signin.css');
    const frame = /\/\* frame:start \*\/([\s\S]*?)\/\* frame:end \*\//.exec(css)![1].replace(/\r?\n/g, '').trim();
    expect(frame).toMatch(/^html\{--p-u:/);
    expect(await read('../../../../public/first.js')).toContain(frame);
    expect(await read('../../../../public/about/index.html')).toContain(frame);
  });
  it('names no college, university or country', async () => {
    for (const f of ['../Landing.tsx', '../Door.tsx', '../../../../public/first.js']) expect(await read(f)).not.toMatch(/\b(KTU|Kerala|India|Tokyo|semester)\b/i);
  });
  it('says the same first words in all three', async () => {
    const { heading } = await import('../Landing');
    const [title, sub] = heading('choose', '', false);
    for (const f of ['../../../../public/first.js', '../../../../public/about/index.html']) expect(await read(f)).toContain(`<h2>${title}</h2><p>${sub}</p>`);
  });
});

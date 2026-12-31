import { describe, expect, it } from 'vitest';

// Every animation has to say what it does under prefers-reduced-motion: each @keyframes name must appear inside the
// reduced-motion block, or be on the keep-alive list below (real progress and waiting keep moving).
// Vitest blanks CSS imports (even ?raw), so read the file from disk. A variable module name keeps tsc from needing Node typings.
const fsName = 'node:fs';

/** Kept moving on purpose, or only ever used from inside the reduced-motion block. */
const KEEP_ALIVE: Record<string, string> = {
  'cell-wait': 'a waiting cell must still look alive',
  'toast-run': 'the undo bar; .toast-bar is hidden under reduced motion, FileActions keeps its own until Batch 3',
  'fade-in': 'the reduced-motion replacement itself',
  'fade-out': 'the reduced-motion replacement itself',
  pulse: 'the reduced-motion spinner',
};

async function css(file = '../styles/index.css') {
  const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (u: URL, e: string) => string };
  return fs.readFileSync(new URL(file, import.meta.url), 'utf8');
}

/** Screen stylesheets loaded with their own chunk. Each carries its own one reduced-motion block. */
const CHUNK_CSS = ['../features/home/home.css', '../features/messages/people.css', '../features/me/me.css', '../features/auth/signin.css'];
/** Nothing in these moves, so they need no reduced-motion block. */
const STILL_CSS = ['../features/classroom/class.css', '../ui/frame.css', '../features/search/search.css', '../features/questions/questions.css', '../features/notes/notes.css', '../features/legal/legal.css'];

/** The body of the one @media (prefers-reduced-motion: reduce) block, braces balanced. */
function reducedBlocks(text: string): string[] {
  const out: string[] = [];
  const re = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    let depth = 1;
    let i = m.index + m[0].length;
    for (; i < text.length && depth > 0; i++) depth += text[i] === '{' ? 1 : text[i] === '}' ? -1 : 0;
    out.push(text.slice(m.index + m[0].length, i - 1));
  }
  return out;
}

describe('reduced motion', () => {
  it('has exactly one reduced-motion block', async () => {
    expect(reducedBlocks(await css())).toHaveLength(1);
  });

  it.each([['../styles/index.css'], ...CHUNK_CSS.map((f) => [f])])('covers every keyframe in %s: each is in the block (by its class) or on the keep-alive list', async (file) => {
    const text = await css(file);
    const block = reducedBlocks(text)[0];
    const names = [...text.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(file.endsWith('index.css') ? 5 : 0);
    const missing = names.filter((name) => {
      if (KEEP_ALIVE[name]) return false;
      // The classes that run this keyframe.
      const users = [...text.matchAll(new RegExp(`([.\\w-][^{}]*)\\{[^{}]*animation(?:-name)?:\\s*${name}\\b`, 'g'))]
        .flatMap((m) => m[1].split(',').map((s) => s.trim()))
        .map((sel) => /\.([\w-]+)/.exec(sel)?.[1])
        .filter((c): c is string => !!c);
      return users.length === 0 || users.some((c) => !new RegExp(`\\.${c}\\b`).test(block));
    });
    expect(missing).toEqual([]);
  });

  it.each(CHUNK_CSS.map((f) => [f]))('%s has exactly one reduced-motion block', async (file) => {
    expect(reducedBlocks(await css(file))).toHaveLength(1);
  });

  it.each(STILL_CSS.map((f) => [f]))('%s has no motion', async (file) => {
    expect(await css(file)).not.toMatch(/animation|transition|@keyframes/);
  });

  it('every stylesheet under src is checked here', async () => {
    const fs = (await import(/* @vite-ignore */ fsName)) as { readdirSync: (p: URL, o: { recursive: true }) => string[] };
    const all = fs.readdirSync(new URL('../', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.css')).map((f) => `../${f.replace(/\\/g, '/')}`);
    expect(all.sort()).toEqual(['../styles/index.css', ...CHUNK_CSS, ...STILL_CSS].sort());
  });

  it('turns press scale off', async () => {
    const block = reducedBlocks(await css())[0];
    expect(block).toMatch(/scale:\s*none/);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import classSide from '../../features/classroom/ClassSide.tsx?raw';

// Vitest gives a stylesheet imported with ?raw as an empty string, so it is read from disk. A variable module name keeps
// tsc from needing Node's types.
const fsName = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (u: URL, e: string) => string };
const frame = readFileSync(new URL('../frame.css', import.meta.url), 'utf8');

async function load(real: boolean) {
  vi.resetModules();
  vi.doMock('../../data/mode', () => ({ REAL: real }));
  return import('../ModuleTicks');
}

afterEach(() => {
  vi.doUnmock('../../data/mode');
});

describe('module ticks (issues #8, #9)', () => {
  it('a tick never shrinks, so every row draws it the same size beside a long name', async () => {
    const { Tick } = await load(false);
    for (const size of ['sm', 'md'] as const) {
      const html = renderToStaticMarkup(<Tick state="untouched" size={size} />);
      expect(html).toMatch(/class="[^"]*\bshrink-0\b/);
    }
  });

  it('the sidebar practice tick shows in the demo', async () => {
    const { PracticeTick } = await load(false);
    expect(renderToStaticMarkup(<PracticeTick state="solid" size="sm" />)).toContain('<span');
  });

  it('signed in there is no Practice yet, so the sidebar practice tick is not drawn', async () => {
    const { PracticeTick } = await load(true);
    expect(renderToStaticMarkup(<PracticeTick state="solid" size="sm" />)).toBe('');
  });

  it('the class sidebar draws module squares in the demo only, in a frame that never shrinks', () => {
    expect(classSide).toMatch(/\{REAL \? [\s\S]*?<ModuleSquares /);
    expect(classSide.match(/<ModuleSquares /g)).toHaveLength(1);
    expect(frame).toMatch(/\.home-side \{[^}]*flex-shrink: 0/);
  });
});

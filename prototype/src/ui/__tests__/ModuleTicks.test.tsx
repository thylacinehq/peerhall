import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import shellSrc from '../../shell/Shell.tsx?raw';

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

  it('the class sidebar draws its module tick through PracticeTick, and has a width floor', () => {
    const src = shellSrc;
    const sidebar = src.slice(src.indexOf('function Sidebar()'), src.indexOf('function HomeSidebar()'));
    expect(sidebar).toContain('<PracticeTick ');
    expect(sidebar).not.toMatch(/<Tick /);
    // A fixed width that never shrinks is the floor.
    expect(sidebar).toContain('w-[272px] shrink-0');
  });
});

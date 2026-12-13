import { describe, expect, it } from 'vitest';

// A bare `hover:` sticks on touch screens (a tapped chip stays "hovered"). New code writes `hoverable:`, which only
// applies under (hover: hover) and (pointer: fine). tailwind.config.js also sets hoverOnlyWhenSupported as a net.
const fsName = 'node:fs';
const pathName = 'node:path';

describe('hover only on a fine pointer', () => {
  it('no source file uses a bare hover: variant', async () => {
    const fs = (await import(/* @vite-ignore */ fsName)) as {
      readdirSync: (p: string, o: { recursive: true }) => string[];
      readFileSync: (p: string, e: string) => string;
    };
    const path = (await import(/* @vite-ignore */ pathName)) as { join: (...p: string[]) => string };
    const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
    const files = fs.readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f) && !/__tests__/.test(f));
    const bad: string[] = [];
    for (const f of files) {
      const text = fs.readFileSync(path.join(root, f), 'utf8');
      text.split('\n').forEach((line, i) => {
        if (/(?<![\w:-])hover:[\w[!-]/.test(line)) bad.push(`${f}:${i + 1}`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('tailwind keeps the hoverable variant and the hover guard', async () => {
    const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (u: URL, e: string) => string };
    const cfg = fs.readFileSync(new URL('../../tailwind.config.js', import.meta.url), 'utf8');
    expect(cfg).toContain("addVariant('hoverable', '@media (hover: hover) and (pointer: fine) { &:hover }')");
    expect(cfg).toContain('hoverOnlyWhenSupported: true');
  });
});

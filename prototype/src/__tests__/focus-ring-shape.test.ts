import { describe, expect, it } from 'vitest';

// A focus rule that sets border-radius reshapes the focused element itself: round pills and chips turned into
// rectangles when clicked (founder report, 2026-12-14). Outlines already follow each element's corners.
// Vitest blanks CSS imports (even ?raw), so read the file from disk. A variable module name keeps tsc from needing Node typings.
const fsName = 'node:fs';

describe('focus ring keeps the element shape', () => {
  it('no :focus or :focus-visible rule sets border-radius', async () => {
    const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (u: URL, e: string) => string };
    const css = fs.readFileSync(new URL('../styles/index.css', import.meta.url), 'utf8');
    const rules = [...css.matchAll(/([^{}]*:focus(?:-visible)?[^{}]*)\{([^}]*)\}/g)];
    expect(rules.length).toBeGreaterThan(0);
    const bad = rules.filter(([, , body]) => /border-radius/.test(body)).map(([, sel]) => sel.trim());
    expect(bad).toEqual([]);
  });
});

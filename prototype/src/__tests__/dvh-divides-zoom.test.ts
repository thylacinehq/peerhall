import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Big screens set `zoom` on <html> (styles/index.css), and zoom multiplies dvh/vh too, so a raw
// `min-h-dvh` makes a 4K page twice the screen height. Every viewport height must divide by --zoom.
const files = (d: string): string[] =>
  readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? files(join(d, n)) : n.endsWith('.tsx') ? [join(d, n)] : []));

describe('viewport heights account for big-screen zoom', () => {
  it('no raw dvh/vh/screen heights in components', () => {
    const bad: string[] = [];
    for (const f of files(join(__dirname, '..'))) {
      const s = readFileSync(f, 'utf8');
      for (const m of s.matchAll(/\b(?:min-h|max-h|h)-(?:dvh|svh|lvh|screen)\b|\d+(?:dvh|vh|svh|lvh)(?![^\]]*var\(--zoom\))/g)) bad.push(`${f}: ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });
});

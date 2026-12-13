import { describe, expect, it } from 'vitest';

// Big screens set `zoom` on <html> (styles/index.css), and zoom multiplies dvh/vh too, so a raw
// `min-h-dvh` makes a 4K page twice the screen height. Every viewport height must divide by --zoom.
// Sources come in through Vite's glob (typed by vite/client) so the test needs no Node typings.
const sources = import.meta.glob<string>('../**/*.tsx', { query: '?raw', import: 'default', eager: true });

describe('viewport heights account for big-screen zoom', () => {
  it('no raw dvh/vh/screen heights in components', () => {
    const bad: string[] = [];
    const entries = Object.entries(sources);
    expect(entries.length).toBeGreaterThan(20); // the glob found the components
    for (const [f, s] of entries) {
      for (const m of s.matchAll(/\b(?:min-h|max-h|h)-(?:dvh|svh|lvh|screen)\b|\d+(?:dvh|vh|svh|lvh)(?![^\]]*var\(--zoom\))/g)) bad.push(`${f}: ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });
});

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HeroDemo } from '../HeroDemo';
import { RUNGS, SCENES } from '../demoTimeline';

// Real, signed-out visitors from any university see the landing hero. It must not name one university, an exam
// series or a fixed date, and it must say it is a sample (honesty pass, 2026-12-17).
const everyWord = [...RUNGS.map((r) => r.label), ...SCENES.flatMap((s) => [s.query, ...s.results.flatMap((r) => [r.title, r.path, r.source, r.chip ?? ''])])].join(' \n ');

const MONTHS = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\b/;
const WEEKDAYS = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\b/;

describe('the landing hero demo', () => {
  it('names no university, exam series or fixed date', () => {
    expect(everyWord).not.toMatch(/KTU/i);
    expect(everyWord).not.toMatch(/Series/i);
    expect(everyWord).not.toMatch(MONTHS);
    expect(everyWord).not.toMatch(WEEKDAYS);
    expect(everyWord).not.toMatch(/\b(19|20)\d\d\b/);
  });

  it('renders with a visible Sample label and no KTU', () => {
    const html = renderToStaticMarkup(<HeroDemo />);
    expect(html).toContain('data-testid="hero-demo-sample"');
    expect(html).toMatch(/>\s*Sample\s*</);
    expect(html).not.toMatch(/KTU/i);
    // The screen-reader line says it is a sample too.
    expect(html).toMatch(/A sample search, not real results/);
  });

  it('the landing page itself hard-codes no university', async () => {
    // node:fs through a variable, as in grievance.test.ts: the app's tsconfig has no Node types.
    const fsName = 'node:fs';
    const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (u: URL, e: string) => string };
    const src = fs.readFileSync(new URL('../Landing.tsx', import.meta.url), 'utf8');
    expect(src).not.toMatch(/KTU|Kalam|Kerala/i);
  });
});

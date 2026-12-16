import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Features with no data source in a real class stay out of it (audit #37, #42). These read the source because the
 * route table and the adapter are the two places a stray link could reach the feature; rendering the whole app
 * here would load every lazy screen.
 */
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf-8');

describe('hidden in a real class', () => {
  it('the practice route exists only in the demo', () => {
    const app = src('../App.tsx');
    const line = app.split('\n').find((l) => l.includes('path="/practice/:nodeId"'));
    expect(line).toBeDefined();
    expect(line).toMatch(/\{!REAL && <Route path="\/practice\/:nodeId"/);
  });

  it('there is no /k route for kept answers to land on', () => {
    expect(src('../App.tsx')).not.toMatch(/path="\/k\//);
  });
});

import { describe, expect, it } from 'vitest';
import css from '../styles/index.css?raw';

// A focus rule that sets border-radius reshapes the focused element itself: round pills and chips turned into
// rectangles when clicked (founder report, 2026-12-14). Outlines already follow each element's corners.
describe('focus ring keeps the element shape', () => {
  it('no :focus or :focus-visible rule sets border-radius', () => {
    const rules = [...css.matchAll(/([^{}]*:focus(?:-visible)?[^{}]*)\{([^}]*)\}/g)];
    expect(rules.length).toBeGreaterThan(0);
    const bad = rules.filter(([, , body]) => /border-radius/.test(body)).map(([, sel]) => sel.trim());
    expect(bad).toEqual([]);
  });
});

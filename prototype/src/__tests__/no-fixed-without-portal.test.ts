import { describe, expect, it } from 'vitest';

// A `position: fixed` overlay inside a transformed ancestor (an animated card, say) is positioned against that
// ancestor, not the viewport: the dialog runs off a small laptop screen and the dimming covers only the card.
// So any file that renders a full-screen `fixed inset-0` overlay must also use createPortal, to body.
//
// ALLOWLIST: files that may render `fixed inset-0` without a portal. Each needs a reason. Add one only when
// the element is provably a direct child of a route root that has no transform/filter/perspective ancestor.
const ALLOWLIST: Record<string, string> = {
  // '/src/features/example/Foo.tsx': 'rendered at the router root, no transformed ancestor',
};

const files = import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('fixed overlays', () => {
  it('scans the source tree', () => {
    expect(Object.keys(files).length).toBeGreaterThan(10);
  });
  it('every fixed inset-0 overlay is portalled to body', () => {
    const bad: string[] = [];
    for (const [path, text] of Object.entries(files)) {
      const rel = path.replace('..', '/src');
      if (rel.includes('/__tests__/')) continue;
      if (!/\bfixed\b[^"'`]*\binset-0\b|\binset-0\b[^"'`]*\bfixed\b/.test(text)) continue;
      if (/createPortal\s*\(/.test(text) || rel in ALLOWLIST) continue;
      bad.push(rel);
    }
    expect(bad, 'render these overlays with createPortal(..., document.body) or allowlist them with a reason').toEqual([]);
  });
});

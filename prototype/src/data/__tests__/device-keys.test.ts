import { describe, expect, it } from 'vitest';
import { DEVICE_KEYS, NOT_KEYS, entryFor } from '../device-keys';

const files = import.meta.glob<string>(['../../**/*.{ts,tsx}', '!../../**/__tests__/**', '!../../**/*.test.{ts,tsx}', '!../../test-setup/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Every quoted string in src that starts like one of our keys. */
function keyStrings(): Map<string, string> {
  const found = new Map<string, string>();
  for (const [file, text] of Object.entries(files)) {
    for (const m of text.matchAll(/['"`]((?:peerhall|ph)[-.][\w.:-]*)/g)) found.set(m[1], file);
  }
  return found;
}

describe('device key registry', () => {
  it('names every peerhall key string in src (add new keys to data/device-keys.ts)', () => {
    const found = keyStrings();
    // The scan must really see the screens, or this test passes on nothing.
    expect(found.get('peerhall-notes-seen')).toMatch(/NotesPage\.tsx$/);
    const missing: string[] = [];
    for (const [k, file] of found) {
      // A bare `peerhall-` is a comment about the prefix, not a key.
      if (k === 'peerhall-' || k === 'peerhall.' || NOT_KEYS.includes(k)) continue;
      if (!entryFor(k) && !DEVICE_KEYS.some((e) => e.prefix && e.key.startsWith(k))) missing.push(`${k} (${file})`);
    }
    expect(missing).toEqual([]);
  });
  it('lists each key once', () => {
    const keys = DEVICE_KEYS.map((e) => `${e.store}:${e.key}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('keeps only device-wide settings on the allow-list', () => {
    expect(DEVICE_KEYS.filter((e) => e.scope === 'device').map((e) => e.key).sort()).toEqual(
      ['peerhall-age-refusals', 'peerhall-demo-classes', 'peerhall-demo-staff', 'peerhall-errors', 'peerhall-invite-code', 'peerhall-whatsnew-seen', 'peerhall.explain.v1', 'peerhall.reader.v1'].sort(),
    );
  });
});

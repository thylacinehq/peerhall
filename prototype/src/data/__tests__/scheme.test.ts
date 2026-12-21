import { describe, expect, it } from 'vitest';
import { isOtherScheme, otherSchemesLabel, schemeChoices, schemeFromLabel, schemeLabel, splitByScheme } from '../scheme';
import { uploaderTags } from '../../features/notes/tag-sync';
import type { FileTags } from '../tags';

describe('scheme names come from the syllabus data (#12)', () => {
  it("a curriculum's version label, with a trailing 'scheme' dropped", () => {
    expect(schemeFromLabel('2024 scheme')).toBe('2024');
    expect(schemeFromLabel('  R21  ')).toBe('R21');
    expect(schemeFromLabel('Revised Scheme')).toBe('Revised');
    expect(schemeFromLabel('')).toBeUndefined();
    expect(schemeFromLabel(null)).toBeUndefined();
    expect(schemeFromLabel('x'.repeat(60))).toHaveLength(40);
  });
  it('the uploader picks from the own scheme first, then others the data names, then the current value', () => {
    expect(schemeChoices('R24', ['R24', 'R19'], 'Old')).toEqual(['R24', 'R19', 'Old']);
    expect(schemeChoices(undefined, [], null)).toEqual([]);
  });
});

describe('default filter: own scheme, unknown kept', () => {
  const files = [
    { id: 'a', scheme: 'R24' },
    { id: 'b', scheme: 'R19' },
    { id: 'c' },
    { id: 'd', scheme: 'R19' },
  ];
  it('hides files of another scheme and keeps files with no scheme', () => {
    const s = splitByScheme(files, (f) => f.scheme, 'R24');
    expect(s.mine.map((f) => f.id)).toEqual(['a', 'c']);
    expect(s.other.map((f) => f.id)).toEqual(['b', 'd']);
    expect(s.schemes).toEqual(['R19']);
  });
  it('holds nothing back when the class has no scheme', () => {
    expect(splitByScheme(files, (f) => f.scheme, undefined).other).toEqual([]);
    expect(isOtherScheme({ scheme: 'R19' }, undefined)).toBe(false);
    expect(isOtherScheme({}, 'R24')).toBe(false);
    expect(isOtherScheme({ scheme: 'R19' }, 'R24')).toBe(true);
  });
  it('one quiet row names the other scheme, or says "other schemes" for several', () => {
    expect(otherSchemesLabel(2, ['R19'])).toBe('2 files from the R19 scheme');
    expect(otherSchemesLabel(1, ['R19'])).toBe('1 file from the R19 scheme');
    expect(otherSchemesLabel(3, ['R19', 'R15'])).toBe('3 files from other schemes');
    expect(schemeLabel('R19')).toBe('R19 scheme');
  });
});

describe("the uploader's word on the scheme", () => {
  const base: FileTags = {
    form: { value: null, confidence: 0, ask: true, by: 'rule' },
    role: { value: null, confidence: 0, ask: true, by: 'rule' },
    language: { value: null, confidence: 0, ask: true, by: 'rule' },
    scheme: { value: 'R24', confidence: 0.95, ask: false, by: 'rule' },
    modules: [],
    legibility: 1,
  };
  it('the placement guess stays on the device; an override is sent to the class', () => {
    expect(uploaderTags(base)).toEqual({});
    expect(uploaderTags({ ...base, scheme: { value: 'R19', confidence: 1, ask: false, by: 'uploader' } })).toEqual({ scheme: 'R19' });
  });
});

// Seed and demo data may name the demo's schemes; the code that decides or shows a file's scheme may not.
const LOGIC = import.meta.glob<string>(
  ['../scheme.ts', '../tags.ts', '../shelf.ts', '../api/supabase.ts', '../api/types.ts', '../api/syllabus.ts', '../../ingest/classify.ts', '../../features/notes/{TagChips,NotesPage,OtherTerms,upload}.{ts,tsx}', '../../features/search/{scheme-filter,SearchPage}.tsx'],
  { query: '?raw', import: 'default', eager: true },
);

describe('no scheme year is written into the logic', () => {
  it('reads every file it means to', () => expect(Object.keys(LOGIC)).toHaveLength(13));
  it.each(Object.entries(LOGIC))('%s', (_, src) => {
    expect(src).not.toMatch(/\b(2019|2024)\b/);
  });
});

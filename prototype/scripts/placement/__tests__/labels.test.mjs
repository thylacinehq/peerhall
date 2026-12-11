import { describe, it, expect } from 'vitest';
import { parseLabels, splitCsvLine, normalizeModule, labelsForFile } from '../labels.mjs';
import { parseSeed } from '../syllabus.mjs';
import { parseChoice, buildRequest, customId, estimateCost } from '../llm.mjs';
import { dropWords } from '../text.mjs';

describe('labels csv', () => {
  it('handles quoted topics with commas, header, comments, CRLF and BOM', () => {
    const text = '﻿file,page_from,page_to,module,topic\r\n# comment\r\nA.pdf,1,3,M3,"P, NP and NP-complete"\r\n\r\nA.pdf,4,,m4,Kruskal\r\n';
    const rows = parseLabels(text);
    expect(rows).toEqual([
      { file: 'A.pdf', from: 1, to: 3, module: 'M3', topic: 'P, NP and NP-complete', subject: null },
      { file: 'A.pdf', from: 4, to: 4, module: 'M4', topic: 'Kruskal', subject: null },
    ]);
  });
  it('reads the optional subject column and allows an empty topic', () => {
    expect(parseLabels('A.pdf,1,2,M1,,daa')[0]).toMatchObject({ topic: '', subject: 'daa' });
  });
  it('reports every bad line with its number', () => {
    expect(() => parseLabels('A.pdf,1,2,M9,x\nA.pdf,5,2,M1,x')).toThrow(/line 1[\s\S]*line 2/);
  });
  it('rejects a page labelled twice', () => {
    expect(() => parseLabels('A.pdf,1,5,M1,x\nA.pdf,5,6,M1,y')).toThrow(/labelled twice/);
  });
  it('normalises module spellings', () => {
    expect(['M2', 'm2', '2', 'daa-m2', 'none', 'M5'].map(normalizeModule)).toEqual(['M2', 'M2', 'M2', 'M2', 'none', null]);
  });
  it('expands ranges to pages', () => {
    const m = labelsForFile(parseLabels('A.pdf,2,4,M1,x\nB.pdf,1,1,M2,y'), 'A.pdf');
    expect([...m.keys()]).toEqual([2, 3, 4]);
  });
  it('splits quoted fields', () => expect(splitCsvLine('a,"b,c",d')).toEqual(['a', 'b,c', 'd']));
});

describe('syllabus parser', () => {
  it('reads subjects, modules and topics incl. double-quoted names', () => {
    const src = `{ id: 'x', kind: 'subject', name: 'Xs', code: 'X', parentId: 's5' },\n{ id: 'x-m1', kind: 'module', name: 'One', code: 'M1', parentId: 'x' },\nconst TOPICS = {\n 'x-m1': ['A', "B's"],\n};\nexport const nodes`;
    const s = parseSeed(src);
    expect(s.x.modules[0]).toMatchObject({ id: 'x-m1', code: 'M1', topics: ['A', "B's"] });
  });
});

describe('llm request building', () => {
  const ctx = { fileId: 'my file.pdf', subjectName: 'Subj', cands: [{ topic: 'T1', module: 'M1', moduleName: 'Mod' }, { topic: 'T2', module: 'M2', moduleName: 'Mod2' }] };
  const job = { page: 3, window: [null, 'page text', 'next'], candidates: [1, 0] };
  it('uses a legal custom_id', () => expect(customId('my file.pdf', 3)).toMatch(/^[a-zA-Z0-9_-]{1,64}$/));
  it('builds a haiku 5.5 request with a closed enum and no sampling params', () => {
    const r = buildRequest(job, ctx);
    expect(r.params.model).toBe('claude-haiku-5-5');
    expect(r.params.output_config.format.schema.properties.choice.enum).toEqual(['c1', 'c2', 'none']);
    expect(r.params).not.toHaveProperty('temperature');
    expect(r.params.messages[0].content).toContain('c1. T2');
  });
  it('maps a reply back to the candidate index, and rejects junk', () => {
    expect(parseChoice(job, '{"choice":"c1"}')).toBe(1);
    expect(parseChoice(job, '{"choice":"c2"}')).toBe(0);
    expect(parseChoice(job, '{"choice":"none"}')).toBe(-1);
    expect(parseChoice(job, '{"choice":"c9"}')).toBeUndefined();
    expect(parseChoice(job, 'not json')).toBeUndefined();
  });
  it('estimates a positive cost proportional to requests', () => {
    const one = estimateCost([buildRequest(job, ctx)]);
    const two = estimateCost([buildRequest(job, ctx), buildRequest(job, ctx)]);
    expect(two.usd).toBeCloseTo(one.usd * 2, 10);
    expect(one.usd).toBeGreaterThan(0);
  });
});

describe('eval helpers', () => {
  it('dropWords is deterministic and drops roughly the asked share', () => {
    const t = Array.from({ length: 400 }, (_, i) => `w${i}`).join(' ');
    expect(dropWords(t, 0.4, 'f')).toBe(dropWords(t, 0.4, 'f'));
    const kept = dropWords(t, 0.4, 'f').split(' ').length;
    expect(kept).toBeGreaterThan(200);
    expect(kept).toBeLessThan(280);
  });
});

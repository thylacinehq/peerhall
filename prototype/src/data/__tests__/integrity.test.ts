import { describe, expect, it } from 'vitest';
import pageText from '../page-text.json';
import { nodes } from '../seed';
import { files, pageTags } from '../seed-notes';
import { pastQuestions } from '../seed-pyq';

const nodeIds = new Set(nodes.map((n) => n.id));
const fileById = new Map(files.map((f) => [f.id, f]));
const PAGES = (pageText as { pages: Record<string, string[]> }).pages;

describe('seed integrity', () => {
  it('every pageTags nodeId exists in nodes', () => {
    for (const [fileId, tags] of Object.entries(pageTags)) {
      for (const t of tags) expect(nodeIds.has(t.nodeId), `${fileId} -> ${t.nodeId}`).toBe(true);
    }
  });

  it('every pageTags file exists and its ranges sit within its page count', () => {
    for (const [fileId, tags] of Object.entries(pageTags)) {
      const f = fileById.get(fileId);
      expect(f, fileId).toBeDefined();
      for (const t of tags) {
        expect(t.from, fileId).toBeGreaterThanOrEqual(1);
        expect(t.to, fileId).toBeGreaterThanOrEqual(t.from);
        if (f?.pages) expect(t.to, fileId).toBeLessThanOrEqual(f.pages);
      }
    }
  });

  it('every pastQuestion topic exists in its module topics', () => {
    for (const p of pastQuestions) {
      const mod = nodes.find((n) => n.id === p.nodeId);
      expect(mod, `${p.id} node ${p.nodeId}`).toBeDefined();
      expect(mod!.topics ?? [], `${p.id} "${p.topic}" in ${p.nodeId}`).toContain(p.topic);
    }
  });

  it('every pastQuestion paperId and page points to an existing file, within its page count', () => {
    let linked = 0;
    for (const p of pastQuestions) {
      if (p.paperId === undefined) {
        expect(p.page, p.id).toBeUndefined();
        continue;
      }
      linked++;
      const f = fileById.get(p.paperId);
      expect(f, `${p.id} -> ${p.paperId}`).toBeDefined();
      expect(p.page, p.id).toBeGreaterThanOrEqual(1);
      if (f?.pages) expect(p.page!, p.id).toBeLessThanOrEqual(f.pages);
    }
    expect(linked).toBeGreaterThan(0);
  });

  it('page-text.json has exactly `pages` entries for every file', () => {
    for (const f of files) {
      expect(f.pages, `${f.id} has a page count`).toBeGreaterThan(0);
      expect(PAGES[f.id], `${f.id} has page text`).toBeDefined();
      expect(PAGES[f.id], f.id).toHaveLength(f.pages!);
    }
  });

  it('page-text.json has no entries for unknown files', () => {
    for (const id of Object.keys(PAGES)) expect(fileById.has(id), id).toBe(true);
  });
});

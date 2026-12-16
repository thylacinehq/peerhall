import { describe, expect, it } from 'vitest';
import { circleOf, docs, refreshShared, search, syncLocalFile } from '../search';
import { knowledge, nodes } from '../seed';
import { HOME_COLLEGE } from '../seed-notes';
import type { KnowledgeEntry } from '../types';
import type { LocalFile } from '../local-db';

describe("search circle comes from the row's class, not a cohort name", () => {
  const row = (classId: string | undefined, institutionId = HOME_COLLEGE, scope = 'private') => ({ institutionId, scope, ...(classId !== undefined ? { classId } : {}) });
  it('a row from the student own class is class; another class in the college is college', () => {
    expect(circleOf(row('class-1'), 'anyone', 'class-1')).toBe('class');
    expect(circleOf(row('class-2'), 'anyone', 'class-1')).toBe('college');
    // No class known yet: never claims "your class".
    expect(circleOf(row('class-1'), 'anyone', '')).toBe('college');
  });
  it('another college only when shared that wide', () => {
    expect(circleOf(row('class-9', 'far', 'global'), 'anyone', 'class-1')).toBe('ktu');
    expect(circleOf(row('class-9', 'far', 'college'), 'anyone', 'class-1')).toBeNull();
  });
  it('the demo still uses its seed class', () => {
    expect(circleOf(row(undefined), 'u-meera')).toBe('class');
  });
});

describe('the shared index follows the lists it came from', () => {
  it('a kept answer read after load is found without a reload, and leaves when it goes', () => {
    expect(refreshShared()).toBe(false);
    expect(search('quokkafication', 'ktu').groups).toHaveLength(0);
    const k: KnowledgeEntry = {
      id: 'k-late', title: 'Quokkafication explained', body: 'quokkafication of the routing table', nodeId: nodes.find((n) => n.kind === 'module')!.id,
      institutionId: HOME_COLLEGE, authorId: 'u-meera', citations: [], scope: 'college', at: '2026-12-16T00:00:00Z', usedBy: 0, licence: 'CC BY 4.0',
    };
    knowledge.push(k);
    try {
      expect(search('quokkafication', 'ktu').groups.length).toBeGreaterThan(0);
      expect(docs.some((d) => d.ref === 'k-late')).toBe(true);
    } finally {
      knowledge.splice(knowledge.indexOf(k), 1);
    }
    expect(search('quokkafication', 'ktu').groups).toHaveLength(0);
  });
});

describe("the student's own uploads teach the vocabulary", () => {
  it('a run-together query splits on words only the student upload uses', () => {
    const subjectId = nodes.find((n) => n.kind === 'subject')!.id;
    const page = { page: 1, text: 'wombat burrow notes', topic: 'Wombat burrow', module: null, confidence: 'high', checked: false, reason: '' };
    const f = { id: 'up-vocab', name: 'Wombat burrow.pdf', subjectId, size: 1, addedAt: '2026-12-16', ccBy: false, timings: { text: 0, place: 0, total: 0 }, pages: [page] } as unknown as LocalFile;
    expect(search('wombatburrow', 'class').groups).toHaveLength(0);
    syncLocalFile(f);
    expect(search('wombatburrow', 'class').groups.length).toBeGreaterThan(0);
  });
});

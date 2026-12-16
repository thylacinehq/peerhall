import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { settled, type ElectiveGroup, type Syllabus } from '../../../data/api/types';

let syl: Syllabus = { nodes: [], subjectIds: [], examPortion: [] };
vi.mock('../../../data/api', () => ({ api: { backend: 'demo', subscribe: () => () => undefined, syllabus: () => settled(syl) } }));
vi.mock('../../../data/real-boot', () => ({ refreshRealSyllabus: async () => undefined }));
const { ElectiveRow } = await import('../ElectivePicks');

const basket = (id: string, name: string, chosen: string[] = []): ElectiveGroup => ({
  id, name, pick: 1, chosen, options: [{ id: `${id}-a`, code: 'A', name: 'Option A' }, { id: `${id}-b`, code: 'B', name: 'Option B' }],
});
const html = (electives?: ElectiveGroup[]) => {
  syl = { nodes: [], subjectIds: [], examPortion: [], ...(electives ? { electives } : {}) };
  return renderToStaticMarkup(<ElectiveRow />);
};

describe('ElectiveRow', () => {
  it("one open basket: one row named as the scheme names it, closed until tapped", () => {
    const out = html([basket('g3', 'PE-3')]);
    expect(out).toContain('PE-3 (pick yours)');
    expect(out).toContain('aria-expanded="false"');
    expect(out).not.toContain('Option A');
  });
  it('several open baskets: still one row', () => {
    const out = html([basket('g3', 'PE-3'), basket('g4', 'OE-1')]);
    expect(out.match(/pick yours/g)).toHaveLength(1);
    expect(out).toContain('Elective (pick yours)');
  });
  it('nothing once every basket has a pick, or where there is none (the demo)', () => {
    expect(html([basket('g3', 'PE-3', ['g3-a'])])).toBe('');
    expect(html()).toBe('');
  });
});

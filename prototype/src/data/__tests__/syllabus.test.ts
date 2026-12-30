import { describe, expect, it } from 'vitest';
import { nodes, otherCourses } from '../seed';

// Facts from the KTU 2024 S5 CSE scheme (college-hosted copies, 2026-12-10). The demo had these
// wrong before 0.7.0; pinning them keeps an edit from bringing the old tree back.
// The tree also names a few earlier-stage subjects for older notes; they carry no modules, so S5 is checked alone.
const s5 = nodes.filter((n) => n.kind === 'subject' && n.parentId === 's5');
const subj = (id: string) => nodes.find((n) => n.id === id && n.kind === 'subject');
const topicsOf = (id: string) => nodes.find((n) => n.id === id)?.topics ?? [];

describe('S5 CSE syllabus', () => {
  it('maps every subject to its KTU course code', () => {
    expect(
      Object.fromEntries(s5.map((n) => [n.id, n.course?.code])),
    ).toEqual({ daa: 'PCCST502', cn: 'PCCST501', ml: 'PCCST503', ai: 'PECST522', mc: 'PBCST504' });
  });

  it('treats AI as the PE-2 elective, and only AI', () => {
    expect(subj('ai')?.course?.elective).toBe('PE-2');
    expect(nodes.filter((n) => n.course?.elective).map((n) => n.id)).toEqual(['ai']);
  });

  it('gives every subject four modules, each with topics', () => {
    for (const s of s5) {
      const mods = nodes.filter((n) => n.parentId === s.id);
      expect(mods.map((m) => m.code), s.id).toEqual(['M1', 'M2', 'M3', 'M4']);
      for (const m of mods) expect(m.topics?.length, m.id).toBeGreaterThan(0);
    }
  });

  it('has AVL trees in DAA M1 and no red-black trees', () => {
    expect(topicsOf('daa-m1')).toContain('AVL trees');
    expect(nodes.flatMap((n) => n.topics ?? []).some((t) => /red-black/i.test(t))).toBe(false);
  });

  it('puts branch and bound, TSP and bin packing in DAA M4', () => {
    expect(topicsOf('daa-m4')).toEqual(expect.arrayContaining(['Branch and bound', 'Travelling salesman', 'Bin packing']));
  });

  it('lists the two labs and the Constitution MOOC beside the subjects', () => {
    expect(otherCourses.map((c) => c.name)).toEqual(['Networks lab', 'Machine learning lab', 'Constitution of India']);
  });
});

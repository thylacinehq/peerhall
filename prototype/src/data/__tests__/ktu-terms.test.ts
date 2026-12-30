// The KTU B.Tech 2024 CSE syllabus, S1 to S8, as production gets it: supabase/reference/ktu-cse-2024/s<n>.json, turned
// into migration 20261215000030 by build-migration.mjs beside them. The app never bundles these files; a class reads its
// own stage from the server. These tests keep the data honest before it gets there.
import { describe, expect, it } from 'vitest';
import { nodes } from '../seed';

interface Course {
  code: string;
  short: string;
  name: string;
  category: string;
  credits: number | null;
  slot: string | null;
  group?: string;
  unverified?: boolean;
  source: string;
  modules: { n: number; title: string; topics: string[] }[];
}
interface Term {
  stage: number;
  groups: { name: string; slot: string; pick: number; kind: string }[];
  courses: Course[];
  openSlots: { name: string; unverified: true }[];
  offeredToOtherBranches?: { code: string }[];
  gaps: string[];
}

const files = import.meta.glob('../../../../supabase/reference/ktu-cse-2024/*.json', { eager: true, import: 'default' });
const file = (name: string) => files[`../../../../supabase/reference/ktu-cse-2024/${name}`];
const terms = Array.from({ length: 8 }, (_, i) => file(`s${i + 1}.json`)) as Term[];
const meta = file('meta.json') as { studyable: string[]; labels: Record<string, string>; termWindows: { stages: number[] }[] };
const all = terms.flatMap((t) => t.courses.map((c) => ({ ...c, stage: t.stage })));
const studyable = (c: Course) => meta.studyable.includes(c.category);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

describe('KTU CSE 2024, every semester', () => {
  it('has all eight semesters, each with courses', () => {
    expect(terms.map((t) => t.stage)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(terms.map((t) => t.courses.length)).toEqual([10, 11, 9, 18, 16, 16, 24, 11]);
  });

  it('labels and term windows come from data, and every stage has exactly one window', () => {
    expect(meta.labels.stage).toBe('Semester');
    expect(meta.termWindows.flatMap((w) => w.stages).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('uses KTU course codes only, and a subject code no other course has', () => {
    for (const c of all) expect(c.code, c.name).toMatch(/^[A-Z]{5}\d{3}$/);
    const shorts = all.map((c) => c.short);
    expect(new Set(shorts).size).toBe(shorts.length);
    // The app's subject codes: letters and digits, no '-' (device ids and the placement scripts split on it).
    for (const s of shorts) expect(s).toMatch(/^[A-Z][A-Z0-9]{1,5}$/);
  });

  it('repeats a KTU code inside a semester only where the source itself is in doubt', () => {
    for (const t of terms) {
      const seen = new Map<string, Course>();
      for (const c of t.courses) {
        const prev = seen.get(c.code);
        if (prev) expect(prev.unverified || c.unverified, `${t.stage} ${c.code}`).toBe(true);
        seen.set(c.code, c);
      }
    }
  });

  it('gives every course a module, unless it is a lab, project, MOOC or other course with nothing to file under', () => {
    for (const c of all) {
      if (studyable(c)) expect(c.modules.length, `${c.stage} ${c.code}`).toBeGreaterThan(0);
      for (const m of c.modules) {
        expect(m.title.trim(), `${c.code} M${m.n}`).not.toBe('');
        expect(m.topics.length, `${c.code} M${m.n}`).toBeGreaterThan(0);
      }
      expect(c.modules.map((m) => m.n)).toEqual(c.modules.map((_, i) => i + 1));
    }
  });

  it('keeps topics loadable: unique in their module and short enough for a syllabus key (m<n>/<slug>, 200 max)', () => {
    for (const c of all) {
      for (const m of c.modules) {
        const keys = m.topics.map(slug);
        expect(new Set(keys).size, `${c.code} M${m.n}`).toBe(keys.length);
        for (const k of keys) {
          expect(k.length).toBeGreaterThan(0);
          expect(`m${m.n}/${k}`.length).toBeLessThanOrEqual(200);
        }
      }
    }
  });

  it('groups electives: every option belongs to a basket of its semester, every basket offers a real choice', () => {
    for (const t of terms) {
      for (const c of t.courses) if (c.category === 'program_elective') expect(c.group, c.code).toMatch(/^PE-\d$/);
      for (const c of t.courses.filter((x) => x.group)) expect(t.groups.map((g) => g.name), c.code).toContain(c.group);
      for (const g of t.groups) {
        const opts = t.courses.filter((c) => c.group === g.name);
        expect(opts.length, `${t.stage} ${g.name}`).toBeGreaterThanOrEqual(2);
        expect(g.pick).toBe(1);
        expect(new Set(opts.map((c) => c.slot)).size, `${t.stage} ${g.name} spans slots`).toBe(1);
      }
    }
    expect(terms.map((t) => t.groups.map((g) => g.name).join('|'))).toEqual([
      'Physics or Chemistry|Health and Wellness or Life Skills', 'Physics or Chemistry|Health and Wellness or Life Skills',
      'Economics or Ethics', 'PE-1|Economics or Ethics', 'PE-2', 'PE-3', 'PE-4|PE-5|Major Project or Internship', 'PE-6',
    ]);
  });

  it('never lists a CSE open elective (taught to other branches) as a CSE student course', () => {
    for (const c of all) expect(c.code.startsWith('OECST'), c.code).toBe(false);
    expect(terms.flatMap((t) => t.offeredToOtherBranches ?? []).map((c) => c.code).every((c) => c.startsWith('OECST'))).toBe(true);
  });

  it('marks every slot without a confirmed course list as unverified, and loads none of them', () => {
    for (const t of terms) for (const s of t.openSlots) expect(s.unverified, s.name).toBe(true);
    expect(terms.map((t) => t.openSlots.length)).toEqual([0, 0, 1, 1, 2, 3, 1, 2]);
  });

  it('S5 matches what the app and production already hold, word for word', () => {
    const s5 = terms[4];
    for (const subj of nodes.filter((n) => n.kind === 'subject' && n.parentId === 's5')) {
      const c = s5.courses.find((x) => x.code === subj.course?.code);
      expect(c, subj.id).toBeDefined();
      expect(c!.short).toBe(subj.code);
      expect(c!.name).toBe(subj.name);
      const mods = nodes.filter((n) => n.kind === 'module' && n.parentId === subj.id);
      expect(c!.modules.map((m) => [m.title, m.topics])).toEqual(mods.map((m) => [m.name, m.topics]));
    }
    expect(s5.courses.find((c) => c.short === 'AI')?.group).toBe('PE-2');
  });

  it("the demo's earlier subjects are real ones, in the right semester", () => {
    const earlier = nodes.filter((n) => n.kind === 'subject' && n.parentId !== 's5');
    expect(earlier.length).toBeGreaterThan(0);
    for (const s of earlier) expect(terms[s.stage! - 1].courses.find((c) => c.short === s.code)?.name, s.id).toBe(s.name);
  });

  it('S6, the pilot term: the courses exactly as loaded', () => {
    expect(terms[5].courses.map((c) => `${c.code} ${c.short} ${c.category}${c.group ? ` ${c.group}` : ''}${c.unverified ? ' ?' : ''}`)).toEqual([
      'PCCST601 CD core', 'PCCST602 ACS core', 'PBCST604 FCS core', 'GAEST605 DTPD core ?', 'PCCSL607 SL lab', 'PCCSP608 MP project ?',
      'PECST631 ST program_elective PE-3', 'PECST632 DL program_elective PE-3', 'PECST633 WMC program_elective PE-3',
      'PECST634 ADBS program_elective PE-3', 'PECST635 CC program_elective PE-3', 'PECST636 DIP program_elective PE-3',
      'PECST637 FOCR program_elective PE-3', 'PECST638 QC program_elective PE-3', 'PECST639 RA program_elective PE-3',
      'PECST695 MAD program_elective PE-3',
    ]);
    // The scheme's 23: A 4 + B 3 + D 4 + F 2 + L 2 + P 2, one PE-3 course (3), and the open elective (3) the data cannot name.
    const fixed = terms[5].courses.filter((c) => !c.group).reduce((a, c) => a + (c.credits ?? 0), 0);
    expect(fixed + 3 + 3).toBe(23);
  });

  it('the production migration is the one these files make', async () => {
    // The project's tests run in node, but its types are the browser's: reach node by name (as grievance.test does).
    const cpName = 'node:child_process';
    const cp = (await import(/* @vite-ignore */ cpName)) as { spawnSync: (cmd: string, args: string[], o: { encoding: 'utf8' }) => { status: number | null; stderr: string } };
    const script = new URL('../../../../supabase/reference/ktu-cse-2024/build-migration.mjs', import.meta.url);
    const node = (globalThis as unknown as { process: { execPath: string } }).process.execPath;
    const r = cp.spawnSync(node, [decodeURIComponent(script.pathname).replace(/^\/([A-Za-z]:)/, '$1'), '--check'], { encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
  });
});

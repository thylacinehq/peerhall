import { matches, rolloutFirst } from '../../features/auth/classStart';
import type { StorageLike } from '../../features/auth/onboarding';
import type { ClassAnswers, ClassesApi, College, CollegeHit, Programme, RequestStatus, University } from './classes-types';

/**
 * Starting a class in the public demo: invented lists, one real university (KTU) with real programme names,
 * and classes kept in this browser. Every screen is the real one; only these lists and storage differ.
 * The second university is fictional on purpose: it names its stages "Term", so the label pack is exercised.
 */
const KEY = 'peerhall-demo-classes';

export const KTU = 'demo-univ-ktu';
const NORTH = 'demo-univ-north';
const universities: (University & { aliases: string[]; stage: string; count: number })[] = [
  { id: KTU, name: 'APJ Abdul Kalam Technological University', short: 'KTU', country: 'IN', aliases: ['Kerala Technological University', 'Kerala'], stage: 'Semester', count: 8 },
  { id: NORTH, name: 'Northern Colleges Board (fictional)', short: 'NCB', country: 'ZZ', aliases: [], stage: 'Term', count: 6 },
];
const ktuProgrammes = [
  'B.Tech Computer Science and Engineering', 'B.Tech Information Technology', 'B.Tech Electronics and Communication Engineering',
  'B.Tech Electrical and Electronics Engineering', 'B.Tech Mechanical Engineering', 'B.Tech Civil Engineering',
  'B.Tech Artificial Intelligence and Data Science',
];
const programmes: Record<string, (Programme & { universityId: string })[]> = {
  [KTU]: ktuProgrammes.map((name, i) => ({ id: `demo-prog-ktu-${i}`, code: name.split(' ').slice(1).map((w) => w[0]).join('').slice(0, 5), name, universityId: KTU })),
  [NORTH]: [{ id: 'demo-prog-north-0', code: 'DIP', name: 'Diploma in Computing (fictional)', universityId: NORTH }],
};
/** Mail domains per demo college (what migration 20261214001100 does for the real MITS). */
const DOMAINS: Record<string, string[]> = { 'demo-col-mits': ['mgits.ac.in'] };
const colleges: (College & { universityId: string })[] = [
  { id: 'demo-col-mits', universityId: KTU, name: 'Muthoot Institute of Technology and Science, Puthencruz', city: 'Puthencruz', confirmed: false, timezone: 'Asia/Kolkata', dateOrder: 'dmy' },
  { id: 'demo-col-periyar', universityId: KTU, name: 'Periyar College of Engineering', city: 'Periyar Nagar', confirmed: true, timezone: 'Asia/Kolkata', dateOrder: 'dmy' },
  { id: 'demo-col-harbour', universityId: NORTH, name: 'Harbour Polytechnic (fictional)', city: 'Harbourtown', confirmed: true },
];
/** The class the demo's own invite code opens; it exists, so a second "Periyar CSE 5 B" is a duplicate. */
const SEEDED = { collegeId: 'demo-col-periyar', programId: 'demo-prog-ktu-0', stage: 5, division: 'B' };

interface DemoClass extends ClassAnswers {
  id: string;
  code: string;
}
interface DemoRequest {
  id: string;
  classId: string;
  name: string;
  at: string;
  status: RequestStatus;
}
interface Store {
  classes: DemoClass[];
  colleges: (College & { universityId: string })[];
  requests: DemoRequest[];
  mine?: string;
}

const same = (a: ClassAnswers, b: ClassAnswers) =>
  a.collegeId === b.collegeId && a.programId === b.programId && a.stage === b.stage && a.division === b.division;
const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');

export function createDemoClasses(st: StorageLike | null, onJoined: () => void, email: () => string | undefined = () => undefined) {
  const read = (): Store => {
    try {
      const raw = st?.getItem(KEY);
      if (raw) return { classes: [], colleges: [], requests: [], ...(JSON.parse(raw) as Partial<Store>) };
    } catch {
      /* fall through to empty */
    }
    return { classes: [], colleges: [], requests: [] };
  };
  const write = (s: Store) => {
    try {
      st?.setItem(KEY, JSON.stringify(s));
    } catch {
      /* private mode: this visit still works */
    }
  };
  const findClass = (a: ClassAnswers) => (same(a, SEEDED) ? ({ id: 'demo-class', code: 'DEMO1234', ...SEEDED } as DemoClass) : read().classes.find((c) => same(a, c)));
  const api: ClassesApi & { peek(code: string): { institution: string; programme: string; termLabel: string; groupName: string; memberCount: number } | null; classIdForCode(code: string): string | null } = {
    async universities(q) {
      return rolloutFirst(universities.filter((u) => matches(u.name, q, [u.short, ...u.aliases]))).map(({ id, name, short, country }) => ({ id, name, short, country }));
    },
    async colleges(universityId, q) {
      return [...colleges, ...read().colleges]
        .filter((c) => c.universityId === universityId && matches(c.name, q, [c.city ?? '']))
        .map(({ universityId: _u, ...c }) => c);
    },
    async searchColleges(q) {
      if (q.trim().length < 2) return [];
      const hit = ({ universityId, ...c }: College & { universityId: string }): CollegeHit => {
        const u = universities.find((x) => x.id === universityId)!;
        return { ...c, university: { id: u.id, name: u.name, short: u.short } };
      };
      const short = (c: College) => (c.id === 'demo-col-mits' ? 'MITS' : '');
      return [...colleges, ...read().colleges].filter((c) => matches(c.name, q, [c.city ?? '', short(c)])).map(hit);
    },
    async collegeForMyEmail() {
      const domain = email()?.split('@')[1]?.trim().toLowerCase();
      if (!domain) return null;
      const c = colleges.find((x) => (DOMAINS[x.id] ?? []).some((d) => domain === d || domain.endsWith(`.${d}`)));
      if (!c) return null;
      const u = universities.find((x) => x.id === c.universityId)!;
      const { universityId: _u, ...rest } = c;
      return { ...rest, university: { id: u.id, name: u.name, short: u.short } };
    },
    /** The demo has no server to learn domains on. */
    async confirmCollegeEmail(_collegeId: string) {},
    async programmes(universityId) {
      return (programmes[universityId] ?? []).map(({ universityId: _u, ...p }) => p);
    },
    async stageInfo(programId) {
      const univ = Object.values(programmes).flat().find((p) => p.id === programId)?.universityId;
      const u = universities.find((x) => x.id === univ);
      return { label: u?.stage ?? 'Stage', count: u?.count ?? 8 };
    },
    async proposeUniversity() {},
    async proposeProgramme() {},
    async proposeCollege({ universityId, name, city }) {
      const s = read();
      const clean = name.trim().replace(/\s+/g, ' ');
      const have = [...colleges, ...s.colleges].find((c) => c.universityId === universityId && c.name.toLowerCase() === clean.toLowerCase());
      if (have) return { ...have };
      const u = universities.find((x) => x.id === universityId);
      const col: College & { universityId: string } = {
        id: `demo-col-${hex(8)}`, universityId, name: clean, city: city?.trim() || undefined, confirmed: false,
        timezone: u?.id === KTU ? 'Asia/Kolkata' : undefined, dateOrder: u?.id === KTU ? 'dmy' : undefined,
      };
      write({ ...s, colleges: [...s.colleges, col] });
      return { ...col };
    },
    async classExists(a) {
      return !!findClass(a);
    },
    async createClass(a) {
      if (findClass(a)) throw new Error('This class already exists. Ask a classmate for the link.');
      const s = read();
      const c: DemoClass = { ...a, id: `demo-class-${hex(6)}`, code: hex(10) };
      write({ ...s, classes: [...s.classes, c], mine: c.id });
      onJoined();
      return { classId: c.id, code: c.code };
    },
    async requestToJoin(a) {
      const c = findClass(a);
      if (!c) return null;
      const s = read();
      const open = s.requests.find((r) => r.classId === c.id && r.status === 'pending');
      if (open) return open.id;
      if (s.requests.filter((r) => r.status !== 'none').length >= 3) throw new Error('Too many tries. Wait a little and try again.');
      const r: DemoRequest = { id: `demo-req-${hex(6)}`, classId: c.id, name: 'You', at: new Date().toISOString(), status: 'pending' };
      write({ ...s, requests: [...s.requests, r] });
      return r.id;
    },
    async myRequestStatus() {
      return read().requests.at(-1)?.status ?? 'none';
    },
    async pendingRequests() {
      const s = read();
      return s.requests.filter((r) => r.status === 'pending' && r.classId === (s.mine ?? 'demo-class')).map(({ id, name, at }) => ({ id, name, at }));
    },
    async myClass() {
      const s = read();
      const c = s.classes.find((x) => x.id === s.mine) ?? (s.mine ? undefined : ({ id: 'demo-class', code: 'DEMO1234', ...SEEDED } as DemoClass));
      return c ? { classId: c.id, collegeId: c.collegeId, programId: c.programId, stage: c.stage, code: c.code } : null;
    },
    async requestSyllabus() {},
    async decideRequest(id, approve) {
      const s = read();
      write({ ...s, requests: s.requests.map((r) => (r.id === id ? { ...r, status: approve ? 'approved' : 'denied' } : r)) });
    },
    /** What a code opens: the class card text. Null when no class made here has the code. */
    peek(code) {
      const c = read().classes.find((x) => x.code.toLowerCase() === code.trim().toLowerCase());
      if (!c) return null;
      const col = [...colleges, ...read().colleges].find((x) => x.id === c.collegeId);
      const prog = Object.values(programmes).flat().find((p) => p.id === c.programId);
      const univ = universities.find((u) => u.id === prog?.universityId);
      return { institution: col?.name ?? '', programme: prog?.name ?? '', termLabel: `${univ?.stage ?? 'Stage'} ${c.stage}`, groupName: c.division ? `Division ${c.division}` : '', memberCount: 1 };
    },
    classIdForCode(code) {
      return read().classes.find((x) => x.code.toLowerCase() === code.trim().toLowerCase())?.id ?? null;
    },
  };
  return api;
}

/** For demo.ts: what a code made in this browser opens. */
export function peekCreatedClass(code: string) {
  try {
    return createDemoClasses(globalThis.localStorage ?? null, () => {}).peek(code);
  } catch {
    return null;
  }
}

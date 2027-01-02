import { create } from 'zustand';
import { supabaseClient } from '../../data/api';
import { explain } from '../../data/api/errors';
import { REAL } from '../../data/mode';
import { marks as seedMarks } from '../../data/seed-student';
import type { ID } from '../../data/types';
import { createGradesServer } from './grades-server';

/**
 * What the student types about their own grades. Signed in, it is kept on their account (grades-server.ts) and nobody else
 * can read it. In the demo it is kept in this browser. Nothing is read from a college portal.
 */
export interface Grades {
  scale: number;
  last?: number;
  target?: number;
  overall?: number;
  overallTarget?: number;
  /** The class's stage when `last` and `target` were typed. */
  stage?: number;
}
export interface TypedMark { subjectId: ID; examName: string; got: number; max: number; target?: number }
export interface TypedGrades { grades: Grades | null; marks: TypedMark[] }

interface State extends TypedGrades {
  /** `off`: this server has nowhere to keep them yet. */
  status: 'loading' | 'ready' | 'off' | 'error';
  error: string;
  load: () => Promise<void>;
  /** Each save throws when it did not reach the server, and then changes nothing here. */
  saveGrades: (g: Grades) => Promise<void>;
  /** `was`: the mark this one corrects, so a new test name renames it. */
  saveMark: (m: TypedMark, was?: TypedMark) => Promise<void>;
  removeMark: (m: TypedMark) => Promise<void>;
  saveTargets: (next: TypedMark[]) => Promise<void>;
  clear: () => void;
}

export const GRADES_KEY = 'peerhall-grades';
const TARGETS: Record<ID, number> = { daa: 38, cn: 38, ml: 40, ai: 40, mc: 38 };
const SAMPLE: TypedGrades = {
  grades: { last: 7.9, target: 8.5, overall: 7.7, overallTarget: 8, scale: 10 },
  marks: seedMarks.map((m) => ({ subjectId: m.subjectId, examName: m.examName, got: m.got, max: m.max, target: TARGETS[m.subjectId] })),
};
const EMPTY: TypedGrades = { grades: null, marks: [] };

function demoStart(): TypedGrades {
  try {
    // Demo only: /me?new shows the page as a student who has typed nothing yet.
    if (new URLSearchParams(window.location.search).has('new')) return EMPTY;
    const kept = localStorage.getItem(GRADES_KEY);
    return kept ? (JSON.parse(kept) as TypedGrades) : SAMPLE;
  } catch {
    return SAMPLE;
  }
}

const same = (a: TypedMark, b: TypedMark) => a.subjectId === b.subjectId && a.examName === b.examName;
/** The list with `m` in it: in the place of the mark it corrects, else newest. */
export function withMark(list: TypedMark[], m: TypedMark, was?: TypedMark): TypedMark[] {
  const at = was ? list.findIndex((x) => same(x, was)) : -1;
  if (at < 0) return [...list.filter((x) => !same(x, m)), m];
  return list.map((x, i) => (i === at ? m : x)).filter((x, i) => i === at || !same(x, m));
}
/** The newest mark per subject. */
export const newestMark = (list: TypedMark[], subjectId: ID) => [...list].reverse().find((m) => m.subjectId === subjectId);

/** After the class moves to its next stage, "last semester" and "this semester" mean other ones: those two are asked again. */
export function gradesNow(g: Grades | null, stage: number | undefined): Grades | null {
  return g && g.stage && stage && g.stage !== stage ? { ...g, last: undefined, target: undefined } : g;
}

const server = supabaseClient ? createGradesServer(supabaseClient) : null;

export const useTargets = create<State>((set, get) => {
  const keep = (next: Partial<TypedGrades>) => {
    set(next);
    if (server) return;
    try {
      localStorage.setItem(GRADES_KEY, JSON.stringify({ grades: get().grades, marks: get().marks }));
    } catch {
      /* storage blocked: kept for this visit */
    }
  };
  return {
    ...(REAL ? EMPTY : demoStart()),
    status: REAL ? 'loading' : 'ready',
    error: '',
    async load() {
      if (!server) return;
      if (get().status === 'error') set({ status: 'loading' });
      try {
        const got = await server.load();
        set(got ? { ...got, status: 'ready', error: '' } : { status: 'off' });
      } catch (e) {
        // What is already on screen stays there.
        if (get().status !== 'ready') set({ status: 'error', error: explain(e) });
      }
    },
    async saveGrades(grades) {
      await server?.saveGrades(grades);
      keep({ grades });
    },
    async saveMark(m, was) {
      await server?.saveMark(m);
      if (was && !same(was, m)) await server?.removeMark(was);
      keep({ marks: withMark(get().marks, m, was) });
    },
    async removeMark(m) {
      await server?.removeMark(m);
      keep({ marks: get().marks.filter((x) => !same(x, m)) });
    },
    async saveTargets(next) {
      if (server) await Promise.all(next.map((m) => server.saveMark(m)));
      keep({ marks: get().marks.map((x) => next.find((m) => same(m, x)) ?? x) });
    },
    clear: () => set({ ...(REAL ? EMPTY : SAMPLE), status: REAL ? 'loading' : 'ready', error: '' }),
  };
});

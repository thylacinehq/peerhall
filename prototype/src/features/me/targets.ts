import { create } from 'zustand';
import type { ID } from '../../data/types';

/**
 * What the student types about their own grades, for this visit. Nothing is read from a college portal, and there is
 * no table for it yet, so signed-in students do not see these cards (MePage).
 */
export interface Grades { last: number; target: number; overall: number; overallTarget: number; scale: number }
interface TargetState {
  grades: Grades;
  setGrades: (g: Grades) => void;
  /** Mark each subject is aiming for in one test. */
  marks: Record<ID, number>;
  setMarks: (m: Record<ID, number>) => void;
  /** Marks added after the ones the demo starts with, newest last. */
  added: { subjectId: ID; examName: string; got: number; max: number }[];
  addMark: (m: TargetState['added'][number]) => void;
}
export const useTargets = create<TargetState>((set) => ({
  grades: { last: 7.9, target: 8.5, overall: 7.7, overallTarget: 8, scale: 10 },
  setGrades: (grades) => set({ grades }),
  marks: { daa: 38, cn: 38, ml: 40, ai: 40, mc: 38 },
  setMarks: (marks) => set({ marks }),
  added: [],
  addMark: (m) => set((s) => ({ added: [...s.added.filter((x) => x.subjectId !== m.subjectId || x.examName !== m.examName), m] })),
}));

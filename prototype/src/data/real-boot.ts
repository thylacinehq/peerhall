import { useEffect, useState } from 'react';
import { api } from './api';
import { REAL } from './mode';
import { fillLookups, fillNodes, useApp } from './store';
import { SUBJECTS, examPortion } from './seed-student';
import { files as seedFiles, setHomeCollege } from './seed-notes';
import { pastQuestions } from './seed-pyq';
import { otherSlots } from './seed-week';
import { otherCourses } from './seed';
import type { Institution, KNode, Person } from './types';
import type { Syllabus } from './api/types';

/** The student's class as the server names it, for headings. Empty in the demo, which has its own. */
export const realClass = { label: '', college: '' };

/**
 * The production build holds no sample data (see mode.ts). The lookups the screens share (subjects and modules, the
 * class's notes, the people who uploaded them, kept answers, past questions, the timetable) start empty and are filled
 * here once from the student's own class, in place. Each read is its own: one that fails leaves its part empty and the
 * rest still shows. Only the syllabus is required, because without it there are no subjects to hang anything on.
 */
export async function loadRealData(): Promise<void> {
  const syl = await api.syllabus();
  const [notes, pq, kept, tt] = await Promise.allSettled([api.notes.list('class'), api.pastQuestions.list({}), api.keptAnswers.list(), api.timetable.get()]);

  const nodes: KNode[] = syl.nodes;
  const n = notes.status === 'fulfilled' ? notes.value : undefined;
  const resources = n ? n.files.map((f) => f.file) : [];
  const people: Person[] = n ? Object.entries(n.people).map(([id, name]) => ({ id, name, role: 'student', institutionId: '' })) : [];
  const institutions: Institution[] = n ? Object.entries(n.colleges).map(([id, short]) => ({ id, name: short, short, city: '', boardId: '' })) : [];
  fillLookups({ nodes, people, institutions, resources, knowledge: kept.status === 'fulfilled' ? kept.value : [] });

  applyCourses(syl);
  examPortion.series2 = syl.examPortion;
  if (n) setHomeCollege(n.homeCollege);
  seedFiles.splice(0, seedFiles.length, ...resources);
  pastQuestions.splice(0, pastQuestions.length, ...(pq.status === 'fulfilled' ? pq.value : []));

  if (tt.status === 'fulfilled') {
    for (const k of Object.keys(otherSlots)) delete otherSlots[k];
    for (const [id, s] of Object.entries(tt.value.slots)) if (!s.subjectId) otherSlots[id] = { code: s.code, name: s.name, lab: s.lab };
    useApp.setState({ timetable: tt.value.tt });
    realClass.label = tt.value.tt.classLabel;
    realClass.college = tt.value.collegeShort;
  }
}

/** The student's own subjects and the stage's other courses (labs, projects) into the shared lists, in place. */
function applyCourses(syl: Syllabus) {
  SUBJECTS.splice(0, SUBJECTS.length, ...syl.subjectIds);
  otherCourses.splice(0, otherCourses.length, ...(syl.otherCourses ?? []));
}

/** After a pick from an elective basket: read the syllabus again and refill only its lookups. Demo: nothing to do. */
export async function refreshRealSyllabus(): Promise<void> {
  if (!REAL) return;
  const syl = await api.syllabus();
  fillNodes(syl.nodes);
  applyCourses(syl);
}

let once: Promise<void> | undefined;

/** Fills the shared lookups once per page load. Demo is ready at once (its seed is already there). */
export function useRealData(): { status: 'loading' | 'ready' | 'error'; error?: Error; retry: () => void } {
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; error?: Error }>({ status: REAL ? 'loading' : 'ready' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!REAL) return;
    let live = true;
    once ??= loadRealData();
    once.then(
      () => live && setState({ status: 'ready' }),
      (error: Error) => {
        once = undefined;
        if (live) setState({ status: 'error', error });
      },
    );
    return () => {
      live = false;
    };
  }, [attempt]);
  return { ...state, retry: () => { setState({ status: 'loading' }); setAttempt((n) => n + 1); } };
}

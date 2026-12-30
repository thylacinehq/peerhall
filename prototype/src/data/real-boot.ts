import { useEffect, useState } from 'react';
import { api } from './api';
import { REAL } from './mode';
import { fillLookups, fillNodes, useApp } from './store';
import { SUBJECTS, examPortion } from './seed-student';
import { files as seedFiles, setHomeCollege, setPageTags } from './seed-notes';
import { pastQuestions } from './seed-pyq';
import { otherSlots } from './seed-week';
import { otherCourses } from './seed';
import type { Institution, KNode, Person } from './types';
import type { ClassInfo, Syllabus, TimetableData } from './api/types';

/**
 * The student's class as the server names it, for headings, and how its college writes dates. Empty in the demo, which
 * has its own. Filled from class membership (api.classInfo), so a failed timetable read never hides the class name.
 */
export const realClass: { classId: string; label: string; college: string; termLabel: string; timezone?: string; dateOrder?: ClassInfo['dateOrder'] } = {
  classId: '',
  label: '',
  college: '',
  termLabel: '',
};

function applyClass(c: ClassInfo) {
  realClass.classId = c.classId;
  realClass.label = c.label;
  realClass.college = c.collegeShort;
  realClass.termLabel = c.termLabel;
  realClass.timezone = c.timezone;
  realClass.dateOrder = c.dateOrder;
}

/** Read the class from membership again, after a stage move, so the heading and term label follow it. */
export async function refreshRealClass(): Promise<void> {
  const c = await api.classInfo?.();
  if (c) applyClass(c);
}

/** The class week into the shared lookups: courses with no notes (labs) and the grid itself. */
function applyTimetable(t: TimetableData) {
  for (const k of Object.keys(otherSlots)) delete otherSlots[k];
  for (const [id, s] of Object.entries(t.slots)) if (!s.subjectId) otherSlots[id] = { code: s.code, name: s.name, lab: s.lab };
  useApp.setState({ timetable: t.tt });
  realClass.label ||= t.tt.classLabel;
  realClass.college ||= t.collegeShort;
}

/**
 * The production build holds no sample data (see mode.ts). The lookups the screens share (subjects and modules, the
 * class's notes, the people who uploaded them, kept answers, past questions, the timetable) start empty and are filled
 * here once from the student's own class, in place. Each read is its own: one that fails leaves its part empty and the
 * rest still shows. Only the syllabus is required, because without it there are no subjects to hang anything on.
 */
export async function loadRealData(): Promise<void> {
  const syl = await api.syllabus();
  const [notes, pq, kept, tt, cls] = await Promise.allSettled([
    api.notes.list('class'), api.pastQuestions.list({}), api.keptAnswers.list(), api.timetable.get(), api.classInfo?.() ?? Promise.resolve(null),
  ]);

  const nodes: KNode[] = syl.nodes;
  const n = notes.status === 'fulfilled' ? notes.value : undefined;
  const resources = n ? n.files.map((f) => f.file) : [];
  const people: Person[] = n ? Object.entries(n.people).map(([id, name]) => ({ id, name, role: 'student', institutionId: '' })) : [];
  const institutions: Institution[] = n ? Object.entries(n.colleges).map(([id, short]) => ({ id, name: short, short, city: '', boardId: '' })) : [];
  fillLookups({ nodes, people, institutions, resources, knowledge: kept.status === 'fulfilled' ? kept.value : [] });

  applyCourses(syl);
  examPortion.syllabus = syl.examPortion;
  if (n) setHomeCollege(n.homeCollege);
  seedFiles.splice(0, seedFiles.length, ...resources);
  // Files are stored against their subject; the tags say which modules their pages are on.
  setPageTags(n ? Object.fromEntries(n.files.map((f) => [f.file.id, f.tags])) : {});
  pastQuestions.splice(0, pastQuestions.length, ...(pq.status === 'fulfilled' ? pq.value : []));

  if (cls.status === 'fulfilled' && cls.value) applyClass(cls.value);
  if (tt.status === 'fulfilled') applyTimetable(tt.value);
  watchTimetable();
  // A file whose upload failed last time needs its subject's code, which is only known now.
  void import('../features/notes/publish').then((m) => m.retryUnsent()).catch(() => {});
}

let unwatch: (() => void) | undefined;
/**
 * A classmate's edit to the week reaches this device without a reload: the adapter checks the timetable while the tab
 * is visible and says so when it changed, and the grid every screen reads is read again. Started once per page load.
 */
function watchTimetable() {
  unwatch ??= api.subscribe('timetable', () => {
    api.timetable.get().then(applyTimetable, () => {});
  });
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

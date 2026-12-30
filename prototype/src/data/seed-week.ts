/**
 * The class week and the student's own study time (demo).
 *
 * KTU sets the academic calendar but each college sets its own bell times, so the
 * periods below are a typical Kerala day (1-hour periods, a short morning break,
 * lunch after the fourth period), not a KTU rule. The class rep sets the real ones.
 */
import type { ClassTimetable, StudyBlock, StudySession } from './types';
import { REAL } from './mode';

const demo_timetable: ClassTimetable = {
  classLabel: 'S5 CSE B',
  setBy: 'u-rahul',
  updated: daysAgo(9, 19),
  days: [1, 2, 3, 4, 5],
  periods: [
    { start: '09:00', end: '10:00' },
    { start: '10:00', end: '11:00' },
    { start: '11:15', end: '12:15' },
    { start: '12:15', end: '13:15' },
    { start: '14:00', end: '15:00' },
    { start: '15:00', end: '16:00' },
  ],
  // [day][period] -> subject id, lab id, or null for a free period. Mon = 1.
  grid: {
    1: ['daa', 'cn', 'ml', 'mc', 'lab-nw', 'lab-nw'],
    2: ['cn', 'ai', 'daa', 'ml', null, 'mc'],
    3: ['ml', 'daa', 'cn', 'ai', 'lab-ml', 'lab-ml'],
    4: ['mc', 'ml', 'ai', 'daa', 'cn', null],
    5: ['ai', 'mc', 'daa', 'cn', null, 'coi'],
  },
};

export const timetable: ClassTimetable = REAL ? { classLabel: '', setBy: '', updated: '', days: [1, 2, 3, 4, 5], periods: [], grid: {} } : demo_timetable;

/** Slots that are not one of the five subjects. */
const demo_otherSlots: Record<string, { code: string; name: string; lab?: boolean }> = {
  'lab-nw': { code: 'NW lab', name: 'Networks lab', lab: true },
  'lab-ml': { code: 'ML lab', name: 'Machine learning lab', lab: true },
  coi: { code: 'COI', name: 'Constitution of India' },
};
export const otherSlots = REAL ? ({} as typeof demo_otherSlots) : demo_otherSlots;

/** The student's own plan on top of the class week. Only they see it. */
const demo_studyBlocks: StudyBlock[] = [
  { id: 'b1', day: 2, start: '21:00', minutes: 30, nodeId: 'daa-m3' },
  { id: 'b2', day: 4, start: '21:00', minutes: 30, nodeId: 'cn-m3' },
  { id: 'b3', day: 6, start: '07:30', minutes: 45, nodeId: 'ml-m3' },
];
export const studyBlocks = REAL ? ([] as typeof demo_studyBlocks) : demo_studyBlocks;

function daysAgo(d: number, hh: number, mm = 0) {
  const t = new Date();
  t.setDate(t.getDate() - d);
  t.setHours(hh, mm, 0, 0);
  return t.toISOString();
}

/**
 * Four weeks of study sessions, generated from a fixed seed so every reload shows the
 * same picture: mostly short evening and night sessions, a few weekend mornings, as the
 * guide's habit notes say. Sessions in the future (later today) are dropped.
 */
export function makeSessions(now = new Date(), weeks = 4): StudySession[] {
  if (REAL) return [];
  let s = 20261211;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const nodes = ['daa-m3', 'cn-m3', 'ml-m3', 'daa-m4', 'ai-m4', 'mc-m3', 'cn-m4'];
  const out: StudySession[] = [];
  for (let d = weeks * 7 - 1; d >= 0; d--) {
    const day = new Date(now);
    day.setDate(day.getDate() - d);
    const dow = day.getDay(); // 0 Sun
    const weekend = dow === 0 || dow === 6;
    // Where this student's minutes land: night most days, evening sometimes, weekend mornings.
    const tries: [number, number][] = weekend
      ? [[7, 0.55], [16, 0.3], [21, 0.45]]
      : [[17, 0.25], [21, 0.7], [22, 0.35], [13, 0.1]];
    for (const [hour, p] of tries) {
      if (rnd() > p) continue;
      const start = new Date(day);
      start.setHours(hour, Math.floor(rnd() * 50), 0, 0);
      if (start > now) continue;
      const minutes = rnd() < 0.85 ? 10 + Math.round(rnd() * 12) : 30 + Math.round(rnd() * 20);
      out.push({ start: start.toISOString(), minutes, nodeId: nodes[Math.floor(rnd() * nodes.length)], kind: rnd() < 0.6 ? 'practice' : 'read' });
    }
  }
  return out;
}

/**
 * The half year before those four weeks, so the study-days chart has a term to show: a few light evenings a week, and a
 * climb to the first series test. Its own fixed seed, so the recent weeks stay exactly as they were.
 */
export function olderSessions(now = new Date(), from = 28, to = 182, examDaysAgo = 72): StudySession[] {
  if (REAL) return [];
  let s = 4107;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const out: StudySession[] = [];
  for (let d = to; d >= from; d--) {
    const before = d - examDaysAgo; // days left to that test
    const push = before > 0 && before <= 14 ? 1 - before / 20 : 0;
    if (rnd() > 0.36 + push * 0.6) continue;
    const start = new Date(now);
    start.setDate(start.getDate() - d);
    start.setHours(rnd() < 0.7 ? 21 : 17, Math.floor(rnd() * 50), 0, 0);
    out.push({ start: start.toISOString(), minutes: 10 + Math.round(rnd() * 18 + push * 34), nodeId: 'daa-m2', kind: 'read' });
  }
  return out;
}

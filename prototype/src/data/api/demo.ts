/**
 * Demo adapter: today's seed data and the Zustand store behind the Api interface.
 * Every read comes back already settled, so a screen renders it on its first frame and the demo
 * looks exactly as it did before the seam existed.
 */
import { peekCreatedClass } from './demo-classes';
import * as seed from '../seed';
import * as student from '../seed-student';
import { arrivals, files as seedFiles, inCircle, pageTags, HOME_COLLEGE } from '../seed-notes';
import { pastQuestions } from '../seed-pyq';
import { institutionsById, isLab, peopleById, slotIds, slotInfo, useApp } from '../store';
import { useLegal } from '../legal';
import { REPEAT_INFRINGER_LIMIT, canUpload, copyrightStrikes, isBlockedHash } from '../legal-rules';
import { confirmersOf, createDemoGroups } from './demo-groups';
import { onChatChange } from './chat-bus';
import { lazyChat } from './lazy-chat';
import { lazyMod } from './lazy-mod';
import { settled, type Api, type ClassPreview, type NotesData, type Syllabus, type Topic } from './types';

const syllabus: Syllabus = {
  nodes: seed.nodes,
  subjectIds: [...student.SUBJECTS],
  examPortion: student.examPortion.series2 ?? [],
};

function notesData(circle: Parameters<Api['notes']['list']>[0]): NotesData {
  const files = seedFiles.filter((f) => inCircle(f, circle)).map((file) => ({ file, tags: pageTags[file.id] ?? [] }));
  return {
    files,
    colleges: Object.fromEntries([...institutionsById].map(([id, i]) => [id, i.short])),
    people: Object.fromEntries(seed.people.map((p) => [p.id, p.name])),
    homeCollege: HOME_COLLEGE,
    arrivals,
  };
}

function timetableData() {
  const s = useApp.getState();
  const ids = [...slotIds()];
  return {
    tt: s.timetable,
    slots: Object.fromEntries(ids.map((id) => [id, { ...slotInfo(id)!, lab: isLab(id) }])),
    slotOrder: ids,
    edited: s.timetableEdited,
    collegeShort: 'PCE',
    setByName: peopleById.get(s.timetable.setBy)?.name,
    editableBy: 'self' as const,
  };
}

/** The one join code the demo knows. It previews the seed class. */
export const DEMO_CODE = 'DEMO1234';
const DEMO_CLASS: ClassPreview = {
  institution: 'Periyar College of Engineering',
  programme: 'Computer Science and Engineering',
  termLabel: 'Semester 5',
  groupName: 'Division B',
  memberCount: 58,
};

const changed: Record<Topic, (a: ReturnType<typeof useApp.getState>, b: ReturnType<typeof useApp.getState>) => boolean> = {
  timetable: (a, b) => a.timetable !== b.timetable || a.timetableEdited !== b.timetableEdited,
  blocks: (a, b) => a.studyBlocks !== b.studyBlocks,
  sessions: (a, b) => a.sessions !== b.sessions,
  files: () => false, // device files are announced by the local-notes wrapper
  chat: () => false, // the demo chat announces itself through chat-bus
};

const classmates = seed.people.filter((p) => p.role === 'student' && p.id !== seed.ME).map((p) => ({ id: p.id, name: p.name }));
const classmateNames = classmates.map((c) => c.name);
const demoGroups = createDemoGroups(
  classmates,
  [{ id: 'demo-group-1', groupName: 'Exam week revision', invitedBy: 'Fathima Rasheed', at: new Date().toISOString() }],
);

const chat = lazyChat(() => import('./demo-chat').then((m) => m.demoChat));

export const demoApi: Api = {
  backend: 'demo',
  subscribe: (topic, cb) => topic === 'chat' ? onChatChange(cb) : useApp.subscribe((s, prev) => changed[topic](s, prev) && cb()),

  syllabus: () => settled(syllabus),

  peekClass: async (code) => (code.trim().toUpperCase() === DEMO_CODE ? DEMO_CLASS : peekCreatedClass(code)),

  notes: {
    list: (circle) => settled(notesData(circle)),
    get: (id) => {
      const file = seedFiles.find((f) => f.id === id);
      return settled(file ? { data: { file, tags: pageTags[id] ?? [] }, uploader: peopleById.get(file.uploaderId)?.name } : undefined);
    },
  },
  pastQuestions: {
    list: ({ nodeId, topic }) =>
      settled(pastQuestions.filter((q) => (!nodeId || q.nodeId === nodeId) && (!topic || q.topic === topic))),
  },
  keptAnswers: {
    list: (q) => settled(seed.knowledge.filter((k) => !q?.nodeId || k.nodeId === q.nodeId)),
  },
  classMessages: {
    list: () => settled(seed.messages),
    // The demo chat is read-only; posting needs a backend.
    post: () => settled(undefined),
  },

  timetable: {
    get: () => settled(timetableData()),
    setSlot: (d, p, slot) => (useApp.getState().setSlot(d as never, p, slot), settled(undefined)),
    copyDay: (from, to) => (useApp.getState().copyDay(from as never, to as never[]), settled(undefined)),
    reset: () => (useApp.getState().resetTimetable(), settled(undefined)),
  },
  studyBlocks: {
    list: () => settled(useApp.getState().studyBlocks),
    add: (b) => (useApp.getState().addBlock(b), settled(undefined)),
    remove: (id) => (useApp.getState().removeBlock(id), settled(undefined)),
  },
  sessions: {
    list: () => settled(useApp.getState().sessions),
    // The demo's sessions are generated; recording one is a no-op until there is a store for them.
    record: () => settled(undefined),
  },
  progress: { list: () => settled(Object.values(useApp.getState().progress)), save: () => settled(undefined) },

  notices: {
    confirmers: (id) => settled(confirmersOf(useApp.getState().noticeCards.find((c) => c.id === id), classmateNames)),
    // Cards live in the local store in the demo; there is no class to merge them with.
    list: () => settled(null),
    post: () => settled(null),
    confirm: () => settled(null),
    retract: () => settled(undefined),
  },
  files: {
    publish: () => settled(null),
    url: () => settled(null),
    setPlacements: () => settled(undefined),
    remove: () => settled(undefined),
    // The demo keeps removals in this browser (useLegal), so the hash block and the strike count work offline too.
    check: (sha) => {
      const { removals } = useLegal.getState();
      const strikes = copyrightStrikes(removals);
      return settled({ canUpload: canUpload(strikes), strikes, limit: REPEAT_INFRINGER_LIMIT, blocked: isBlockedHash(sha, removals) });
    },
    reach: () => settled({ classMembers: classmates.length + 1, syllabusStudents: null, label: seed.nodes.find((n) => n.kind === 'board')?.code ?? '' }),
    removals: () => settled(useLegal.getState().removals),
    object: (id, text) => settled(useLegal.getState().object(id, text)),
  },
  search: { pages: () => settled(null) },
  ...demoGroups,
  chat,
  mod: lazyMod(() => import('./demo-mod').then((m) => m.demoMod)),

  consent: {
    current: () => settled(useLegal.getState().consent),
    record: (_v, age) => (useLegal.getState().accept(age), settled(undefined)),
    optional: () => settled(useLegal.getState().optional),
    setOptional: (kind, on) => (useLegal.getState().setOptional(kind, on), settled(undefined)),
  },
  storage: { usage: () => settled(null) },
  takedowns: {
    list: () => settled(useLegal.getState().takedowns),
    file: (t) => settled(useLegal.getState().fileTakedown(t)),
  },
};

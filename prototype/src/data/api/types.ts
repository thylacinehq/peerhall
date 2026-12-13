import type { AgeAnswer, Consent, OptionalConsent, OptionalConsents, ReasonId, Takedown } from '../legal-rules';
import type {
  ClassTimetable,
  ID,
  KnowledgeEntry,
  KNode,
  Message,
  Progress,
  Resource,
  StudyBlock,
  StudySession,
} from '../types';

/**
 * The data-access seam. Screens ask for data through this interface and never import a seed array or
 * a Supabase table. Two adapters implement it: `demo` (seed data and the Zustand store) and `supabase`.
 *
 * Reads are async so a screen can show real progress. The demo adapter returns already-settled
 * promises (see `settled`), which lets a hook render the data on the very first frame.
 */

export type Circle = 'class' | 'college' | 'ktu';
export type Topic = 'timetable' | 'blocks' | 'sessions' | 'files';

/** Called by a slow read as each part lands, so the screen can show how far along it is. */
export type Report = (done: number, total: number, label: string) => void;

export interface Syllabus {
  /** Subjects and their modules. Higher levels (board, program, semester) are not needed by the screens. */
  nodes: KNode[];
  /** The student's own subjects, in display order. */
  subjectIds: ID[];
  /** Modules in the next exam's portion. Empty where there is no exam data. */
  examPortion: ID[];
}

export interface PageTag {
  from: number;
  to: number;
  nodeId: ID;
  topic?: string;
  /** How sure the reader is, 0 to 1. Under 0.7 asks a person to check. */
  conf: number;
}

export interface NoteFile {
  file: Resource;
  tags: PageTag[];
}

export interface Arrival {
  fileId: ID;
  at: string;
  copies: number;
  arrivedAs: string;
  read?: number;
}

export interface NotesData {
  files: NoteFile[];
  /** Short college names by id, for "from MIT" chips. */
  colleges: Record<ID, string>;
  /** Display names of uploaders the student may see. */
  people: Record<ID, string>;
  /** The student's own college, so files from elsewhere can be marked. */
  homeCollege: ID;
  /** "Just came in" feed. Null where the backend has no such feed. */
  arrivals: Arrival[] | null;
}

export interface PastQuestion {
  id: ID;
  text: string;
  nodeId: ID;
  topic: string;
  year: number;
  exam: 'University' | 'Series';
  marks: number;
  institutionId: ID;
  paperId?: ID;
  page?: number;
}

export interface SlotInfo {
  code: string;
  name: string;
  lab: boolean;
  subjectId?: ID;
}

export interface TimetableData {
  tt: ClassTimetable;
  /** Everything a cell can hold: subjects, labs, other slots. */
  slots: Record<ID, SlotInfo>;
  /** The order the slot picker lists them in. */
  slotOrder: ID[];
  /** True once the student changed their own copy (demo only). */
  edited: boolean;
  collegeShort: string;
  setByName?: string;
  /** Who may change it: the student's own copy (demo), any member of the class (supabase), or nobody. */
  editableBy: 'self' | 'member' | 'none';
}

/** What a join code points at, shown before anyone signs in. Nothing here identifies a person. */
export interface ClassPreview {
  institution: string;
  programme: string;
  /** Read from the class's own data, for example "Semester 5". */
  termLabel: string;
  /** The group inside the term, for example "Division B". May be empty. */
  groupName: string;
  memberCount: number;
}

/** One classmate who has seen a notice. The server sends names and counts, never user ids. */
export interface Confirmer {
  name: string;
  /** False while this person joined under 72 hours ago: shown as "new, not counted yet". */
  counts: boolean;
  newMember: boolean;
}

/** A group someone invited this person to. They join only by accepting. */
export interface GroupInvite {
  /** The conversation id; what accept and decline take. */
  id: ID;
  groupName: string;
  invitedBy: string;
  at: string;
}

/** A person who shares a class with the student, offered in "Add people". */
export interface Classmate {
  id: ID;
  name: string;
}

export interface Api {
  backend: 'demo' | 'supabase';
  /** Subscribe to local changes in one topic; returns the unsubscribe. */
  subscribe(topic: Topic, cb: () => void): () => void;

  syllabus(report?: Report): Promise<Syllabus>;

  /** Looks a join code up without joining. Null when no class has that code. Works signed out. */
  peekClass(code: string): Promise<ClassPreview | null>;

  notes: {
    list(circle: Circle, report?: Report): Promise<NotesData>;
    get(fileId: ID): Promise<{ data: NoteFile; uploader?: string } | undefined>;
  };
  pastQuestions: { list(q: { nodeId?: ID; topic?: string }): Promise<PastQuestion[]> };
  keptAnswers: { list(q?: { nodeId?: ID }): Promise<KnowledgeEntry[]> };
  classMessages: {
    list(): Promise<Message[]>;
    post(body: string): Promise<void>;
  };

  timetable: {
    get(): Promise<TimetableData>;
    /** Demo: the student's own copy. Supabase: rewrites the class timetable (any member; the server keeps a history). */
    setSlot(day: number, period: number, slot: ID | null): Promise<void>;
    copyDay(from: number, to: number[]): Promise<void>;
    reset(): Promise<void>;
  };
  studyBlocks: {
    list(): Promise<StudyBlock[]>;
    add(b: Omit<StudyBlock, 'id'>): Promise<void>;
    remove(id: ID): Promise<void>;
  };
  sessions: {
    list(): Promise<StudySession[]>;
    record(s: StudySession): Promise<void>;
  };
  progress: { list(): Promise<Progress[]> };

  notices: {
    /** Who has seen this class notice. Demo: derived from the card's own `seenBy`. */
    confirmers(itemId: ID): Promise<Confirmer[]>;
  };
  groups: {
    /** Invites waiting for this person. */
    invites(): Promise<GroupInvite[]>;
    accept(conversationId: ID): Promise<void>;
    decline(conversationId: ID): Promise<void>;
    /** Classmates the creator can add straight in. People outside the class cannot be searched for yet. */
    classmates(conversationId?: ID): Promise<Classmate[]>;
    /** 'added' when they share a class with you; 'invited' otherwise (they must accept). Creator only. */
    add(conversationId: ID, userId: ID): Promise<'added' | 'invited'>;
  };

  consent: {
    current(): Promise<Consent | null>;
    record(version: string, age: AgeAnswer): Promise<void>;
    /** The optional consents as last recorded for this account. Absent means off. */
    optional(): Promise<OptionalConsents | null>;
    /** Records a choice. Withdrawing is a new row, like every consent. */
    setOptional(kind: OptionalConsent, granted: boolean): Promise<void>;
  };
  storage: {
    /** What this account has uploaded and its limit. Null where there is no server (the demo). */
    usage(): Promise<{ usedBytes: number; quotaBytes: number; files: number } | null>;
  };
  takedowns: {
    list(): Promise<Takedown[]>;
    file(t: { target: string; link?: string; reason: ReasonId; details: string; contact: string }): Promise<string>;
  };
}

/** A promise that already knows its value, so a hook can use it without waiting a tick. */
export type Settled<T> = Promise<T> & { value: T };
export const settled = <T>(value: T): Settled<T> => Object.assign(Promise.resolve(value), { value });

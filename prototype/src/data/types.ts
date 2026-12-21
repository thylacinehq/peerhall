/**
 * L1 data model.
 *
 * Two axes organise everything:
 *  - The node tree: board > program > semester > subject > module. It is shared
 *    across colleges that follow the same syllabus, which is what makes a
 *    "global" search meaningful (CN Module 3 is the same node in every KTU college).
 *  - Scope: which institution owns an item, and who may see it.
 *
 * Every piece of content belongs to one node and carries a scope.
 */

export type ID = string;

export type NodeKind = 'board' | 'program' | 'semester' | 'subject' | 'module';

export interface KNode {
  id: ID;
  kind: NodeKind;
  name: string;
  /** Short code shown in mono, e.g. "S5" or "M3". */
  code?: string;
  parentId: ID | null;
  /** Syllabus topics, for modules. */
  topics?: string[];
  /** For subjects: the KTU course behind it. */
  course?: Course;
  /** For subjects: the stage the curriculum places it in, where known. The demo seed leaves it unset. */
  stage?: number;
}

export interface Course {
  /** KTU course code, e.g. PCCST502. */
  code: string;
  /** "5/3" for electives with an optional research component. */
  credits: number | string;
  /** Scheme slot, e.g. "A" for a core course or "E" for the PE-2 elective. */
  slot: string;
  /** Set for an elective: the slot is the student's choice, this course is one option. */
  elective?: string;
}

/** A course in the semester that has no modules to study on Peerhall (labs, MOOCs). */
export interface OtherCourse {
  code?: string;
  name: string;
  credits: number;
  how: string;
}

export interface Institution {
  id: ID;
  name: string;
  short: string;
  city: string;
  /** The board node whose syllabus it follows. */
  boardId: ID;
}

export type Role = 'student' | 'rep' | 'faculty' | 'mentor';

export interface Person {
  id: ID;
  name: string;
  role: Role;
  institutionId: ID;
  /** e.g. "S5 CSE B" */
  cohort?: string;
}

/** Where a piece of content came from. "native" means posted here. */
export type SourceKind = 'native' | 'whatsapp' | 'classroom' | 'email' | 'lms' | 'telegram';

export interface SourceRef {
  kind: SourceKind;
  /** The group, class, inbox or portal it came from, e.g. "S5 CSE B (official)". */
  label?: string;
  /** Who originally sent it there, when that differs from the author here. */
  originalSender?: string;
}

/**
 * Visibility of an item.
 *  - private: only members of its channel (never leaves the workspace)
 *  - college: anyone at the owning institution
 *  - global:  anyone, from any college
 */
export type Scope = 'private' | 'college' | 'global';

export type WorkspaceKind = 'college' | 'community';

export interface Workspace {
  id: ID;
  name: string;
  short: string;
  kind: WorkspaceKind;
  /** Owning institution for a college workspace; null for an open community. */
  institutionId: ID | null;
}

export type ChannelKind = 'announcements' | 'class' | 'subject' | 'qa' | 'lab' | 'dm';

export interface Channel {
  id: ID;
  workspaceId: ID;
  name: string;
  kind: ChannelKind;
  /** Private channels never surface outside their members. */
  visibility: 'public' | 'private';
  topic?: string;
  nodeId?: ID;
  /** For DMs: the other person. */
  peerId?: ID;
}

export interface Message {
  id: ID;
  channelId: ID;
  authorId: ID;
  body: string;
  /** ISO timestamp. */
  at: string;
  source: SourceRef;
  /** Set on replies: the id of the thread's parent message. */
  parentId?: ID;
  resourceIds?: ID[];
  /** Set when the message is a question. */
  questionId?: ID;
}

export type ResourceKind = 'notes' | 'question-paper' | 'slides' | 'notice' | 'lab-manual';

export interface Resource {
  id: ID;
  title: string;
  kind: ResourceKind;
  nodeId: ID;
  institutionId: ID;
  uploaderId: ID;
  source: SourceRef;
  at: string;
  scope: Scope;
  pages?: number;
  /** A short excerpt, used by search and by the AI as its retrievable text. */
  excerpt: string;
  /** The class it was shared in, from the server. Absent in the demo. Says whether it is "your class" in search. */
  classId?: ID;
  /** The syllabus scheme it was written for (issue #12), from where it was placed or the uploader's word. Absent: unknown. */
  scheme?: string;
}

export type QuestionStatus = 'open' | 'answered' | 'resolved';

export interface Question {
  id: ID;
  messageId: ID;
  status: QuestionStatus;
  /** The reply that the asker or a rep accepted. */
  acceptedMessageId?: ID;
  nodeId: ID;
}

export interface Citation {
  kind: 'message' | 'resource';
  id: ID;
}

/** A kept answer: permanent, attributed, searchable. */
export interface KnowledgeEntry {
  id: ID;
  title: string;
  body: string;
  nodeId: ID;
  institutionId: ID;
  authorId: ID;
  /** The thread it was promoted from. */
  fromQuestionId?: ID;
  citations: Citation[];
  scope: Scope;
  at: string;
  /** How many students opened it and marked it useful. */
  usedBy: number;
  /** A faculty member who checked it, if any. */
  checkedBy?: ID;
  /** Open licence the author chose. */
  licence: 'CC BY 4.0' | 'CC BY-SA 4.0';
  /** The class it was kept in, from the server. Absent in the demo. */
  classId?: ID;
}

export interface Deadline {
  id: ID;
  title: string;
  due: string;
  nodeId: ID;
  institutionId: ID;
  sourceMessageId: ID;
}

// ---------- The student's own trace (personal guide). Owned by the student, never shared. ----------

export interface Exam {
  id: ID;
  name: string;
  /** First paper. */
  starts: string;
  subjectIds: ID[];
  /** The modules it covers, when it came from a class notice rather than a seeded portion. */
  moduleIds?: ID[];
}

/**
 * Where a student stands on one module.
 *  - untouched: never opened or practised
 *  - shaky: practised, got things wrong, or right only once
 *  - solid: right on a delayed retry (the rule from the design session)
 *  - due: was solid, but its spaced review date has come
 */
export type ModuleState = 'untouched' | 'shaky' | 'solid' | 'due';

export interface Progress {
  nodeId: ID;
  state: ModuleState;
  lastPractised?: string;
  /** Practice attempts so far, right and wrong. */
  right: number;
  wrong: number;
}

export interface Mark {
  examName: string;
  subjectId: ID;
  got: number;
  max: number;
}

/** One line the guide has noted about the student. Every line can be corrected or deleted. */
export interface GuideNote {
  id: ID;
  kind: 'goal' | 'style' | 'weak' | 'habit' | 'trusted';
  text: string;
  /** Why the guide believes this; shown when the student asks. */
  because: string;
  /** Goals are written by the student; everything else is inferred. */
  byStudent?: boolean;
}

export interface PracticeCard {
  id: ID;
  nodeId: ID;
  prompt: string;
  options: string[];
  answer: number;
  /** The short fix shown after answering, in serif. */
  fix: string;
  /** What the fix is grounded in. Empty means nothing in the student's sources covers it. */
  citations: Citation[];
}

/** Day of the week, 0 = Sunday ... 6 = Saturday (same as Date.getDay). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** A class's week, shared by everyone in the class; any member can change it. */
export interface ClassTimetable {
  classLabel: string;
  /** The rep who set it. */
  setBy: ID;
  updated: string;
  /** Days with classes. */
  days: Weekday[];
  /** Bell times, 24-hour "HH:MM". Each college sets its own. */
  periods: { start: string; end: string }[];
  /** Per day, one entry per period: a subject id, another slot id (lab, MOOC), or null for free. */
  grid: Partial<Record<Weekday, (ID | null)[]>>;
}

/** A study block the student plans for themselves. Never shared. */
export interface StudyBlock {
  id: ID;
  day: Weekday;
  start: string;
  minutes: number;
  nodeId?: ID;
}

/** Time actually spent reading or practising. Private to the student. */
export interface StudySession {
  start: string;
  minutes: number;
  nodeId?: ID;
  kind: 'read' | 'practice';
}

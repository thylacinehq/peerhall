import type { NoticeCard } from '../../ingest/notice';
import type { ClassItem } from './notices';
import type { PlacedPage } from '../../placement/review';
import type { LocalFile } from '../local-db';
import type { AgeAnswer, Consent, OptionalConsent, OptionalConsents, ReasonId, Removal, Takedown } from '../legal-rules';
import type { ModApi } from './mod-types';
import type { QuestionsApi } from './questions-types';
import type {
  ClassTimetable,
  ID,
  KnowledgeEntry,
  KNode,
  Message,
  OtherCourse,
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
export type Topic = 'timetable' | 'blocks' | 'sessions' | 'files' | 'chat' | 'syllabus';

/** Called by a slow read as each part lands, so the screen can show how far along it is. */
export type Report = (done: number, total: number, label: string) => void;

export interface Syllabus {
  /** Subjects and their modules. Higher levels (board, program, semester) are not needed by the screens. */
  nodes: KNode[];
  /** The student's own subjects, in display order. */
  subjectIds: ID[];
  /** Modules in the next exam's portion. Empty where there is no exam data. */
  examPortion: ID[];
  /**
   * Pick-one baskets in the class's current stage (a programme elective, or a slot filled by one course of two). Their
   * options are subject nodes in `nodes`; only the chosen ones are in `subjectIds`. Absent where the curriculum has none.
   */
  electives?: ElectiveGroup[];
  /** The rest of the stage: labs, projects, MOOCs. Courses with nothing to file notes under. */
  otherCourses?: OtherCourse[];
  /** The class's scheme as file tags write it, read from its curriculum's version label (src/data/scheme.ts). Absent when unknown. */
  scheme?: string;
  /** Every scheme the class's programme has a curriculum for, newest first, so an uploader can name another. */
  schemes?: string[];
}

/** Where the class is in its scheme. `word` is the scheme's own word for a stage ("Semester", "Year"), from data. */
export interface ClassStage {
  classId: ID;
  stage: number;
  /** The last stage the scheme places courses in. Undefined when the class has no curriculum. */
  count?: number;
  word: string;
  /** ISO time the class reached this stage: its last move, or when it was made. */
  since: string;
}

export interface ElectiveGroup {
  id: ID;
  /** As the curriculum names it, e.g. "PE-3" or "Physics or Chemistry". */
  name: string;
  /** How many options to choose. */
  pick: number;
  options: { id: ID; code: string; courseCode?: string; name: string }[];
  /** The options this student chose. Empty until they choose. */
  chosen: ID[];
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

/** A class notice as the server holds it (class_items). Its id is the server's uuid, which SeenVia needs. */
export type ServerNotice = ClassItem;

export interface PublishInput {
  /** The file as the device holds it: text, placements, hash, tags. */
  local: LocalFile;
  bytes: ArrayBuffer;
  /** "DAA": the subject's short code, which is how the device's subject maps to the server's. */
  subjectCode: string;
  onStep?: (step: 'reserve' | 'send' | 'confirm' | 'pages') => void;
}

export interface UploadStanding {
  canUpload: boolean;
  strikes: number;
  limit: number;
  /** The bytes asked about were removed and the removal stands. */
  blocked: boolean;
}

export interface ShareReach {
  classMembers: number | null;
  syllabusStudents: number | null;
  /** "KTU": the syllabus's short name, from the data. */
  label: string;
}

export interface PublishedFile {
  fileId: ID;
}

export interface ServerHit {
  kind: 'page' | 'pyq' | 'kept' | 'message';
  refId: ID;
  page?: number;
  /** 0 = your class, 1 = college, 2 = the university, 3 = elsewhere. */
  ring: number;
  rank: number;
  /** ts_headline text: the matched words are wrapped in <b></b>. Plain text otherwise, never rendered as HTML. */
  snippet: string;
  /** A page hit's file as this person may see it (files_shown). Absent when the row could not be read. */
  file?: Resource;
}

export interface ServerSearchOptions {
  /** The class's current-stage subjects: their hits come first within each ring. */
  subjects?: ID[];
  /** Only these kinds. All of them when absent. */
  kinds?: ServerHit['kind'][];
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

/** The class header: its short label, college, the term in the curriculum's own word, and how its college writes dates. */
export interface ClassInfo {
  classId: ID;
  /** For example "S5 CSE B", as the server builds it. */
  label: string;
  collegeShort: string;
  /** The stage in the curriculum's own word, for example "Semester 5". Empty when unknown. */
  termLabel: string;
  /** IANA zone of the college (or its university). Unset when neither gave one. */
  timezone?: string;
  /** How the college writes numeric dates. Unset when it gave none. */
  dateOrder?: 'dmy' | 'mdy' | 'ymd';
}

/** One classmate who has seen a notice. The server sends names and counts, never user ids. */
export interface Confirmer {
  name: string;
  /** Present only where the person can be messaged straight from the list (a classmate). The server never sends ids here. */
  id?: ID;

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

/** What a message request is about. Picked from the syllabus, or the file or question the person came from. */
export interface RequestTopic {
  kind: 'node' | 'file' | 'question';
  ref: ID;
  /** Shown to the other person: "Dijkstra, Module 3". */
  label: string;
}

export type ChatMessageState = 'sending' | 'delivered' | 'held' | 'blocked';

export interface ChatMessage {
  id: ID;
  mine: boolean;
  author: string;
  body: string;
  at: string;
  state: ChatMessageState;
  /** For a blocked message: the gentle reason shown to its sender. */
  reason?: string;
  /** Hidden from everyone but the moderators until reviewed (three reports). Only ever true for others' messages. */
  reported?: boolean;
}

export interface ChatSummary {
  id: ID;
  kind: 'dm' | 'group';
  title: string;
  /** "Fathima Rasheed" has a college; a group has none. */
  college?: string;
  /** Same class: a direct chat. Everyone else came in through a request. */
  classmate: boolean;
  /** The person on the other end of a DM. */
  peerId?: ID;
  last?: string;
  /** The last message is the student's own. Unknown where the server does not say. */
  lastMine?: boolean;
  at: string;
}

export interface ChatThread extends ChatSummary {
  messages: ChatMessage[];
  /** Pictures and files open once both people have replied. */
  mediaOpen: boolean;
  /** The person on the other end, when it is a DM; what report and block act on. */
  peerId?: ID;
}

export interface MessageRequest {
  id: ID;
  from: string;
  /** Who sent it, where the server says. */
  fromId?: ID;
  college: string;
  topic: RequestTopic;
  firstMessage: string;
  at: string;
}

export interface SentRequest {
  id: ID;
  to: string;
  topicLabel: string;
  at: string;
  /** The sender is only ever told "waiting" or "accepted". Decline and block look like waiting. */
  status: 'waiting' | 'accepted';
  chatId?: ID;
}

/** How this person can be reached. */
export type Reach = { mode: 'direct' } | { mode: 'request' } | { mode: 'none' };

export type ReportReasonId = 'harassment' | 'sexual' | 'contact_details' | 'spam' | 'hate' | 'off_topic' | 'other';

export interface Api {
  backend: 'demo' | 'supabase';
  /** Subscribe to local changes in one topic; returns the unsubscribe. */
  subscribe(topic: Topic, cb: () => void): () => void;

  syllabus(report?: Report): Promise<Syllabus>;
  /**
   * The signed-in person's class as the server names it, read from class membership alone (never the timetable), so
   * a failed timetable read cannot hide it. Null in the demo, which has its own. Optional: older fakes leave it out.
   */
  classInfo?(): Promise<ClassInfo | null>;
  /** Records this student's choice in one pick-one basket (`Syllabus.electives`), replacing any earlier one. */
  chooseElectives(groupId: ID, optionIds: ID[]): Promise<void>;
  /**
   * The class's stage, and moving it to the next one (any member; public.advance_stage). Absent in the demo, whose
   * class never moves. After a move the syllabus is read again and 'syllabus' subscribers are told.
   */
  stage?: {
    get(): Promise<ClassStage | null>;
    advance(to: number): Promise<void>;
  };

  /** Looks a join code up without joining. Null when no class has that code. Works signed out. */
  peekClass(code: string): Promise<ClassPreview | null>;

  notes: {
    list(circle: Circle, report?: Report): Promise<NotesData>;
    /**
     * One file. `uploader` is a name only when this person may know who shared it (their own class, not a teacher's
     * file or a past paper; see public.files_shown). Otherwise it is absent and the reader says "a classmate".
     */
    get(fileId: ID): Promise<{ data: NoteFile; uploader?: string } | undefined>;
    /** True when a file this person could read was taken down after a report (public.file_removed). */
    removed(fileId: ID): Promise<boolean>;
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
    /** A class with no timetable yet: its days and bell times, every period free. Refused once the class has a week. */
    setUp(week: Pick<ClassTimetable, 'days' | 'periods'>): Promise<void>;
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
  progress: {
    list(): Promise<Progress[]>;
    /** Saves one module's practice state for this person. Demo: the store already holds it. */
    save(p: Progress): Promise<void>;
  };

  notices: {
    /** Who has seen this class notice. Demo: derived from the card's own `seenBy`. */
    confirmers(itemId: ID): Promise<Confirmer[]>;
    /** The class's notices, merged by the server. Null in the demo, where cards live in the local store. */
    list(): Promise<ServerNotice[] | null>;
    /** Posts a card. The server merges it with a notice the class already has. Null in the demo. */
    post(card: NoticeCard): Promise<ServerNotice | null>;
    /** "I looked at this and it is right." */
    confirm(itemId: ID): Promise<ServerNotice | null>;
    /** Takes back one's own post. */
    retract(itemId: ID): Promise<void>;
    /** Asks a moderator to look at someone else's notice. Not a legal complaint. */
    flag(itemId: ID, reason?: string): Promise<void>;
  };

  files: {
    /**
     * Sends a file added on this device to the server: bytes to R2, page text and placements to the database.
     * The demo has no server, so it returns null and the file stays on the device.
     */
    publish(input: PublishInput): Promise<PublishedFile | null>;
    /** A short-lived URL the viewer can read the PDF from. Null where bytes are not on a server. */
    url(fileId: ID): Promise<string | null>;
    /** Replaces where a person says each page belongs (after the review screen). */
    setPlacements(fileId: ID, subjectCode: string, pages: PlacedPage[]): Promise<void>;
    /**
     * A reader's "Wrong topic?" on a shared file: these pages belong on this topic, for the class and the person's other
     * devices too. Null takes the person's own placement back. Absent where there is no server (the demo).
     */
    /**
     * The uploader changes what a sent file is (update_file_tags). False when the server cannot take it yet (that
     * migration is not applied); throws when it refuses. Absent where there is no server (the demo).
     */
    setTags?(fileId: ID, tags: { form?: string; role?: string; language?: string; scheme?: string }): Promise<boolean>;
    placePages?(fileId: ID, pages: { from: number; to: number }, place: { moduleId: ID; topic: string } | null): Promise<void>;
    /** Deletes a file the person uploaded, bytes included. */
    remove(fileId: ID): Promise<void>;
    /** May this person upload, and (with a hash) were these bytes removed after a complaint? */
    check(sha256?: string): Promise<UploadStanding>;
    /** How many people a file could reach, and the syllabus name from the data. Counts are null when unknown. */
    reach(): Promise<ShareReach>;
    /**
     * How many people in the student's class may be counted: those who said yes to class counts. A count from the
     * class is shown only when this is K_CLASS or more. Null when unknown, which shows no count.
     */
    countable(): Promise<number | null>;
    /** This person's files that were removed after a complaint: their notice, and where they object. */
    removals(): Promise<Removal[]>;
    /** Object to a removal, once. */
    object(removalId: ID, text: string): Promise<void>;
    /** Asks a moderator to look at someone else's file (wrong subject, spam). Not the legal takedown form. */
    flag(fileId: ID, reason?: string): Promise<void>;
  };

  /** Page-text search on the server (search_all). Null where the screen's own index does it. */
  search: { pages(query: string, limit?: number, opts?: ServerSearchOptions): Promise<ServerHit[] | null> };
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

  chat: {
    /** Chats first, then counts for the badge. */
    list(): Promise<ChatSummary[]>;
    thread(id: ID): Promise<ChatThread | undefined>;
    /** Sends one message. Returns it with its state: delivered, 'sending' (AI check running), 'held' or 'blocked'. */
    send(id: ID, body: string): Promise<ChatMessage>;
    /** How to reach a person from where the student is. Classmates are direct; everyone else is a request. */
    reach(personId: ID): Promise<Reach>;
    /** The direct chat with a classmate, created if it does not exist. */
    open(personId: ID): Promise<ID>;
    requests(): Promise<MessageRequest[]>;
    sent(): Promise<SentRequest[]>;
    /** Accept opens the chat and returns its id. Decline and block return null; the sender is not told which. */
    respond(requestId: ID, action: 'accept' | 'decline' | 'block'): Promise<ID | null>;
    /** Throws a message in plain words when the first message is not allowed or the daily limit (5) is used. */
    request(personId: ID, topic: RequestTopic, body: string): Promise<void>;
    report(chatId: ID, messageId: ID, reason: ReportReasonId, details?: string): Promise<void>;
    /** Blocks the person on the other end of a DM. The chat leaves the inbox. */
    block(chatId: ID): Promise<void>;
    counts(): Promise<{ chats: number; requests: number }>;
  };

  /** Class questions and their answers (questions-types.ts). Optional: older fakes leave it out. */
  questions?: QuestionsApi;

  /** The moderator console. Admins only; the server checks again. */
  mod: ModApi;

  consent: {
    current(): Promise<Consent | null>;
    record(version: string, age: AgeAnswer): Promise<void>;
    /** The optional consents as last recorded for this account. Absent means off. */
    optional(): Promise<OptionalConsents | null>;
    /** Records a choice. Withdrawing is a new row, like every consent. */
    setOptional(kind: OptionalConsent, granted: boolean): Promise<void>;
    /** Adds one to today's count of people who answered "under 18". Nothing else is sent. Never throws. */
    noteAgeRefusal(): Promise<void>;
  };
  storage: {
    /** What this account has uploaded and its limit. Null where there is no server (the demo). */
    usage(): Promise<{ usedBytes: number; quotaBytes: number; files: number } | null>;
  };
  takedowns: {
    list(): Promise<Takedown[]>;
    file(t: { target: string; link?: string; reason: ReasonId; details: string; contact: string }): Promise<string>;
    /**
     * The same report from someone who is not signed in (the report-public Edge Function). It never hides anything by
     * itself; a person looks within the lane's time. Returns the reference.
     */
    filePublic(t: { name: string; email: string; target: string; link?: string; reason: ReasonId; details: string }): Promise<string>;
  };
}

/** A promise that already knows its value, so a hook can use it without waiting a tick. */
export type Settled<T> = Promise<T> & { value: T };
export const settled = <T>(value: T): Settled<T> => Object.assign(Promise.resolve(value), { value });

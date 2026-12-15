/**
 * Starting a class, as the screens see it. Two backends fill this in: demo-classes.ts (this browser) and
 * supabase-classes.ts (the RPCs in migration 20261214000800). Nothing here names a country, a time zone or
 * a word like "semester": those arrive as data (a label pack on the curriculum, a region on the college).
 */
export interface University {
  id: string;
  name: string;
  /** The short form people say: KTU. */
  short: string;
  country: string;
}

export interface College {
  id: string;
  name: string;
  city?: string;
  /** false = a student proposed it and staff have not confirmed it yet. It still works. */
  confirmed: boolean;
  /** IANA time zone the college's classes default to. Undefined = use the device's. */
  timezone?: string;
  /** 'dmy' day first, 'mdy' month first, 'ymd' year first. Undefined = use the device's. */
  dateOrder?: DateOrder;
}

/** A college found without choosing a university first: it carries the university it reports to. */
export interface CollegeHit extends College {
  university: Pick<University, 'id' | 'name' | 'short'>;
}

export type DateOrder = 'dmy' | 'mdy' | 'ymd';

export interface Programme {
  id: string;
  name: string;
  code: string;
}

/** What the curriculum calls its stages ("Semester", "Term", "Year") and how many a student can pick from. */
export interface StageInfo {
  label: string;
  count: number;
  /** The stages that have a syllabus loaded, read from the data. Undefined = the source cannot say, treat every stage as loaded. */
  available?: number[];
}

/** The class the signed-in person is in, with what is needed to invite others and to ask for its syllabus. */
export interface MyClass {
  classId: string;
  collegeId: string;
  programId: string;
  stage: number;
  code: string;
  /** When the invite code stops working (ISO). Unset: it does not expire (the demo). */
  codeExpiresAt?: string;
  /** How the class's college writes dates, and its zone, for showing that day. Unset when the college gave none. */
  dateOrder?: DateOrder;
  timezone?: string;
}

/** The four answers that make a class what it is. `division` is already normalised. */
export interface ClassAnswers {
  collegeId: string;
  programId: string;
  stage: number;
  division: string;
}

export type RequestStatus = 'none' | 'pending' | 'approved' | 'denied';

export interface JoinRequest {
  id: string;
  name: string;
  at: string;
}

export interface ClassesApi {
  universities(query: string): Promise<University[]>;
  colleges(universityId: string, query: string): Promise<College[]>;
  /** College-first search across every university. Fewer than 2 letters returns nothing. */
  searchColleges(query: string): Promise<CollegeHit[]>;
  /** The college the signed-in person's own email domain points at, or null. Never throws: a missing server function means no guess. */
  collegeForMyEmail(): Promise<CollegeHit | null>;
  /**
   * "This is my college": counts the person's own sign-in domain for it (so custom college domains become known) and
   * records whether their address is a verified college email. The server reads the address itself. Never throws.
   * TODO(linked-email): a second, college address added by email code is not built yet (see the migration).
   */
  confirmCollegeEmail(collegeId: string): Promise<void>;
  programmes(universityId: string): Promise<Programme[]>;
  stageInfo(programId: string): Promise<StageInfo>;
  /** "Not listed" for a university or a programme: a proposal for staff; nothing becomes usable yet. */
  proposeUniversity(a: { name: string; country?: string; note?: string }): Promise<void>;
  proposeProgramme(a: { universityId: string; name: string }): Promise<void>;
  /** "Not listed" for a college: usable at once, marked unconfirmed. */
  proposeCollege(a: { universityId: string; name: string; city?: string }): Promise<College>;
  /** Yes or no, nothing about the class. */
  classExists(a: ClassAnswers): Promise<boolean>;
  /** Creates the class and returns the id and the invite code. */
  createClass(a: ClassAnswers): Promise<{ classId: string; code: string }>;
  /** Ask a member to let you in. Null when no class matches (the server tells nothing more). */
  requestToJoin(a: ClassAnswers): Promise<string | null>;
  myRequestStatus(): Promise<RequestStatus>;
  /** Open requests for the classes the signed-in person is in. */
  pendingRequests(): Promise<JoinRequest[]>;
  decideRequest(id: string, approve: boolean): Promise<void>;
  /** The signed-in person's class and its CURRENT invite code, read from the server (null when in no class). */
  myClass(): Promise<MyClass | null>;
  /** "My syllabus is not on Peerhall yet": tells the team which programme and stage to load. Safe to send twice. */
  requestSyllabus(a: { collegeId: string; programId: string; stage: number; classId?: string }): Promise<void>;
}

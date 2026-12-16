/**
 * Pure mappers from database rows (supabase/migrations) to the app's types in ../types.
 * No client, no React: tested directly. Row shapes list only the columns the app reads.
 */
import type { AgeAnswer, Consent, OptionalConsents, ReasonId, Takedown } from '../legal-rules';
import { REASONS } from '../legal-rules';
import type {
  ClassTimetable,
  ID,
  KnowledgeEntry,
  KNode,
  Message,
  OtherCourse,
  Resource,
  ResourceKind,
  Scope,
  StudyBlock,
  StudySession,
  Weekday,
} from '../types';
import type { ElectiveGroup, PageTag, PastQuestion, SlotInfo } from './types';

// ---------- Row shapes ----------

export interface SubjectRow { id: string; code: string; course_code: string | null; name: string; credits: string | null; semester: number }
export interface ModuleRow { id: string; subject_id: string; position: number; name: string }
export interface TopicRow { id: string; module_id: string; name: string }
/** Rows of the academic model (curriculum_courses joined to courses, and syllabus_nodes). */
export interface CurriculumCourseRow {
  stage: number | null;
  /** False for an option of a pick-one basket (group_id). Absent in rows read before baskets existed: required. */
  required?: boolean;
  group_id?: string | null;
  course: { id: string; code: string | null; short_code: string | null; title: string; credits: number | string | null; category?: string | null };
}
export interface GroupRow { id: string; name: string; n: number | null; stage: number | null }
export interface NodeRow { id: string; course_id: string; parent_id: string | null; ordinal: number; title: string }
export interface FileRow {
  id: string; uploader_id: string | null; class_id: string | null; college_id: string; subject_id: string | null;
  title: string; kind: string; share_level: string; page_count: number | null; created_at: string;
}
export interface PlacementRow {
  file_id: string; page_no: number; topic_id: string; confidence: number;
  /** 'human' when a person placed the page (the uploader's review, or a reader's "Wrong topic?"). */
  source?: string; created_at?: string;
}

/**
 * Where people put a page beats where the reader guessed: a page with any 'human' row keeps only those. When people
 * disagree, the topic most of them chose wins, and a tie goes to the newest choice.
 */
export function preferHuman(rows: PlacementRow[]): PlacementRow[] {
  const humans = new Map<number, PlacementRow[]>();
  for (const r of rows) if (r.source === 'human') humans.set(r.page_no, [...(humans.get(r.page_no) ?? []), r]);
  if (!humans.size) return rows;
  const winner = new Map<number, string>();
  for (const [page, hs] of humans) {
    const tally = new Map<string, { n: number; at: string }>();
    for (const h of hs) {
      const t = tally.get(h.topic_id) ?? { n: 0, at: '' };
      tally.set(h.topic_id, { n: t.n + 1, at: (h.created_at ?? '') > t.at ? (h.created_at ?? '') : t.at });
    }
    const best = [...tally].sort((a, b) => b[1].n - a[1].n || b[1].at.localeCompare(a[1].at))[0];
    winner.set(page, best[0]);
  }
  return rows.filter((r) => !winner.has(r.page_no) || (r.source === 'human' && r.topic_id === winner.get(r.page_no)));
}
export interface PastQuestionRow {
  id: string; subject_id: string; module_id: string | null; topic_id: string | null; year: number; exam: string;
  marks: number | null; body: string; source_college_id: string | null; file_id: string | null; page_no: number | null;
}
export interface KeptAnswerRow {
  id: string; author_id: string | null; college_id: string; subject_id: string | null; topic_id: string | null;
  title: string; body: string; share_level: string; licence: string | null; created_at: string;
  class_id?: string | null;
}
export interface ClassMessageRow { id: string; class_id: string; author_id: string | null; body: string; created_at: string }
export interface TimetableRow {
  id: string; weekday: number; starts_at: string; ends_at: string; subject_id: string | null; room: string | null;
  set_by: string | null; created_at: string;
}
export interface StudyBlockRow {
  id: string; weekday: number; starts_at: string; ends_at: string; subject_id: string | null; topic_id: string | null; note: string | null;
}
export interface StudySessionRow {
  kind: string; minutes: number; subject_id: string | null; topic_id: string | null; created_at: string;
}
export interface TakedownRow {
  id: string; reason: string; target_description: string | null; file_id: string | null; requester_email: string | null;
  created_at: string; acknowledged_at: string | null; resolved_at: string | null; resolution_note: string | null;
  /** Migration 20261214001200. Absent on a server without it. */
  hidden_at?: string | null;
}
export interface ConsentRow { kind: string; terms_version: string | null; granted: boolean; created_at: string }

// ---------- Small helpers ----------

/** "09:00:00" (Postgres time) to "09:00". */
export const hhmm = (t: string) => t.slice(0, 5);
const toMin = (t: string) => {
  const [h, m] = hhmm(t).split(':').map(Number);
  return h * 60 + m;
};
const fromMin = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

/** App weekday (0 = Sunday) to database weekday (1 = Monday ... 7 = Sunday), and back. */
export const toDbDay = (d: number) => (d === 0 ? 7 : d);
export const fromDbDay = (d: number): Weekday => (d === 7 ? 0 : d) as Weekday;

export const SCOPE_OF: Record<string, Scope> = { class: 'private', college: 'college', ktu: 'global', public: 'global' };
const KIND_OF: Record<string, ResourceKind> = {
  notes: 'notes', question_paper: 'question-paper', slides: 'slides', lab_manual: 'lab-manual', other: 'notes',
};

// ---------- Syllabus ----------

/** Placed courses to the subject rows the app already understands (stage = semester; unstaged courses sort last as 0). */
export function toSubjectRows(rows: CurriculumCourseRow[]): SubjectRow[] {
  return rows
    .map((r) => ({
      id: r.course.id,
      code: r.course.short_code ?? r.course.code ?? '',
      course_code: r.course.code,
      name: r.course.title,
      credits: r.course.credits == null ? null : String(Number(r.course.credits)),
      semester: r.stage ?? 0,
    }))
    .sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code));
}
/** Top-level nodes of a course are modules (ordinal = position); their children are topics. */
export const toModuleRows = (rows: NodeRow[]): ModuleRow[] => rows.map((n) => ({ id: n.id, subject_id: n.course_id, position: n.ordinal, name: n.title }));
export const toTopicRows = (rows: NodeRow[]): TopicRow[] => rows.map((n) => ({ id: n.id, module_id: n.parent_id ?? '', name: n.title }));


/**
 * Course kinds with modules to file notes under. A course with no category (rows older than categories) counts as one,
 * so a curriculum that never set them shows every course as before. Labs, projects, MOOCs and the rest are "other".
 */
const STUDYABLE = new Set(['core', 'program_elective', 'open_elective', 'elective']);
export const studyable = (category: string | null | undefined) => category == null || STUDYABLE.has(category);

const HOW: Record<string, string> = {
  lab: 'Lab', project: 'Project', seminar: 'Seminar', internship: 'Internship', mooc: 'MOOC',
  mandatory_noncredit: 'No grade points', minor: 'Minor', honours: 'Honours',
};

/**
 * One stage of a curriculum as the student lives it: which courses are theirs (every required one, plus what they
 * picked from each pick-one basket), the baskets with their options, and the courses with nothing to study here.
 * `picks` are the course ids of the student's enrolments in this curriculum.
 */
export function toTerm(rows: CurriculumCourseRow[], groups: GroupRow[], picks: string[], stage: number) {
  const here = rows.filter((r) => r.stage === stage);
  const picked = new Set(picks);
  const inGroup = new Set(groups.map((g) => g.id));
  const mine = (r: CurriculumCourseRow) => (r.group_id && inGroup.has(r.group_id) ? picked.has(r.course.id) : r.required !== false);
  const electives: ElectiveGroup[] = groups
    .map((g) => {
      const opts = here.filter((r) => r.group_id === g.id);
      return {
        id: g.id,
        name: g.name,
        pick: g.n ?? 1,
        options: opts
          .map((r) => ({ id: r.course.id, code: r.course.short_code ?? r.course.code ?? '', courseCode: r.course.code ?? undefined, name: r.course.title }))
          .sort((a, b) => a.name.localeCompare(b.name)),
        chosen: opts.filter((r) => picked.has(r.course.id)).map((r) => r.course.id),
      };
    })
    .filter((g) => g.options.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  const otherCourses: OtherCourse[] = here
    .filter((r) => !studyable(r.course.category) && mine(r))
    .map((r) => ({
      code: r.course.code ?? undefined,
      name: r.course.title,
      credits: r.course.credits == null ? 0 : Number(r.course.credits),
      how: HOW[r.course.category ?? ''] ?? 'Other',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const electiveOf = new Map(here.filter((r) => r.group_id && groupName.has(r.group_id)).map((r) => [r.course.id, groupName.get(r.group_id!)!]));
  return { mine: new Set(here.filter(mine).map((r) => r.course.id)), electives, otherCourses, electiveOf };
}

/** Subjects and modules (with their topic names) to the app's node list. Module codes are "M1", "M2"... */
export function toNodes(subjects: SubjectRow[], modules: ModuleRow[], topics: TopicRow[], electiveOf?: Map<string, string>): KNode[] {
  const topicsOf = new Map<string, string[]>();
  for (const t of topics) topicsOf.set(t.module_id, [...(topicsOf.get(t.module_id) ?? []), t.name]);
  const out: KNode[] = [];
  for (const s of subjects) {
    out.push({
      id: s.id, kind: 'subject', name: s.name, code: s.code, parentId: null,
      course: { code: s.course_code ?? s.code, credits: s.credits ?? '', slot: '', ...(electiveOf?.has(s.id) ? { elective: electiveOf.get(s.id) } : {}) },
      ...(s.semester > 0 ? { stage: s.semester } : {}),
    });
    for (const m of modules.filter((x) => x.subject_id === s.id).sort((a, b) => a.position - b.position)) {
      out.push({ id: m.id, kind: 'module', name: m.name, code: `M${m.position}`, parentId: s.id, topics: topicsOf.get(m.id) ?? [] });
    }
  }
  return out;
}

// ---------- Notes ----------

export function toResource(r: FileRow): Resource {
  return {
    id: r.id,
    title: r.title,
    kind: KIND_OF[r.kind] ?? 'notes',
    nodeId: r.subject_id ?? '',
    institutionId: r.college_id,
    uploaderId: r.uploader_id ?? '',
    source: { kind: 'native' },
    at: r.created_at,
    scope: SCOPE_OF[r.share_level] ?? 'private',
    pages: r.page_count ?? undefined,
    excerpt: '',
    ...(r.class_id ? { classId: r.class_id } : {}),
  };
}

/**
 * One row per (page, topic) to page ranges. Consecutive pages on the same topic join; the range keeps
 * its least confident page, because one doubtful page is reason enough to ask a person to check.
 */
export function placementsToTags(rows: PlacementRow[], topics: Map<string, { name: string; moduleId: ID }>): PageTag[] {
  const sorted = preferHuman(rows)
    .filter((r) => topics.has(r.topic_id))
    .sort((a, b) => a.page_no - b.page_no || b.confidence - a.confidence);
  const tags: PageTag[] = [];
  const open = new Map<string, PageTag>();
  for (const r of sorted) {
    const t = topics.get(r.topic_id)!;
    const cur = open.get(r.topic_id);
    if (cur && r.page_no <= cur.to + 1) {
      cur.to = Math.max(cur.to, r.page_no);
      cur.conf = Math.min(cur.conf, r.confidence);
    } else {
      const tag: PageTag = { from: r.page_no, to: r.page_no, nodeId: t.moduleId, topic: t.name, conf: r.confidence };
      open.set(r.topic_id, tag);
      tags.push(tag);
    }
  }
  return tags.sort((a, b) => a.from - b.from);
}

export function toPastQuestion(r: PastQuestionRow, topics: Map<string, { name: string }>): PastQuestion {
  return {
    id: r.id,
    text: r.body,
    nodeId: r.module_id ?? r.subject_id,
    topic: (r.topic_id && topics.get(r.topic_id)?.name) || '',
    year: r.year,
    exam: r.exam === 'series' ? 'Series' : 'University',
    marks: r.marks ?? 0,
    institutionId: r.source_college_id ?? '',
    paperId: r.file_id ?? undefined,
    page: r.page_no ?? undefined,
  };
}

export function toKnowledge(r: KeptAnswerRow): KnowledgeEntry {
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    nodeId: r.subject_id ?? '',
    institutionId: r.college_id,
    authorId: r.author_id ?? '',
    citations: [],
    scope: SCOPE_OF[r.share_level] ?? 'private',
    at: r.created_at,
    usedBy: 0,
    licence: r.licence === 'cc-by-sa-4.0' ? 'CC BY-SA 4.0' : 'CC BY 4.0',
    ...(r.class_id ? { classId: r.class_id } : {}),
  };
}

export const toMessage = (r: ClassMessageRow): Message => ({
  id: r.id, channelId: r.class_id, authorId: r.author_id ?? '', body: r.body, at: r.created_at, source: { kind: 'native' },
});

// ---------- Timetable ----------

/** `slots` holds only the room-based ones; subjects are described by the syllabus. */
/** Slot id for an entry with no subject (a lab, a MOOC hour): its room text is all the schema keeps. */
export const roomSlot = (room: string) => `room:${room}`;
const isLabRoom = (room: string) => /\blab\b/i.test(room);

/**
 * Class timetable rows to the period grid the screens draw.
 * Periods are the shortest distinct (start, end) pairs; a longer entry (a two-hour lab) fills every
 * period it covers, so it merges back into one tall cell on screen.
 */
export function toTimetable(
  rows: TimetableRow[],
  meta: { classLabel: string },
): { tt: ClassTimetable; slots: Record<ID, SlotInfo> } {
  const pairs = [...new Map(rows.map((r) => [`${hhmm(r.starts_at)}-${hhmm(r.ends_at)}`, [toMin(r.starts_at), toMin(r.ends_at)] as const])).values()];
  const base = pairs
    .filter(([s, e]) => !pairs.some(([s2, e2]) => (s2 !== s || e2 !== e) && s2 >= s && e2 <= e))
    .sort((a, b) => a[0] - b[0]);
  const periods = base.map(([s, e]) => ({ start: fromMin(s), end: fromMin(e) }));
  const days = [...new Set(rows.map((r) => fromDbDay(r.weekday)))].sort((a, b) => a - b);
  const grid: ClassTimetable['grid'] = {};
  const slots: Record<ID, SlotInfo> = {};
  for (const d of days) grid[d] = periods.map(() => null);
  for (const r of rows) {
    const id = r.subject_id ?? (r.room ? roomSlot(r.room) : null);
    if (!r.subject_id && r.room) slots[id!] = { code: r.room, name: r.room, lab: isLabRoom(r.room) };
    const d = fromDbDay(r.weekday);
    const s = toMin(r.starts_at);
    const e = toMin(r.ends_at);
    base.forEach(([ps, pe], i) => {
      if (ps >= s && pe <= e) grid[d]![i] = id;
    });
  }
  const latest = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return {
    tt: { classLabel: meta.classLabel, setBy: latest?.set_by ?? '', updated: latest?.created_at ?? new Date(0).toISOString(), days, periods, grid },
    slots,
  };
}

/**
 * One entry row per period cell, merging consecutive periods that hold the same slot into one entry. A free period
 * is a row too (no subject, no room), one per period and never merged: the server keeps no other record of the
 * days and bell times, so without it a week that was just set up, or a free period, would vanish on the next read.
 */
export function timetableToRows(tt: ClassTimetable): { weekday: number; starts_at: string; ends_at: string; subject_id: string | null; room: string | null }[] {
  const out: { weekday: number; starts_at: string; ends_at: string; subject_id: string | null; room: string | null }[] = [];
  for (const d of tt.days) {
    const row = tt.grid[d] ?? [];
    let i = 0;
    while (i < row.length) {
      const id = row[i];
      if (!id) {
        out.push({ weekday: toDbDay(d), starts_at: tt.periods[i].start, ends_at: tt.periods[i].end, subject_id: null, room: null });
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < row.length && row[j + 1] === id && tt.periods[j + 1].start === tt.periods[j].end) j++;
      out.push({
        weekday: toDbDay(d),
        starts_at: tt.periods[i].start,
        ends_at: tt.periods[j].end,
        subject_id: id.startsWith('room:') ? null : id,
        room: id.startsWith('room:') ? id.slice(5) : null,
      });
      i = j + 1;
    }
  }
  return out;
}

// ---------- Study blocks and sessions ----------
// study_blocks and study_sessions hold subject_id and topic_id but no module_id. The app tracks the
// module, so a block keeps it in `note` as "module:<id>"; a session stores only the subject.

const MODULE_NOTE = 'module:';

export function toStudyBlock(r: StudyBlockRow): StudyBlock {
  const nodeId = r.note?.startsWith(MODULE_NOTE) ? r.note.slice(MODULE_NOTE.length) : r.subject_id ?? undefined;
  return {
    id: r.id,
    day: fromDbDay(r.weekday),
    start: hhmm(r.starts_at),
    minutes: toMin(r.ends_at) - toMin(r.starts_at),
    nodeId,
  };
}

/** `subjectOf` maps a module id to its subject id (or returns a subject id unchanged). */
export function studyBlockInsert(b: Omit<StudyBlock, 'id'>, userId: string, subjectOf: (id: ID) => ID | undefined) {
  const end = toMin(b.start) + b.minutes;
  return {
    user_id: userId,
    weekday: toDbDay(b.day),
    starts_at: b.start,
    // A block cannot cross midnight in the schema (ends_at > starts_at), so clamp it.
    ends_at: fromMin(Math.min(end, 24 * 60 - 1)),
    subject_id: b.nodeId ? subjectOf(b.nodeId) ?? null : null,
    note: b.nodeId ? `${MODULE_NOTE}${b.nodeId}` : null,
  };
}

/** The schema keeps when a session was logged, not when it began; the start is that minus its length. */
export function toStudySession(r: StudySessionRow): StudySession {
  const end = new Date(r.created_at).getTime();
  return {
    start: new Date(end - r.minutes * 60000).toISOString(),
    minutes: r.minutes,
    nodeId: r.subject_id ?? undefined,
    kind: r.kind === 'practise' ? 'practice' : 'read',
  };
}

export function studySessionInsert(s: StudySession, userId: string, subjectOf: (id: ID) => ID | undefined) {
  return {
    user_id: userId,
    kind: s.kind === 'practice' ? 'practise' : 'read',
    minutes: Math.min(720, Math.max(1, Math.round(s.minutes))),
    subject_id: s.nodeId ? subjectOf(s.nodeId) ?? null : null,
  };
}

// ---------- Legal ----------

const REASON_IDS = new Set<string>(REASONS.map((r) => r.id));

/**
 * A takedown row to the app's shape. The table keeps one free-text `reason` and one `target_description`;
 * the app's reason id, link and details are packed into them by `takedownInsert` and read back here.
 */
export function toTakedown(r: TakedownRow): Takedown {
  const [head, ...rest] = (r.reason ?? '').split('\n');
  const reason = (REASON_IDS.has(head) ? head : 'other') as ReasonId;
  const link = r.file_id ? `/notes/${r.file_id}` : undefined;
  return {
    id: r.id,
    target: r.target_description ?? '',
    link,
    reason,
    details: REASON_IDS.has(head) ? rest.join('\n') : r.reason ?? '',
    contact: r.requester_email ?? '',
    receivedAt: r.created_at,
    acknowledgedAt: r.acknowledged_at ?? undefined,
    hiddenAt: r.hidden_at ?? undefined,
    resolvedAt: r.resolved_at ?? undefined,
  };
}

export function takedownInsert(
  t: { target: string; reason: ReasonId; details: string; contact: string; link?: string },
  userId: string,
  displayName: string,
) {
  // A link like /notes/<uuid>?page=5 carries the file id; the column is a uuid foreign key.
  const m = t.link?.match(/\/notes\/([0-9a-f-]{36})/i);
  return {
    requester_id: userId,
    requester_name: displayName || 'Student',
    requester_email: t.contact,
    file_id: m ? m[1] : null,
    target_description: t.target,
    reason: `${t.reason}\n${t.details}`.trimEnd(),
  };
}

export function toConsent(rows: ConsentRow[]): Consent | null {
  const terms = rows.filter((r) => r.kind === 'terms').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!terms || !terms.granted || !terms.terms_version) return null;
  const age = rows.filter((r) => r.kind === 'age_18').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  // Without a granted 18+ answer there is no valid consent: the gate asks again.
  if (!age || !age.granted) return null;
  const adult: AgeAnswer = 'adult';
  return { version: terms.terms_version, acceptedAt: terms.created_at, age: adult };
}

export function consentInserts(version: string, age: AgeAnswer, userId: string) {
  return [
    { user_id: userId, kind: 'terms', terms_version: version, granted: true },
    { user_id: userId, kind: 'age_18', granted: age === 'adult' },
  ];
}

/** The latest answer per optional consent, from `my_optional_consents()`. A kind with no row is off. */
export function toOptionalConsents(rows: { kind: string; granted: boolean }[]): OptionalConsents {
  const on = (k: string) => rows.some((r) => r.kind === k && r.granted === true);
  return { personalise: on('personalise'), class_stats: on('class_stats') };
}

/** `my_upload_usage()` returns bigint columns, which arrive as strings. */
export function toUsage(r: { used_bytes: number | string; quota_bytes: number | string; files: number | string } | undefined) {
  if (!r) return null;
  const n = (x: number | string) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  return { usedBytes: n(r.used_bytes), quotaBytes: n(r.quota_bytes), files: n(r.files) };
}

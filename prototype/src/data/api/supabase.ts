/**
 * Supabase adapter: the Api interface against the real schema (supabase/migrations).
 * Takes the client as an argument so tests can pass a recording fake. RLS does the access control;
 * the explicit filters here only choose which of the rows a person may see to ask for.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ID, Progress, Resource, StudyBlock } from '../types';
import { schemeFromLabel } from '../scheme';
import {
  consentInserts, placementsToTags, toOptionalConsents, toUsage, studyBlockInsert, studySessionInsert, takedownInsert, timetableToRows, toConsent,
  studyable, toMessage, toModuleRows, toNodes, toSubjectRows, toTerm, toTopicRows, toPastQuestion, toResource, toStudyBlock, toStudySession, toTakedown, toTimetable,
  type ClassMessageRow, type ConsentRow, type CurriculumCourseRow, type GroupRow, type NodeRow, type FileRow, type PastQuestionRow,
  type PlacementRow, type StudyBlockRow, type StudySessionRow, type TakedownRow, type TimetableRow,
} from './mappers';
import { normalizeCode } from '../../features/auth/onboarding';
import { classLabelOf, stageName, stageWord, termWordOf } from '../../features/auth/classStart';
import { emptyWeek } from '../../features/classroom/week-setup';
import { peekMissing, toClassPreview } from './peek';
import { lazyChat } from './lazy-chat';
import { createNoticesApi, toItem, type ItemRow } from './notices';
import { CALENDAR_ROW } from '../../ingest/layers';
import { createFilesApi } from './supabase-files';
import { lazyMod } from './lazy-mod';
import { lazyQuestions } from './lazy-questions';
import type { Api, ClassStage, Classmate, Confirmer, GroupInvite, NoteFile, NotesData, Report, ServerHit, SlotInfo, Syllabus, Topic } from './types';

interface ConfirmerRow { display_name: string; counts: boolean; new_member: boolean }
interface InviteRow { conversation_id: string; group_name: string; invited_by_name: string; created_at: string }
export const toConfirmer = (r: ConfirmerRow): Confirmer => ({ name: r.display_name, counts: r.counts, newMember: r.new_member });
export const toInvite = (r: InviteRow): GroupInvite => ({ id: r.conversation_id, groupName: r.group_name, invitedBy: r.invited_by_name, at: r.created_at });

export class NotSignedIn extends Error {
  constructor() {
    super('Sign in to see this.');
    this.name = 'NotSignedIn';
  }
}

interface Ctx {
  userId: string;
  role: 'student' | 'rep' | 'faculty' | 'none';
  classId: string;
  collegeId: string;
  collegeShort: string;
  universityId?: string;
  programId: string;
  classLabel: string;
  semester: number;
}

interface Loaded {
  syllabus: Syllabus;
  /** The curriculum the syllabus came from; picks are recorded against it. */
  curriculumId?: string;
  subjectOfNode: Map<ID, ID>;
  topics: Map<ID, { name: string; moduleId: ID }>;
}

// Files are read through public.files_shown (migration 20261214001320): the same rows as public.files under RLS, with
// uploader_id null unless this person may know who shared the file. The base table's uploader_id is not readable.
const FILES = 'files_shown';
const FILE_COLS = 'id,uploader_id,class_id,college_id,subject_id,title,kind,share_level,page_count,created_at';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PQ_COLS = 'id,subject_id,module_id,topic_id,year,exam,marks,body,source_college_id,file_id,page_no';
const TT_COLS = 'id,weekday,starts_at,ends_at,subject_id,room,set_by,created_at';
const ITEM_COLS = 'id,class_id,kind,title,subject_id,due,all_day,date_state,seen_via,flag_count,created_at,created_by';
const IN_CHUNK = 100;
/** Sessions older than this are not fetched; the heatmap shows four weeks. */
const SESSION_DAYS = 35;
/** How often a watched timetable is checked for a classmate's edit while the tab is visible. */
export const TIMETABLE_POLL_MS = 60_000;
/**
 * Screens that open together ask for the same notes list, so they share one read: for this long while it runs (short,
 * so leaving a stuck screen and coming back asks again), and this long once it has arrived.
 */
const LIST_RUN_MS = 1_000;
const LIST_KEEP_MS = 2_000;
const ORDERS = ['dmy', 'mdy', 'ymd'] as const;
const asOrder = (x: unknown) => ORDERS.find((o) => o === x);
const one = <T,>(x: T | T[] | null | undefined): T | undefined => (Array.isArray(x) ? x[0] : (x ?? undefined));

/** Throws the database's error with its message, so a screen can show it and offer a retry. */
function must<T = unknown>(res: { data: unknown; error: { message: string; code?: string } | null }): T {
  if (res.error) throw Object.assign(new Error(res.error.message), { code: res.error.code });
  return (res.data ?? []) as T;
}

/** The function is not in the schema cache yet (its migration is not applied). */
const notThere = (e: { code?: string; status?: number }) => e.code === 'PGRST202' || e.code === '42883' || e.status === 404;

const chunks = <T>(xs: T[], n = IN_CHUNK) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export function createSupabaseApi(client: SupabaseClient): Api {
  const listeners = new Map<Topic, Set<() => void>>();
  let chatTimer: number | undefined;
  // The week as one read, shared by the page and its sidebar while it is on its way. Any change to it starts a new one.
  let week: ReturnType<Api['timetable']['get']> | undefined;
  const notify = (t: Topic) => {
    if (t === 'timetable') week = undefined;
    listeners.get(t)?.forEach((cb) => cb());
  };

  // Classmates edit the timetable too, and nothing pushes their edits here. While anything watches the timetable, its
  // row ids are read once a minute while the tab is visible, and again when it becomes visible. A write replaces the
  // rows it changes (new ids), so a different list means someone changed the week: every watcher is told once.
  let ttPrint: string | undefined;
  let ttStop: (() => void) | undefined;
  async function checkTimetable() {
    if (typeof document !== 'undefined' && document.hidden) return;
    try {
      const c = await ctx();
      const rows = must<{ id: string }[]>(await client.from('timetable_entries').select('id').eq('class_id', c.classId));
      const print = rows.map((r) => r.id).sort().join();
      const was = ttPrint;
      ttPrint = print;
      if (was !== undefined && was !== print) notify('timetable');
    } catch {
      // Offline or signed out: try again at the next tick.
    }
  }
  function watchTimetable(): () => void {
    // Only a page watches: no document (a server render, a test) means nothing to keep fresh.
    if (typeof document === 'undefined') return () => {};
    const tick = setInterval(() => void checkTimetable(), TIMETABLE_POLL_MS);
    const onVisible = () => !document.hidden && void checkTimetable();
    document.addEventListener('visibilitychange', onVisible);
    void checkTimetable();
    return () => {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
      ttPrint = undefined;
    };
  }

  let ctxCache: { userId: string; value: Promise<Ctx> } | undefined;
  let loadedCache: { classId: string; value: Promise<Loaded> } | undefined;

  async function ctx(): Promise<Ctx> {
    const { data } = await client.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) throw new NotSignedIn();
    if (ctxCache?.userId !== userId) {
      const value = (async () => {
        const rows = must<
          {
            role: Ctx['role'];
            class: { id: string; college_id: string; program_id: string; semester: number; division: string; program: { code: string }; college: { short: string; university_id?: string } };
          }[]
        >(
          await client
            .from('class_members')
            .select('role, class:classes(id, college_id, program_id, semester, division, program:programs(code), college:colleges(short, university_id))')
            .eq('user_id', userId)
            .limit(1),
        );
        const m = rows[0];
        if (!m) throw Object.assign(new Error('Join your class to see this.'), { name: 'NoClass' });
        const c = m.class;
        // The curriculum's own word for a stage names it ("Semester 5", "Year 2"). Unread or unnamed: programme and
        // division only, never a guessed stage code.
        const cur = await client.from('curricula').select('label_pack').eq('program_id', c.program_id).eq('status', 'published')
          .order('effective_from', { ascending: false, nullsFirst: false }).limit(1);
        const word = cur.error ? undefined : termWordOf((cur.data?.[0] as { label_pack?: unknown } | undefined)?.label_pack);
        return {
          userId, role: m.role, classId: c.id, collegeId: c.college_id, collegeShort: c.college.short, universityId: c.college.university_id, programId: c.program_id,
          semester: c.semester, classLabel: classLabelOf({ word, stage: c.semester, programme: c.program.code, division: c.division }),
        };
      })();
      value.catch(() => {
        if (ctxCache?.value === value) ctxCache = undefined;
      });
      ctxCache = { userId, value };
    }
    return ctxCache.value;
  }

  /**
   * Each file's scheme (issue #12), read from public.files: files_shown does not carry the column, and a column the
   * view lacks would fail the whole list. A read that fails leaves every scheme unknown, and unknown is always shown.
   */
  async function schemesOf(ids: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    for (const part of chunks(ids)) {
      const { data, error } = await client.from('files').select('id,scheme').in('id', part);
      if (error) return out;
      for (const r of (data ?? []) as { id: string; scheme: string | null }[]) if (r.scheme) out.set(r.id, r.scheme);
    }
    return out;
  }
  const withScheme = (r: Resource, schemes: Map<string, string>): Resource => (schemes.has(r.id) ? { ...r, scheme: schemes.get(r.id) } : r);

  async function loaded(report?: Report): Promise<Loaded> {
    const c = await ctx();
    if (loadedCache?.classId !== c.classId) {
      const value = (async () => {
        report?.(0, 3, 'Reading your subjects');
        // The class's program points at its newest published curriculum (see supabase/README.md).
        // Every published curriculum of the programme, newest first: the first is the class's, the others name the
        // schemes an uploader may say a file was written for.
        const cur = must<{ id: string; version_label?: string | null }[]>(
          await client.from('curricula').select('id,version_label').eq('program_id', c.programId).eq('status', 'published').order('effective_from', { ascending: false, nullsFirst: false }),
        );
        const curId = cur[0]?.id;
        const scheme = schemeFromLabel(cur[0]?.version_label);
        const schemes = [...new Set(cur.map((x) => schemeFromLabel(x.version_label)).filter((x): x is string => !!x))];
        const [placed, groups, picks] = curId
          ? await Promise.all([
              client.from('curriculum_courses').select('stage, required, group_id, course:courses(id,code,short_code,title,credits,category)').eq('curriculum_id', curId).then((r) => must<CurriculumCourseRow[]>(r)),
              // Pick-one baskets of this stage, and what this student picked (enrolments are readable by their owner only).
              client.from('requirement_groups').select('id,name,n,stage').eq('curriculum_id', curId).eq('stage', c.semester).then((r) => must<GroupRow[]>(r)),
              client.from('enrolments').select('course_id').eq('user_id', c.userId).eq('curriculum_id', curId).then((r) => must<{ course_id: string | null }[]>(r)),
            ])
          : [[], [], []];
        const subjects = toSubjectRows(placed.filter((p) => studyable(p.course.category)));
        const term = toTerm(placed, groups, picks.map((p) => p.course_id ?? ''), c.semester);
        report?.(1, 3, 'Reading modules');
        const ids = subjects.map((s) => s.id);
        const modules: ReturnType<typeof toModuleRows> = [];
        for (const part of chunks(ids)) {
          modules.push(...toModuleRows(must<NodeRow[]>(await client.from('syllabus_nodes').select('id,course_id,parent_id,ordinal,title').in('course_id', part).is('parent_id', null).is('archived_at', null).order('ordinal'))));
        }
        report?.(2, 3, 'Reading topics');
        // Topic names are needed for this semester only; other topics are fetched when a file refers to them.
        const stage = new Set(subjects.filter((s) => s.semester === c.semester).map((s) => s.id));
        const myModules = modules.filter((m) => stage.has(m.subject_id)).map((m) => m.id);
        const topics: ReturnType<typeof toTopicRows> = [];
        for (const part of chunks(myModules)) {
          topics.push(...toTopicRows(must<NodeRow[]>(await client.from('syllabus_nodes').select('id,course_id,parent_id,ordinal,title').in('parent_id', part).is('archived_at', null))));
        }
        report?.(3, 3, 'Done');
        const nodes = toNodes(subjects, modules, topics, term.electiveOf);
        const subjectOfNode = new Map<ID, ID>();
        for (const m of modules) subjectOfNode.set(m.id, m.subject_id);
        for (const s of subjects) subjectOfNode.set(s.id, s.id);
        return {
          syllabus: {
            nodes,
            subjectIds: subjects.filter((s) => term.mine.has(s.id)).map((s) => s.id),
            examPortion: [],
            ...(term.electives.length ? { electives: term.electives } : {}),
            ...(term.otherCourses.length ? { otherCourses: term.otherCourses } : {}),
            ...(scheme ? { scheme } : {}),
            ...(schemes.length ? { schemes } : {}),
          },
          subjectOfNode,
          topics: new Map(topics.map((t) => [t.id, { name: t.name, moduleId: t.module_id }])),
          curriculumId: curId,
        };
      })();
      value.catch(() => {
        if (loadedCache?.value === value) loadedCache = undefined;
      });
      loadedCache = { classId: c.classId, value };
    }
    return loadedCache.value;
  }

  /** Topic rows a file refers to that the syllabus did not already hold. */
  async function ensureTopics(l: Loaded, ids: string[]) {
    const missing = [...new Set(ids)].filter((id) => !l.topics.has(id));
    for (const part of chunks(missing)) {
      for (const t of toTopicRows(must<NodeRow[]>(await client.from('syllabus_nodes').select('id,course_id,parent_id,ordinal,title').in('id', part)))) {
        l.topics.set(t.id, { name: t.name, moduleId: t.module_id });
      }
    }
  }

  async function names(ids: string[]): Promise<Record<ID, string>> {
    const out: Record<ID, string> = {};
    for (const part of chunks([...new Set(ids.filter(Boolean))])) {
      for (const p of must<{ id: string; display_name: string }[]>(await client.from('profiles').select('id,display_name').in('id', part))) {
        if (p.display_name) out[p.id] = p.display_name;
      }
    }
    return out;
  }

  async function placements(l: Loaded, fileIds: string[]): Promise<Map<string, PlacementRow[]>> {
    const byFile = new Map<string, PlacementRow[]>();
    for (const part of chunks(fileIds)) {
      const rows = must<PlacementRow[]>(await client.from('page_placements').select('file_id,page_no,topic_id,confidence,source,created_at').in('file_id', part).limit(5000));
      await ensureTopics(l, rows.map((r) => r.topic_id));
      for (const r of rows) byFile.set(r.file_id, [...(byFile.get(r.file_id) ?? []), r]);
    }
    return byFile;
  }

  // Keyed by person and class as well as circle: nobody is handed a list that was read for someone else.
  const lists = new Map<string, { value: Promise<NotesData>; until: number; reports: Set<Report>; last?: Parameters<Report> }>();
  /** Wraps a write that changes a file or its pages: whoever reads the list during or after it gets a new read. */
  const thenReread = <A extends unknown[], R>(write: (...a: A) => Promise<R>) => (...a: A): Promise<R> => (lists.clear(), write(...a).finally(() => lists.clear()));

  async function readList(c: Ctx, circle: Parameters<Api['notes']['list']>[0], report: Report): Promise<NotesData> {
    // 'queued' and 'failed' rows are uploads that never finished; only the uploader's own device shows them.
    let q = client.from(FILES).select(FILE_COLS).is('taken_down_at', null).in('status', ['uploaded', 'ready']);
    if (circle === 'class') q = q.eq('class_id', c.classId);
    else if (circle === 'college') q = q.eq('college_id', c.collegeId);
    // The files do not depend on the syllabus, so the two are asked for together.
    const [l, rows] = await Promise.all([
      loaded().then((x) => (report(0, 4, 'Opening your files'), x)),
      q.order('created_at', { ascending: false }).then((r) => must<FileRow[]>(r)),
    ]);
    report(1, 4, 'Reading where each page goes');
    const ids = rows.map((r) => r.id);
    const [byFile, people, colleges, schemes] = await Promise.all([
      placements(l, ids).then((x) => (report(2, 4, 'Finding who shared them'), x)),
      names(rows.map((r) => r.uploader_id ?? '')),
      client.from('colleges').select('id,short').then((r) => must<{ id: string; short: string }[]>(r)),
      schemesOf(ids),
    ]);
    report(3, 4, 'Putting it together');
    const files: NoteFile[] = rows.map((r) => ({ file: withScheme(toResource(r), schemes), tags: placementsToTags(byFile.get(r.id) ?? [], l.topics) }));
    report(4, 4, 'Done');
    return { files, colleges: Object.fromEntries(colleges.map((x) => [x.id, x.short])), people, homeCollege: c.collegeId, arrivals: null };
  }

  const subjectOf = (l: Loaded) => (id: ID) => l.subjectOfNode.get(id);
  const noticeRpc = createNoticesApi(client);
  const filesApi = createFilesApi({ client, ctx, syllabus: async () => (await loaded()).syllabus });

  async function currentTimetable() {
    const c = await ctx();
    const l = await loaded();
    const rows = must<TimetableRow[]>(await client.from('timetable_entries').select(TT_COLS).eq('class_id', c.classId));
    return { c, l, rows, ...toTimetable(rows, { classLabel: c.classLabel }) };
  }

  /**
   * Writes the whole class week in one server transaction (replace_timetable): only the rows that changed are
   * touched, so a tap costs one or two history rows, and two people editing at once never leave a half-written week.
   * `ifEmpty`: only when the class has no timetable yet (Set up the week), so a second person setting up at the same
   * moment is told instead of overwriting the first. Until that migration is applied, the old way still works.
   */
  async function replaceTimetable(next: ReturnType<typeof toTimetable>['tt'], oldIds: string[], ifEmpty = false) {
    const c = await ctx();
    const rows = timetableToRows(next);
    const { error } = await client.rpc('replace_timetable', { p_class: c.classId, p_rows: rows, p_if_empty: ifEmpty });
    if (error && !notThere(error)) {
      if (error.code === 'PH0TT') throw new Error('Someone in your class has just set the week. Open the timetable again to see it.');
      throw Object.assign(new Error(error.message), { code: error.code });
    }
    if (error) {
      const own = rows.map((r) => ({ ...r, class_id: c.classId, set_by: c.userId }));
      // Insert first, delete the old rows after: a failure part way leaves duplicates, never an empty week.
      if (own.length) must(await client.from('timetable_entries').insert(own));
      if (oldIds.length) must(await client.from('timetable_entries').delete().in('id', oldIds));
    }
    // Our own write already tells the watchers; the next check takes the new rows as its starting point.
    ttPrint = undefined;
    notify('timetable');
  }

  async function readWeek(): ReturnType<Api['timetable']['get']> {
    const { c, l, rows, tt, slots } = await currentTimetable();
    const all: Record<ID, SlotInfo> = {};
    const order: ID[] = [];
    for (const id of l.syllabus.subjectIds) {
      const n = l.syllabus.nodes.find((x) => x.id === id)!;
      all[id] = { code: n.code ?? n.name, name: n.name, lab: false, subjectId: id };
      order.push(id);
    }
    for (const [id, info] of Object.entries(slots)) {
      all[id] = info;
      order.push(id);
    }
    // A subject from another semester can still sit in the grid; describe it too.
    for (const r of rows) {
      if (r.subject_id && !all[r.subject_id]) {
        const n = l.syllabus.nodes.find((x) => x.id === r.subject_id);
        if (n) all[r.subject_id] = { code: n.code ?? n.name, name: n.name, lab: false, subjectId: n.id };
      }
    }
    const setByName = tt.setBy ? (await names([tt.setBy]))[tt.setBy] : undefined;
    return { tt, slots: all, slotOrder: order, edited: false, collegeShort: c.collegeShort, setByName, editableBy: c.role === 'none' ? 'none' : 'member' };
  }

  return {
    backend: 'supabase',
    subscribe(topic, cb) {
      const set = listeners.get(topic) ?? new Set();
      set.add(cb);
      listeners.set(topic, set);
      // Chat has no push yet: while any screen is watching it, one timer asks again for all of them every 8 seconds.
      if (topic === 'chat') chatTimer ??= window.setInterval(() => !document.hidden && notify('chat'), 8000);
      if (topic === 'timetable') ttStop ??= watchTimetable();
      return () => {
        set.delete(cb);
        if (topic === 'chat' && set.size === 0) {
          window.clearInterval(chatTimer);
          chatTimer = undefined;
        }
        if (topic === 'timetable' && set.size === 0) {
          ttStop?.();
          ttStop = undefined;
        }
      };
    },
    mod: lazyMod(() => import('./supabase-mod').then((m) => m.createSupabaseMod(client))),
    chat: lazyChat(() =>
      import('./supabase-chat').then((m) =>
        m.createSupabaseChat(client, async () => {
          const c = await ctx();
          return { userId: c.userId, classId: c.classId };
        }, () => notify('chat')),
      ),
    ),
    questions: lazyQuestions(() =>
      import('./supabase-questions').then((m) =>
        m.createSupabaseQuestions(client, ctx, async () => {
          const { nodes, subjectIds } = (await loaded()).syllabus;
          return nodes.filter((n) => subjectIds.includes(n.id)).map((n) => n.code ?? '');
        }),
      ),
    ),

    async peekClass(code) {
      const { data, error } = await client.rpc('peek_class', { p_code: normalizeCode(code) });
      if (error) {
        if (error.code === 'P0002') return null;
        if (peekMissing(error)) throw new Error('Class preview is not available yet. You can still join with the code once you sign in.');
        throw Object.assign(new Error(error.message), { code: error.code });
      }
      return toClassPreview(data);
    },

    async syllabus(report) {
      return (await loaded(report)).syllabus;
    },

    async classInfo() {
      const c = await ctx().catch((e: Error) => {
        if (e.name === 'NoClass') return undefined;
        throw e;
      });
      if (!c) return null;
      // The college's zone and date order (its university's when it has none), and the curriculum's word for a stage.
      // Either read may fail on its own; the class name and college from membership still come back.
      type Region = { timezone: string | null; date_order: string | null };
      const [col, cur] = await Promise.all([
        client.from('colleges').select('timezone,date_order,universities(timezone,date_order)').eq('id', c.collegeId).limit(1),
        client.from('curricula').select('label_pack').eq('program_id', c.programId).eq('status', 'published')
          .order('effective_from', { ascending: false, nullsFirst: false }).limit(1),
      ]);
      const r = col.error ? undefined : (col.data?.[0] as (Region & { universities?: Region | Region[] | null }) | undefined);
      const u = one(r?.universities);
      const pack = cur.error ? undefined : (cur.data?.[0] as { label_pack?: unknown } | undefined)?.label_pack;
      const timezone = r?.timezone || u?.timezone || undefined;
      const dateOrder = asOrder(r?.date_order) ?? asOrder(u?.date_order);
      return {
        classId: c.classId, label: c.classLabel, collegeShort: c.collegeShort,
        termLabel: c.semester ? stageName(stageWord(pack), c.semester) : '',
        ...(timezone ? { timezone } : {}), ...(dateOrder ? { dateOrder } : {}),
      };
    },

    async chooseElectives(groupId, optionIds) {
      const c = await ctx();
      const l = await loaded();
      const group = l.syllabus.electives?.find((g) => g.id === groupId);
      if (!group || !l.curriculumId) throw new Error('That choice is not open for your class.');
      const pick = [...new Set(optionIds)].filter((id) => group.options.some((o) => o.id === id));
      if (pick.length > group.pick) throw new Error(`Choose at most ${group.pick}.`);
      // Replace: drop this basket's earlier picks, then record the new ones. RLS limits both to the student's own rows.
      must(await client.from('enrolments').delete().eq('user_id', c.userId).eq('curriculum_id', l.curriculumId).in('course_id', group.options.map((o) => o.id)));
      if (pick.length) {
        must(await client.from('enrolments').insert(pick.map((course_id) => ({ user_id: c.userId, curriculum_id: l.curriculumId, course_id, stage: c.semester }))));
      }
      loadedCache = undefined;
      notify('syllabus');
    },

    stage: {
      async get(): Promise<ClassStage | null> {
        const c = await ctx();
        const [cls, cur, moved] = await Promise.all([
          client.from('classes').select('created_at').eq('id', c.classId).limit(1),
          client.from('curricula').select('id,label_pack').eq('program_id', c.programId).eq('status', 'published').order('effective_from', { ascending: false, nullsFirst: false }).limit(1),
          // The move log (migration 20261217000100). Not there yet: the class counts from the day it was made.
          client.from('class_stage_changes').select('changed_at').eq('class_id', c.classId).order('changed_at', { ascending: false }).limit(1),
        ]);
        const since = (!moved.error && (moved.data as { changed_at: string }[] | null)?.[0]?.changed_at) || (cls.data as { created_at?: string }[] | null)?.[0]?.created_at;
        if (!since) return null;
        const row = (cur.data as { id: string; label_pack?: { stage?: unknown } | null }[] | null)?.[0];
        const w = row?.label_pack?.stage;
        let count: number | undefined;
        if (row) {
          const st = await client.from('curriculum_courses').select('stage').eq('curriculum_id', row.id).order('stage', { ascending: false, nullsFirst: false }).limit(1);
          const n = (st.data as { stage: number | null }[] | null)?.[0]?.stage;
          if (typeof n === 'number' && n > 0) count = n;
        }
        return { classId: c.classId, stage: c.semester, count, word: typeof w === 'string' && w.trim() ? w.trim().slice(0, 24) : 'Stage', since };
      },
      async advance(to) {
        const c = await ctx();
        const { error } = await client.rpc('advance_stage', { p_class: c.classId, p_to: to });
        if (error) {
          if (notThere(error)) throw new Error('Moving the class is not switched on yet. Try again later.');
          throw Object.assign(new Error(error.message), { code: error.code });
        }
        // The class, its label and its subjects are all read again.
        ctxCache = undefined;
        loadedCache = undefined;
        notify('syllabus');
        notify('timetable');
      },
    },

    notes: {
      async list(circle, report): Promise<NotesData> {
        const c = await ctx();
        const key = `${c.userId}/${c.classId}/${circle}`;
        const have = lists.get(key);
        if (have && have.until > Date.now()) {
          if (report) {
            have.reports.add(report);
            if (have.last) report(...have.last);
          }
          return have.value;
        }
        const reports = new Set(report ? [report] : []);
        const value = readList(c, circle, (...step) => {
          entry.last = step;
          reports.forEach((tell) => tell(...step));
        });
        const entry: NonNullable<typeof have> = { value, until: Date.now() + LIST_RUN_MS, reports };
        lists.set(key, entry);
        value.then(
          () => (entry.until = Date.now() + LIST_KEEP_MS),
          () => (entry.until = 0),
        );
        return value;
      },
      async get(fileId) {
        const l = await loaded();
        const rows = must<FileRow[]>(await client.from(FILES).select(FILE_COLS).eq('id', fileId).limit(1));
        if (!rows[0]) return undefined;
        const byFile = await placements(l, [fileId]);
        const uploader = rows[0].uploader_id ? (await names([rows[0].uploader_id]))[rows[0].uploader_id] : undefined;
        return { data: { file: toResource(rows[0]), tags: placementsToTags(byFile.get(fileId) ?? [], l.topics) }, uploader };
      },
      async removed(fileId) {
        const { data, error } = await client.rpc('file_removed', { p_file: fileId });
        // An older server without the function: say nothing rather than guess.
        if (error) return false;
        return data === true;
      },
    },

    pastQuestions: {
      async list({ nodeId, topic }) {
        const l = await loaded();
        let topicId: string | undefined;
        if (topic) {
          const hit = [...l.topics].find(([, t]) => t.name === topic && (!nodeId || t.moduleId === nodeId));
          if (!hit) return [];
          topicId = hit[0];
        }
        let q = client.from('past_questions').select(PQ_COLS);
        if (nodeId) q = l.syllabus.nodes.find((n) => n.id === nodeId)?.kind === 'subject' ? q.eq('subject_id', nodeId) : q.eq('module_id', nodeId);
        else {
          // RLS shows every paper on the syllabus, all stages. The class's lists, counts and "asked in" lines are about
          // the subjects it studies now, so a call with no node asks only for those.
          const mine = l.syllabus.subjectIds;
          if (!mine.length) return [];
          q = q.in('subject_id', mine);
        }
        if (topicId) q = q.eq('topic_id', topicId);
        const rows = must<PastQuestionRow[]>(await q.order('year', { ascending: false }));
        await ensureTopics(l, rows.map((r) => r.topic_id ?? ''));
        return rows.map((r) => toPastQuestion(r, l.topics));
      },
    },

    // Kept answers stay out of a real class until there is a way to write one (audit #42). The table has no write
    // path, so any row in it would show "used by 0", a blank author and a /k link that goes nowhere. Every entry
    // point (margin, Ask, search, the kept sheet) reads from here or from search below, so both answer nothing.
    keptAnswers: {
      async list() {
        return [];
      },
    },

    notices: {
      async confirmers(itemId) {
        const { data, error } = await client.rpc('item_confirmers', { p_item: itemId });
        if (error) throw Object.assign(new Error(error.message), { code: error.code });
        return ((data ?? []) as ConfirmerRow[]).map(toConfirmer);
      },
      async list() {
        const c = await ctx();
        // The class's items, and the college- or syllabus-wide ones RLS lets this person see (confirmed, or their own).
        // Two reads, so a long college calendar cannot push the class's own notices past the limit. Hidden and taken
        // back items, and other circles', are left out here too: RLS shows a moderator every one of them.
        const newest = (cols: string) => client.from('class_items').select(cols).is('hidden_at', null).is('retracted_at', null);
        type Res = { data: unknown; error: { message: string; code?: string } | null };
        const circles = [`and(layer.eq.college,college_id.eq.${c.collegeId})`, ...(c.universityId ? [`and(layer.eq.ktu,university_id.eq.${c.universityId})`] : [])];
        let [own, wide]: [Res, Res] = await Promise.all([
          newest(`${ITEM_COLS},layer`).eq('class_id', c.classId).eq('layer', 'class').order('created_at', { ascending: false }).limit(200),
          newest(`${ITEM_COLS},layer`).or(circles.join(',')).order('created_at', { ascending: false }).limit(200),
        ]);
        // A server without migration 20261221000100 has no layer column: the class's items, as before.
        if (own.error?.code === '42703') {
          own = await newest(ITEM_COLS).eq('class_id', c.classId).order('created_at', { ascending: false }).limit(200);
          wide = { data: [], error: null };
        }
        const rows = [...new Map([...must<ItemRow[]>(own), ...must<ItemRow[]>(wide)].map((r) => [r.id, r])).values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
        const sightings = must<{ item_id: string; kind?: string }[]>(await client.from('item_sightings').select('item_id,kind').eq('class_id', c.classId).eq('user_id', c.userId));
        const mine = new Set(sightings.map((r) => r.item_id));
        // Posting it again counts as posting: the server lets either person take their post back.
        const posted = new Set(sightings.filter((r) => r.kind === 'post' || r.kind === 'merge').map((r) => r.item_id));
        // A failed name read costs only the byline ("a classmate"), never the notices.
        const who = await names(rows.filter((r) => !r.layer || r.layer === 'class').map((r) => r.created_by ?? '').filter((u) => u && u !== c.userId)).catch(() => ({}) as Record<ID, string>);
        return rows.map((r) => ({
          ...toItem(r),
          seenByMe: mine.has(r.id),
          // Only this person's own post/merge sighting counts: created_by stays the first poster even after they take
          // their post back from a merged notice, and the server would refuse their Remove.
          postedByMe: posted.has(r.id),
          postedBy: r.created_by ? who[r.created_by]?.trim() || undefined : undefined,
        }));
      },
      async post(card) {
        const classId = (await ctx()).classId;
        const source = card.from ? 'chat' : card.reasons?.includes(CALENDAR_ROW) ? 'upload' : 'paste';
        // A card for the college or the whole syllabus is one item for that circle, seen by others once two people posted it.
        const item = card.layer && card.layer !== 'class' ? await noticeRpc.postWide(classId, card, card.layer, source) : await noticeRpc.postOrMerge(classId, card, source);
        return { ...item, seenByMe: true, postedByMe: true };
      },
      confirm: async (itemId) => ({ ...(await noticeRpc.confirm(itemId)), seenByMe: true }),
      retract: (itemId) => noticeRpc.retract(itemId),
      flag: (itemId, reason) => noticeRpc.flag(itemId, reason?.trim() || undefined),
    },

    files: {
      ...filesApi,
      publish: thenReread(filesApi.publish),
      setPlacements: thenReread(filesApi.setPlacements),
      setTags: thenReread(filesApi.setTags!),
      remove: thenReread(filesApi.remove),
      flag: thenReread(filesApi.flag),
      placePages: thenReread(async (fileId: ID, pages: { from: number; to: number }, place: { moduleId: ID; topic: string } | null) => {
        const c = await ctx();
        const l = await loaded();
        let topicId: string | undefined;
        if (place) {
          topicId = [...l.topics].find(([, t]) => t.moduleId === place.moduleId && t.name === place.topic)?.[0];
          if (!topicId) {
            // A module from another stage: its topics were never read. Ask for this one by name.
            const rows = must<NodeRow[]>(await client.from('syllabus_nodes').select('id,course_id,parent_id,ordinal,title').eq('parent_id', place.moduleId).eq('title', place.topic).limit(1));
            topicId = rows[0]?.id;
          }
          if (!topicId) throw new Error('That topic is not in the syllabus on the server.');
        }
        const nums = Array.from({ length: Math.max(0, pages.to - pages.from + 1) }, (_, i) => pages.from + i);
        // RLS lets a person add and remove only their own 'human' rows, with confidence 1, on a file they can see.
        must(await client.from('page_placements').delete().eq('file_id', fileId).eq('source', 'human').eq('placed_by', c.userId).in('page_no', nums));
        if (topicId) {
          const rows = nums.map((page_no) => ({ file_id: fileId, page_no, topic_id: topicId, confidence: 1, source: 'human', placed_by: c.userId }));
          // Moving a page back to where the reader first put it is a row that already exists: nothing to add.
          must(await client.from('page_placements').upsert(rows, { onConflict: 'file_id,page_no,topic_id', ignoreDuplicates: true }));
        }
      }),
    },

    search: {
      async pages(query, limit = 30, opts = {}) {
        const q = query.trim();
        if (!q) return [];
        type HitRow = { kind: ServerHit['kind']; ref_id: string; page_no: number | null; ring: number; rank: number; snippet: string };
        const base = { p_query: q, p_limit: limit };
        // Only ids the server can hold: a demo id like 'daa' would make the uuid[] cast fail.
        const subjects = (opts.subjects ?? []).filter((id) => UUID.test(id));
        const extra = { ...(subjects.length ? { p_subjects: subjects } : {}), ...(opts.kinds?.length ? { p_kinds: opts.kinds } : {}) };
        let res = await client.rpc('search_all', { ...base, ...extra });
        // A server without migration 20261216000200 has only (p_query, p_limit): ask again the old way, filter here.
        if (res.error?.code === 'PGRST202' && Object.keys(extra).length) res = await client.rpc('search_all', base);
        // No kept answers in a real class yet (see keptAnswers above): a hit would open a sheet with nothing behind it.
        const rows = must<HitRow[]>(res).filter((r) => r.kind !== 'kept' && (!opts.kinds?.length || opts.kinds.includes(r.kind)));
        // A page hit names only its file id; the card needs the title, subject and college. RLS gives the same rows.
        const fileIds = [...new Set(rows.filter((r) => r.kind === 'page').map((r) => r.ref_id))];
        const byId = new Map<string, FileRow>();
        for (const part of chunks(fileIds)) {
          for (const f of must<FileRow[]>(await client.from(FILES).select(FILE_COLS).in('id', part))) byId.set(f.id, f);
        }
        const schemes = await schemesOf([...byId.keys()]);
        return rows.map((r) => {
          const f = r.kind === 'page' ? byId.get(r.ref_id) : undefined;
          return { kind: r.kind, refId: r.ref_id, page: r.page_no ?? undefined, ring: r.ring, rank: r.rank, snippet: r.snippet, ...(f ? { file: withScheme(toResource(f), schemes) } : {}) };
        });
      },
    },

    groups: {
      async invites() {
        const { data, error } = await client.rpc('my_group_invites');
        if (error) throw Object.assign(new Error(error.message), { code: error.code });
        return ((data ?? []) as InviteRow[]).map(toInvite);
      },
      async accept(id) {
        const { error } = await client.rpc('accept_group_invite', { p_conversation: id });
        if (error) throw Object.assign(new Error(error.message), { code: error.code });
      },
      async decline(id) {
        const c = await ctx();
        must(await client.from('conversation_invites').delete().eq('conversation_id', id).eq('invitee_id', c.userId));
      },
      async classmates() {
        const c = await ctx();
        const members = must<{ user_id: string }[]>(await client.from('class_members').select('user_id').eq('class_id', c.classId));
        const ids = members.map((m) => m.user_id).filter((u) => u !== c.userId);
        const out: Classmate[] = [];
        for (const part of chunks(ids)) {
          const rows = must<{ id: string; display_name: string }[]>(await client.from('profiles').select('id,display_name').in('id', part));
          for (const r of rows) out.push({ id: r.id, name: r.display_name?.trim() || 'A classmate' });
        }
        return out.sort((a, b) => a.name.localeCompare(b.name));
      },
      async add(id, userId) {
        const { data, error } = await client.rpc('add_to_group', { p_conversation: id, p_user: userId });
        if (error) throw Object.assign(new Error(error.message), { code: error.code });
        return data === 'added' ? 'added' : 'invited';
      },
    },

    classMessages: {
      async list() {
        const c = await ctx();
        const rows = must<ClassMessageRow[]>(
          await client.from('class_messages').select('id,class_id,author_id,body,created_at').eq('class_id', c.classId).order('created_at', { ascending: false }).limit(200),
        );
        return rows.reverse().map(toMessage);
      },
      async post(body) {
        const c = await ctx();
        must(await client.from('class_messages').insert({ class_id: c.classId, author_id: c.userId, body }));
      },
    },

    timetable: {
      get() {
        if (week) return week;
        const mine = readWeek();
        week = mine;
        const drop = () => void (week === mine && (week = undefined));
        mine.then(drop, drop);
        return mine;
      },
      async setSlot(day, period, slot) {
        const cur = await currentTimetable();
        if (cur.c.role === 'none') throw new Error('Join a class to change its timetable.');
        const row = [...(cur.tt.grid[day as 0] ?? cur.tt.periods.map(() => null))];
        row[period] = slot;
        await replaceTimetable({ ...cur.tt, grid: { ...cur.tt.grid, [day]: row } }, cur.rows.map((r) => r.id));
      },
      async copyDay(from, to) {
        const cur = await currentTimetable();
        if (cur.c.role === 'none') throw new Error('Join a class to change its timetable.');
        const src = cur.tt.grid[from as 0];
        if (!src) return;
        const grid = { ...cur.tt.grid };
        for (const d of to) grid[d as 0] = [...src];
        const days = [...new Set([...cur.tt.days, ...(to as never[])])].sort() as typeof cur.tt.days;
        await replaceTimetable({ ...cur.tt, grid, days }, cur.rows.map((r) => r.id));
      },
      async setUp(week) {
        const cur = await currentTimetable();
        if (cur.c.role === 'none') throw new Error('Join a class to change its timetable.');
        if (cur.tt.periods.length && cur.tt.days.length) throw new Error('Your class already has a week. Open the timetable again to see it.');
        await replaceTimetable({ ...cur.tt, ...emptyWeek(week.days, week.periods) }, cur.rows.map((r) => r.id), true);
      },
      // Nothing personal to undo: the class timetable is one shared copy.
      async reset() {},
    },

    studyBlocks: {
      async list() {
        return must<StudyBlockRow[]>(await client.from('study_blocks').select('id,weekday,starts_at,ends_at,subject_id,topic_id,note').order('weekday').order('starts_at')).map(toStudyBlock);
      },
      async add(b: Omit<StudyBlock, 'id'>) {
        const c = await ctx();
        const l = await loaded();
        must(await client.from('study_blocks').insert(studyBlockInsert(b, c.userId, subjectOf(l))));
        notify('blocks');
      },
      async remove(id) {
        must(await client.from('study_blocks').delete().eq('id', id));
        notify('blocks');
      },
    },

    sessions: {
      async list() {
        const since = new Date(Date.now() - SESSION_DAYS * 86400000).toISOString();
        return must<StudySessionRow[]>(
          await client.from('study_sessions').select('kind,minutes,subject_id,topic_id,created_at').gte('created_at', since).order('created_at'),
        ).map(toStudySession);
      },
      async record(s) {
        const c = await ctx();
        const l = await loaded();
        must(await client.from('study_sessions').insert(studySessionInsert(s, c.userId, subjectOf(l))));
        notify('sessions');
      },
    },

    progress: {
      async list() {
        await ctx();
        return must<{ node_id: string; state: Progress['state']; right_count: number; wrong_count: number; last_practised: string | null }[]>(
          await client.from('module_progress').select('node_id,state,right_count,wrong_count,last_practised'),
        ).map((r) => ({ nodeId: r.node_id, state: r.state, right: r.right_count, wrong: r.wrong_count, lastPractised: r.last_practised ?? undefined }));
      },
      async save(p) {
        const c = await ctx();
        must(
          await client.from('module_progress').upsert(
            { user_id: c.userId, node_id: p.nodeId, state: p.state, right_count: p.right, wrong_count: p.wrong, last_practised: p.lastPractised ?? null, updated_at: new Date().toISOString() },
            { onConflict: 'user_id,node_id' },
          ),
        );
      },
    },

    consent: {
      // Consent comes BEFORE joining a class (join_class and create_class refuse without it), so these need only a
      // session, never ctx(): ctx() requires class membership and made a new student's consent silently vanish.
      async current() {
        const { data } = await client.auth.getSession();
        const userId = data.session?.user.id;
        if (!userId) return null;
        return toConsent(must<ConsentRow[]>(await client.from('consents').select('kind,terms_version,granted,created_at').eq('user_id', userId)));
      },
      async record(version, age) {
        const { data } = await client.auth.getSession();
        const userId = data.session?.user.id;
        if (!userId) throw new NotSignedIn();
        must(await client.from('consents').insert(consentInserts(version, age, userId)));
      },
      async optional() {
        const c = await ctx().catch(() => undefined);
        if (!c) return null;
        return toOptionalConsents(must<{ kind: string; granted: boolean }[]>(await client.rpc('my_optional_consents')));
      },
      async setOptional(kind, granted) {
        const c = await ctx();
        must(await client.from('consents').insert({ user_id: c.userId, kind, granted }));
      },
      async noteAgeRefusal() {
        // A count only; losing one (offline, rate limit) is fine.
        await client.rpc('note_age_refusal').then(() => undefined, () => undefined);
      },
    },
    storage: {
      async usage() {
        const c = await ctx().catch(() => undefined);
        if (!c) return null;
        const rows = must<{ used_bytes: number | string; quota_bytes: number | string; files: number | string }[]>(await client.rpc('my_upload_usage'));
        return toUsage(rows[0]);
      },
    },

    takedowns: {
      async list() {
        const c = await ctx();
        const rows = must<TakedownRow[]>(
          await client
            .from('takedown_requests')
            .select('id,reason,target_description,file_id,requester_email,created_at,acknowledged_at,hidden_at,resolved_at,resolution_note')
            .eq('requester_id', c.userId)
            .order('created_at', { ascending: false }),
        );
        return rows.map(toTakedown);
      },
      // The server can hide the file as the request arrives.
      file: thenReread(async (t: Parameters<Api['takedowns']['file']>[0]) => {
        const c = await ctx();
        const name = (await names([c.userId]))[c.userId] ?? '';
        const row = must<{ id: string }>(await client.from('takedown_requests').insert(takedownInsert(t, c.userId, name)).select('id').single());
        return row.id;
      }),
      async filePublic(t) {
        const { data, error } = await client.functions.invoke('report-public', {
          body: { name: t.name, email: t.email, target: t.target, link: t.link, reason: t.reason, details: t.details },
        });
        if (error) {
          let detail: { error?: string } = {};
          try {
            detail = (await (error as { context?: Response }).context?.json?.()) ?? {};
          } catch {
            /* no body: the generic text below */
          }
          throw new Error(detail.error ?? 'Could not reach Peerhall. Check your connection and try again.');
        }
        const id = (data as { id?: unknown } | null)?.id;
        if (typeof id !== 'string') throw new Error('Your report was not saved. Try again in a minute.');
        return id;
      },
    },
  };
}

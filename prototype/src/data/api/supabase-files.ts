/**
 * Files on the server: bytes in Cloudflare R2 through the r2-sign Edge Function (supabase/functions/r2-sign),
 * page text and placements in the database through publish_file_pages. Takes the client as an argument so a test
 * can pass a recording fake. Nothing here is imported by the demo build.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PlacedPage } from '../../placement/review';
import type { Api, PublishInput, Syllabus } from './types';
import type { Removal } from '../legal-rules';

export interface RemovalRow {
  id: string; file_id: string | null; lane: string; sha256: string | null; removed_at: string;
  objected_at: string | null; objection: string | null; restored_at: string | null; files?: { title: string } | null;
  /** Set when a moderator kept the file down after an objection (migration 20261217000500). Absent before it. */
  kept_down_at?: string | null;
}

/** A file_removals row (with its file's title) to the app's shape. */
export function toRemoval(r: RemovalRow): Removal {
  return {
    id: r.id,
    title: r.files?.title ?? 'A file you shared',
    lane: r.lane === 'copyright' || r.lane === 'urgent' || r.lane === 'government' ? r.lane : 'general',
    removedAt: r.removed_at,
    ...(r.file_id ? { fileId: r.file_id } : {}),
    ...(r.sha256 ? { sha256: r.sha256 } : {}),
    ...(r.objected_at ? { objectedAt: r.objected_at, objection: r.objection ?? '' } : {}),
    ...(r.restored_at ? { restoredAt: r.restored_at } : {}),
    ...(r.kept_down_at ? { keptDownAt: r.kept_down_at } : {}),
  };
}

export interface NodeRow { id: string; parent_id: string | null; ordinal: number; title: string }
export interface PlacementInput { page: number; topic: string; confidence: number; source: 'bm25' | 'human' }

const CONF = { high: 0.9, medium: 0.75, low: 0.5 } as const;
/** The same cap as the database (migration 20261214000600) and the upload sheet. */
const PAGE_TEXT = 8000;

export class FileError extends Error {
  constructor(message: string, readonly reason?: string) {
    super(message);
    this.name = 'FileError';
  }
}

/** The topic ids of one course, by module ordinal and topic name, from its syllabus_nodes rows. */
export function topicIndex(rows: NodeRow[]): Map<string, string> {
  const ordinalOf = new Map(rows.filter((r) => r.parent_id === null).map((r) => [r.id, r.ordinal]));
  const out = new Map<string, string>();
  for (const r of rows) {
    const mod = r.parent_id ? ordinalOf.get(r.parent_id) : undefined;
    if (mod !== undefined) out.set(`${mod}/${r.title}`, r.id);
  }
  return out;
}

/** One row per page that sits on a topic the server knows. Pages on no topic, photo pages and unknown topics are left out. */
export function placementRows(pages: PlacedPage[], topics: Map<string, string>): PlacementInput[] {
  const out: PlacementInput[] = [];
  for (const p of pages) {
    if (!p.module || !p.topic || p.needsVision) continue;
    const mod = Number(p.module.replace(/^M/i, ''));
    const topic = topics.get(`${mod}/${p.topic}`);
    if (!topic) continue;
    out.push({ page: p.page, topic, confidence: p.checked ? 1 : CONF[p.confidence], source: p.checked ? 'human' : 'bm25' });
  }
  return out;
}

export const pageRows = (pages: PlacedPage[]) => pages.map((p) => ({ page: p.page, text: p.text.slice(0, PAGE_TEXT) }));

interface Deps {
  client: SupabaseClient;
  ctx: () => Promise<{ classId: string }>;
  syllabus: () => Promise<Syllabus>;
  fetch?: typeof fetch;
}

/** How long the class's numbers are kept: several parts of one page ask for them, and so does the next page. */
const REACH_MS = 60_000;

export function createFilesApi({ client, ctx, syllabus, fetch: doFetch = (...a) => fetch(...a) }: Deps): Api['files'] {
  let reached: { classId: string; at: number; answer: ReturnType<Api['files']['reach']> } | undefined;
  async function sign(action: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
    const { data, error } = await client.functions.invoke('r2-sign', { body: { action, ...body } });
    if (error) {
      let detail: { error?: string; reason?: string } = {};
      try {
        detail = (await (error as { context?: Response }).context?.json?.()) ?? {};
      } catch {
        /* no body: fall back to the generic text */
      }
      throw new FileError(detail.error ?? 'Could not reach the file store. Check your connection and try again.', detail.reason);
    }
    return (data ?? {}) as Record<string, unknown>;
  }

  async function topicsOf(subjectCode: string) {
    const s = await syllabus();
    const subject = s.nodes.find((n) => n.kind === 'subject' && n.code === subjectCode);
    if (!subject) throw new FileError(`This class has no subject ${subjectCode}.`);
    const { data, error } = await client.from('syllabus_nodes').select('id,parent_id,ordinal,title').eq('course_id', subject.id).is('archived_at', null);
    if (error) throw new FileError(error.message);
    return { subjectId: subject.id, topics: topicIndex((data ?? []) as NodeRow[]) };
  }

  async function writePages(fileId: string, pages: PlacedPage[], topics: Map<string, string>) {
    const { error } = await client.rpc('publish_file_pages', { p_file: fileId, p_pages: pageRows(pages), p_placements: placementRows(pages, topics) });
    if (error) throw new FileError(error.message);
  }

  /**
   * A shared past paper becomes past questions: split on this device by fixed rules, placed by BM25, written through
   * publish_past_questions (migration 20261217000600). Returns how many were written. A paper with no year or no
   * numbered questions writes nothing; a server without the function (PGRST202) writes nothing and says nothing.
   */
  async function writeQuestions(fileId: string, pages: PlacedPage[], subjectId: string, topics: Map<string, string>): Promise<number> {
    // Loaded on use: only a past paper needs the splitter and the keyword list.
    const [{ parsePaper }, { placeQuestions }, { syllabusFromNodes }] = await Promise.all([
      import('../../ingest/past-paper'),
      import('../../ingest/past-paper-place'),
      import('../../placement/syllabus'),
    ]);
    const paper = parsePaper(pages.filter((p) => !p.needsVision).map((p) => ({ page: p.page, text: p.text })));
    if (paper.year === null || paper.questions.length === 0) return 0;
    const placed = placeQuestions(paper.questions, syllabusFromNodes((await syllabus()).nodes), subjectId);
    const rows = paper.questions.map((q, i) => {
      const { module, topic } = placed[i];
      return { number: q.number, body: q.body, marks: q.marks, page: q.page, module, topic: module !== null && topic ? topics.get(`${module}/${topic}`) ?? null : null };
    });
    const { data, error } = await client.rpc('publish_past_questions', { p_file: fileId, p_year: paper.year, p_exam: paper.exam, p_questions: rows });
    if (error) {
      if ((error as { code?: string }).code === 'PGRST202') return 0;
      throw new FileError(error.message);
    }
    return typeof data === 'number' ? data : rows.length;
  }

  const urls = new Map<string, { url: string; until: number }>();

  return {
    async publish({ local, bytes, subjectCode, onStep }: PublishInput) {
      const { classId } = await ctx();
      const { subjectId, topics } = await topicsOf(subjectCode);
      const t = local.tags;
      onStep?.('reserve');
      const slot = await sign('upload', {
        classId,
        subjectId,
        title: local.name.replace(/\.pdf$/i, '').slice(0, 200),
        kind: t?.role?.value === 'paper' || t?.role?.value === 'solutions' ? 'question_paper' : t?.form?.value === 'slides' ? 'slides' : t?.role?.value === 'lab' ? 'lab_manual' : 'notes',
        pageCount: local.pages.length,
        sizeBytes: bytes.byteLength,
        sha256: local.sha256,
        ccBy: local.ccBy && local.origin === 'own',
        origin: local.origin,
        shareLevel: local.share,
        attest: !!local.attestedAt,
        tags: t
          ? { form: t.form?.value, role: t.role?.value, language: t.language?.value, scheme: t.scheme?.value, modules: t.modules, legibility: t.legibility }
          : undefined,
      });
      const fileId = String(slot.fileId);
      try {
        onStep?.('send');
        const put = await doFetch(String(slot.url), { method: 'PUT', headers: { 'content-type': 'application/pdf' }, body: new Blob([bytes], { type: 'application/pdf' }) });
        if (!put.ok) throw new FileError('The file store would not take the file. Try again in a moment.');
        onStep?.('confirm');
        await sign('confirm', { fileId });
      } catch (e) {
        // Give the reservation back so the failed try does not hold space.
        await sign('delete', { fileId }).catch(() => {});
        throw e;
      }
      onStep?.('pages');
      await writePages(fileId, local.pages, topics);
      // The file is shared either way; its questions are a bonus that a failure here must not take back.
      if (local.origin === 'past_paper') await writeQuestions(fileId, local.pages, subjectId, topics).catch(() => 0);
      return { fileId };
    },

    async url(fileId) {
      const hit = urls.get(fileId);
      if (hit && hit.until > Date.now()) return hit.url;
      const r = await sign('download', { fileId });
      const url = String(r.url);
      // The URL lives 5 minutes; reuse it for 4 so a page turn does not ask again.
      urls.set(fileId, { url, until: Date.now() + 4 * 60_000 });
      return url;
    },

    async setPlacements(fileId, subjectCode, pages) {
      const { topics } = await topicsOf(subjectCode);
      await writePages(fileId, pages, topics);
    },

    async setTags(fileId, t) {
      const { error } = await client.rpc('update_file_tags', {
        p_file: fileId, p_form: t.form ?? null, p_role: t.role ?? null, p_language: t.language ?? null, p_scheme: t.scheme ?? null,
      });
      if (!error) return true;
      // Not in the schema cache yet: its migration is not applied. The device keeps the uploader's word.
      if (error.code === 'PGRST202' || error.code === '42883') return false;
      throw new FileError(error.message);
    },

    async remove(fileId) {
      urls.delete(fileId);
      await sign('delete', { fileId });
    },

    async check(sha256) {
      const { data, error } = await client.rpc('upload_check', sha256 ? { p_sha256: sha256 } : {});
      if (error) throw new FileError(error.message);
      const d = (data ?? {}) as { can_upload?: boolean; strikes?: number; limit?: number; blocked?: boolean };
      return { canUpload: d.can_upload !== false, strikes: d.strikes ?? 0, limit: d.limit ?? 3, blocked: d.blocked === true };
    },

    async reach() {
      const { classId } = await ctx();
      if (reached?.classId === classId && Date.now() - reached.at < REACH_MS) return reached.answer;
      const answer = (async () => {
        const { data, error } = await client.rpc('share_reach', { p_class: classId });
        if (error) throw new FileError(error.message);
        const d = (data ?? {}) as { class_members?: number | null; syllabus_students?: number | null; label?: string | null };
        return { classMembers: d.class_members ?? null, syllabusStudents: d.syllabus_students ?? null, label: d.label ?? '' };
      })();
      const mine = { classId, at: Date.now(), answer };
      reached = mine;
      answer.catch(() => void (reached === mine && (reached = undefined)));
      return answer;
    },

    async countable() {
      const { classId } = await ctx();
      if (!classId) return null;
      // Before migration 20261217000400 the function is missing: no number, so no class count is shown.
      const { data, error } = await client.rpc('class_stats_members', { p_class: classId });
      return error || typeof data !== 'number' ? null : data;
    },

    async removals() {
      // Without migration 20261217000500 there is no kept_down_at column: read again without it.
      const read = (cols: string) => client.from('file_removals').select(`${cols},files(title)`).order('removed_at', { ascending: false });
      const base = 'id,file_id,lane,sha256,removed_at,objected_at,objection,restored_at';
      let { data, error } = await read(`${base},kept_down_at`);
      if (error) ({ data, error } = await read(base));
      if (error) throw new FileError(error.message);
      return ((data ?? []) as unknown as RemovalRow[]).map(toRemoval);
    },

    async object(removalId, text) {
      const { error } = await client.rpc('object_to_removal', { p_removal: removalId, p_text: text });
      if (error) throw new FileError(error.message);
    },
    async flag(fileId, reason) {
      const { error } = await client.rpc('flag_file', { p_file: fileId, p_reason: reason?.trim() || null });
      if (error) throw new FileError(error.message);
    },
  };
}

import type { SupabaseClient } from '@supabase/supabase-js';
import { joinMessage } from './auth';
import { stageWord } from '../../features/auth/classStart';
import type { ClassAnswers, ClassesApi, College, CollegeHit, DateOrder, JoinRequest, MyClass, RequestStatus } from './classes-types';

/** The server's class table allows stages 1 to 8 (migration 1). When it widens, this follows the curriculum. */
const STAGE_COUNT = 8;
const ORDERS = ['dmy', 'mdy', 'ymd'];
const asOrder = (x: unknown): DateOrder | undefined => (typeof x === 'string' && ORDERS.includes(x) ? (x as DateOrder) : undefined);
/** Keeps ilike's own characters out of what a person typed. */
const like = (q: string) => `%${q.replace(/[%_,()\\]/g, ' ').trim()}%`;

interface CollegeRow {
  id: string;
  name: string;
  city: string | null;
  confirmed: boolean;
  timezone: string | null;
  date_order: string | null;
  universities?: { timezone: string | null; date_order: string | null } | { timezone: string | null; date_order: string | null }[] | null;
}
const toCollege = (r: CollegeRow): College => {
  const u = Array.isArray(r.universities) ? r.universities[0] : r.universities;
  return {
    id: r.id,
    name: r.name,
    city: r.city ?? undefined,
    confirmed: r.confirmed,
    timezone: r.timezone ?? u?.timezone ?? undefined,
    dateOrder: asOrder(r.date_order) ?? asOrder(u?.date_order),
  };
};
const COLLEGE_COLS = 'id,name,city,confirmed,timezone,date_order,universities(timezone,date_order)';

interface SearchRow {
  id: string;
  name: string;
  city: string | null;
  confirmed: boolean;
  timezone: string | null;
  date_order: string | null;
}
/** The function is not in the schema cache (migration not applied yet) or the table is missing. */
const missing = (e: { code?: string; message?: string; status?: number } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42883' || e.code === '42P01' || e.status === 404);

interface UnivRow { id: string; name: string; short: string }
interface HitRow extends CollegeRow { universities?: (UnivRow & { timezone: string | null; date_order: string | null }) | (UnivRow & { timezone: string | null; date_order: string | null })[] | null }
const toHit = (r: HitRow): CollegeHit | null => {
  const u = Array.isArray(r.universities) ? r.universities[0] : r.universities;
  return u ? { ...toCollege(r), university: { id: u.id, name: u.name, short: u.short } } : null;
};
const HIT_COLS = 'id,name,city,confirmed,timezone,date_order,universities(id,name,short,timezone,date_order)';
interface EmailRow { id: string; name: string; city: string | null; confirmed: boolean; timezone: string | null; date_order: string | null; university_id: string; university: string; university_short: string }

/** Starting a class over Supabase: the reference tables, create_class, request_to_join and the proposals table. */
export function createSupabaseClasses(client: SupabaseClient): ClassesApi {
  const fail = (e: { code?: string; message?: string }): never => {
    throw new Error(joinMessage(e));
  };
  const me = async () => {
    const id = (await client.auth.getSession()).data.session?.user.id;
    if (!id) return fail({ code: '28000' });
    return id;
  };
  const args = (a: ClassAnswers) => ({ p_college: a.collegeId, p_program: a.programId, p_stage: a.stage, p_division: a.division });
  return {
    async universities(query) {
      let q = client.from('universities').select('id,name,short,country').order('name').limit(30);
      if (query.trim()) q = q.or(`name.ilike.${like(query)},short.ilike.${like(query)}`);
      const { data, error } = await q;
      if (error) return fail(error);
      return (data ?? []) as { id: string; name: string; short: string; country: string }[];
    },
    async colleges(universityId, query) {
      // Typos and short names ("MITS") go through search_colleges (trigram + aliases). Until that migration is
      // applied, or if it fails, the plain substring search below still works.
      if (query.trim().length >= 2) {
        const r = await client.rpc('search_colleges', { q: query.trim(), lim: 30, p_university: universityId });
        if (!r.error) {
          return ((r.data ?? []) as SearchRow[]).map((x) =>
            toCollege({ id: x.id, name: x.name, city: x.city, confirmed: x.confirmed, timezone: x.timezone, date_order: x.date_order }),
          );
        }
      }
      let q = client.from('colleges').select(COLLEGE_COLS).eq('university_id', universityId).order('name').limit(30);
      if (query.trim()) q = q.or(`name.ilike.${like(query)},city.ilike.${like(query)}`);
      const { data, error } = await q;
      if (error) return fail(error);
      return ((data ?? []) as unknown as CollegeRow[]).map(toCollege);
    },
    async searchColleges(query) {
      const text = query.trim();
      if (text.length < 2) return [];
      let ids: string[] | null = null;
      const r = await client.rpc('search_colleges', { q: text, lim: 12, p_university: null });
      if (!r.error) ids = ((r.data ?? []) as SearchRow[]).map((x) => x.id);
      // The RPC gives the order; the university each college reports to comes from one more read.
      let q = client.from('colleges').select(HIT_COLS).limit(12);
      if (ids) {
        if (ids.length === 0) return [];
        q = q.in('id', ids);
      } else {
        q = q.or(`name.ilike.${like(text)},city.ilike.${like(text)},short.ilike.${like(text)}`).order('name');
      }
      const { data, error } = await q;
      if (error) return fail(error);
      const hits = ((data ?? []) as unknown as HitRow[]).map(toHit).filter((h): h is CollegeHit => !!h);
      return ids ? ids.map((id) => hits.find((h) => h.id === id)).filter((h): h is CollegeHit => !!h) : hits;
    },
    async collegeForMyEmail() {
      try {
        const r = await client.rpc('college_for_email_domain');
        const row = ((r.data ?? []) as EmailRow[])[0];
        if (r.error || !row) return null;
        return {
          ...toCollege({ id: row.id, name: row.name, city: row.city, confirmed: row.confirmed, timezone: row.timezone, date_order: row.date_order }),
          university: { id: row.university_id, name: row.university, short: row.university_short },
        };
      } catch {
        return null;
      }
    },
    async confirmCollegeEmail(collegeId) {
      try {
        await client.rpc('confirm_college_email', { p_college: collegeId });
      } catch {
        /* a hint for the next person, never worth an error on this screen */
      }
    },
    async programmes(universityId) {
      const { data, error } = await client.from('programs').select('id,name,code').eq('university_id', universityId).order('name');
      if (error) return fail(error);
      return (data ?? []) as { id: string; name: string; code: string }[];
    },
    async stageInfo(programId) {
      const { data, error } = await client.from('curricula').select('id,label_pack').eq('program_id', programId).eq('status', 'published');
      if (error) return fail(error);
      const rows = (data ?? []) as { id: string; label_pack?: unknown }[];
      // Which stages have a syllabus: the stages its published curricula place courses in. Read, never assumed.
      const label = stageWord(rows[0]?.label_pack);
      if (rows.length === 0) return { label, count: STAGE_COUNT, available: [] };
      const cc = await client.from('curriculum_courses').select('stage').in('curriculum_id', rows.map((r) => r.id));
      if (cc.error) return { label, count: STAGE_COUNT };
      const available = [...new Set(((cc.data ?? []) as { stage: number | null }[]).map((r) => r.stage).filter((n): n is number => typeof n === 'number' && n >= 1 && n <= STAGE_COUNT))].sort((a, b) => a - b);
      return { label, count: STAGE_COUNT, available };
    },
    async proposeUniversity({ name, country, note }) {
      const { error } = await client.from('proposals').insert({
        proposer_id: await me(), kind: 'institution', payload: { level: 'university', name: name.trim(), country: country?.trim() || null, note: note?.trim() || null },
      });
      if (error) fail(error);
    },
    async proposeProgramme({ universityId, name }) {
      const { error } = await client.from('proposals').insert({
        proposer_id: await me(), kind: 'curriculum', target_id: universityId, payload: { level: 'programme', name: name.trim() },
      });
      if (error) fail(error);
    },
    async proposeCollege({ universityId, name, city }) {
      const { data, error } = await client.rpc('propose_college', { p_university: universityId, p_name: name, p_city: city ?? null });
      if (error) return fail(error);
      const { data: row, error: e2 } = await client.from('colleges').select(COLLEGE_COLS).eq('id', data as string).limit(1);
      if (e2 || !row?.[0]) return fail(e2 ?? {});
      return toCollege(row[0] as unknown as CollegeRow);
    },
    async classExists(a) {
      const { data, error } = await client.rpc('class_exists', args(a));
      if (error) return fail(error);
      return data === true;
    },
    async createClass(a) {
      const { data, error } = await client.rpc('create_class', { p_college: a.collegeId, p_program: a.programId, p_semester: a.stage, p_division: a.division });
      if (error) return fail(error);
      const classId = data as string;
      const { data: rows, error: e2 } = await client.from('class_join_codes').select('code').eq('class_id', classId).limit(1);
      if (e2) return fail(e2);
      return { classId, code: (rows?.[0] as { code?: string } | undefined)?.code ?? '' };
    },
    async requestToJoin(a) {
      const { data, error } = await client.rpc('request_to_join', args(a));
      if (error) return fail(error);
      return (data as string | null) ?? null;
    },
    async myRequestStatus(): Promise<RequestStatus> {
      const { data, error } = await client.from('join_requests').select('status').eq('requester_id', await me()).order('created_at', { ascending: false }).limit(1);
      if (error) return fail(error);
      return ((data?.[0] as { status?: RequestStatus } | undefined)?.status ?? 'none');
    },
    async pendingRequests(): Promise<JoinRequest[]> {
      const { data, error } = await client.rpc('my_class_join_requests');
      if (error) return fail(error);
      return ((data ?? []) as { id: string; requester_name: string; created_at: string }[]).map((r) => ({ id: r.id, name: r.requester_name, at: r.created_at }));
    },
    async myClass(): Promise<MyClass | null> {
      const m = await client.from('class_members').select('class_id').eq('user_id', await me()).limit(1);
      if (m.error) return fail(m.error);
      const classId = (m.data?.[0] as { class_id?: string } | undefined)?.class_id;
      if (!classId) return null;
      const [c, j] = await Promise.all([
        client.from('classes').select('college_id,program_id,semester').eq('id', classId).limit(1),
        client.from('class_join_codes').select('code,expires_at').eq('class_id', classId).limit(1),
      ]);
      if (c.error) return fail(c.error);
      if (j.error) return fail(j.error);
      const row = c.data?.[0] as { college_id: string; program_id: string; semester: number } | undefined;
      if (!row) return null;
      const jc = j.data?.[0] as { code?: string; expires_at?: string | null } | undefined;
      // The college's date order is only for showing the expiry day; without it the card says "in N days".
      const col = await client.from('colleges').select(COLLEGE_COLS).eq('id', row.college_id).limit(1);
      const college = !col.error && col.data?.[0] ? toCollege(col.data[0] as CollegeRow) : undefined;
      return {
        classId, collegeId: row.college_id, programId: row.program_id, stage: row.semester, code: jc?.code ?? '',
        codeExpiresAt: jc?.expires_at ?? undefined, dateOrder: college?.dateOrder, timezone: college?.timezone,
      };
    },
    async requestSyllabus({ collegeId, programId, stage, classId }) {
      const user = await me();
      const { error } = await client.from('syllabus_requests').upsert(
        { user_id: user, college_id: collegeId, program_id: programId, stage, class_id: classId ?? null },
        { onConflict: 'user_id,program_id,stage', ignoreDuplicates: true },
      );
      if (!error) return;
      if (!missing(error)) return fail(error);
      // The table is not there yet: the grievance box still reaches the team.
      const g = await client.from('grievances').insert({
        user_id: user, category: 'other', body: `Syllabus request: programme ${programId}, stage ${stage}, college ${collegeId}.`,
      });
      if (g.error) fail(g.error);
    },
    async decideRequest(id, approve) {
      const { error } = await client.rpc(approve ? 'approve_join_request' : 'deny_join_request', { p_id: id });
      if (error) fail(error);
    },
  };
}

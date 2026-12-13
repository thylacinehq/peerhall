import type { SupabaseClient } from '@supabase/supabase-js';
import { joinMessage } from './auth';
import { stageWord } from '../../features/auth/classStart';
import type { ClassAnswers, ClassesApi, College, DateOrder, JoinRequest, RequestStatus } from './classes-types';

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
      let q = client.from('colleges').select(COLLEGE_COLS).eq('university_id', universityId).order('name').limit(30);
      if (query.trim()) q = q.or(`name.ilike.${like(query)},city.ilike.${like(query)}`);
      const { data, error } = await q;
      if (error) return fail(error);
      return ((data ?? []) as unknown as CollegeRow[]).map(toCollege);
    },
    async programmes(universityId) {
      const { data, error } = await client.from('programs').select('id,name,code').eq('university_id', universityId).order('name');
      if (error) return fail(error);
      return (data ?? []) as { id: string; name: string; code: string }[];
    },
    async stageInfo(programId) {
      const { data, error } = await client.from('curricula').select('label_pack').eq('program_id', programId).eq('status', 'published').limit(1);
      if (error) return fail(error);
      return { label: stageWord((data?.[0] as { label_pack?: unknown } | undefined)?.label_pack), count: STAGE_COUNT };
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
    async decideRequest(id, approve) {
      const { error } = await client.rpc(approve ? 'approve_join_request' : 'deny_join_request', { p_id: id });
      if (error) fail(error);
    },
  };
}

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Grades, TypedGrades, TypedMark } from './targets';

/** Typed grades and marks against supabase/migrations/20270102000100_student_grades.sql. RLS gives a person only their own rows. */
interface GradesRow { scale: number; last: number | null; target: number | null; overall: number | null; overall_target: number | null; stage: number | null }
interface MarkRow { course_id: string; exam: string; got: number; max: number; target: number | null }
type Failed = { message: string; code?: string } | null;

/** PostgREST's answer for a table this server does not have yet. */
const noTable = (e: Failed) => e?.code === 'PGRST205' || e?.code === '42P01';
const check = (e: Failed) => {
  if (e) throw new Error(noTable(e) ? 'Saving grades is not switched on yet. Try again later.' : e.message);
};
const num = (v: number | null) => (v === null ? undefined : Number(v));

export function createGradesServer(client: SupabaseClient) {
  const me = async () => {
    const id = (await client.auth.getSession()).data.session?.user.id;
    if (!id) throw new Error('You are signed out. Sign in again to save this.');
    return id;
  };
  return {
    /** Null when this server has no tables for them yet. Marks come oldest first, so the last one for a subject is the newest. */
    async load(): Promise<TypedGrades | null> {
      const id = await me();
      const [g, m] = await Promise.all([
        client.from('student_grades').select('scale,last,target,overall,overall_target,stage').eq('user_id', id),
        client.from('student_marks').select('course_id,exam,got,max,target').eq('user_id', id).order('updated_at'),
      ]);
      if (noTable(g.error) || noTable(m.error)) return null;
      check(g.error);
      check(m.error);
      const row = (g.data as GradesRow[])[0];
      return {
        grades: row ? { scale: Number(row.scale), last: num(row.last), target: num(row.target), overall: num(row.overall), overallTarget: num(row.overall_target), stage: num(row.stage) } : null,
        marks: (m.data as MarkRow[]).map((r) => ({ subjectId: r.course_id, examName: r.exam, got: Number(r.got), max: Number(r.max), target: num(r.target) })),
      };
    },
    async saveGrades(g: Grades) {
      check((await client.from('student_grades').upsert({
        user_id: await me(), scale: g.scale, last: g.last ?? null, target: g.target ?? null, overall: g.overall ?? null,
        overall_target: g.overallTarget ?? null, stage: g.stage ?? null, updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' })).error);
    },
    async saveMark(m: TypedMark) {
      check((await client.from('student_marks').upsert({
        user_id: await me(), course_id: m.subjectId, exam: m.examName, got: m.got, max: m.max, target: m.target ?? null, updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id,course_id,exam' })).error);
    },
    async removeMark(m: Pick<TypedMark, 'subjectId' | 'examName'>) {
      check((await client.from('student_marks').delete().eq('user_id', await me()).eq('course_id', m.subjectId).eq('exam', m.examName)).error);
    },
  };
}

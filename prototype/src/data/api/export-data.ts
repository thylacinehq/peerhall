import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Every table that holds something about one person, the column that says whose it is, and (when one table is read by
 * two columns) the name its rows go under. RLS lets a person read only their own rows, or rows they can already see.
 * Found from the migrations: every table with a user column the person may read. Left out, because RLS gives the
 * person no read at all: chat_strikes, moderation_queue, ai_usage, client_errors (each is only ever read by the server).
 */
export const EXPORT_TABLES: [table: string, column: string, key?: string][] = [
  ['profiles', 'id'],
  ['class_members', 'user_id'],
  // Stage moves this person made (migration 20261217000100). Members read their own class's log.
  ['class_stage_changes', 'changed_by'],
  ['enrolments', 'user_id'],
  ['college_emails', 'user_id'],
  ['staff_roles', 'user_id'],
  ['consents', 'user_id'],
  // files.uploader_id is not readable by clients; the view answers it to the uploader (migration 20261214001320).
  ['files_shown', 'uploader_id'],
  ['file_removals', 'uploader_id'],
  ['file_flags', 'user_id'],
  ['tag_events', 'user_id'],
  ['page_placements', 'placed_by'],
  ['kept_answers', 'author_id'],
  ['class_items', 'created_by'],
  ['item_sightings', 'user_id'],
  ['item_flags', 'user_id'],
  // Class questions (migration 20261230000100). A pick names two people: who was asked, and who asked them.
  ['class_questions', 'author_id'],
  ['question_answers', 'author_id'],
  ['question_same_doubt', 'user_id'],
  ['question_helped', 'user_id'],
  ['question_checks', 'teacher_id'],
  ['question_picks', 'user_id', 'question_picks_received'],
  ['question_picks', 'asked_by', 'question_picks_sent'],
  ['question_reports', 'reporter_id'],
  ['class_reports', 'reporter_id'],
  ['timetable_entries', 'set_by'],
  ['timetable_history', 'changed_by'],
  ['join_requests', 'requester_id'],
  ['syllabus_requests', 'user_id'],
  ['proposals', 'proposer_id'],
  ['class_messages', 'author_id'],
  ['conversations', 'created_by'],
  ['conversation_members', 'user_id'],
  ['conversation_messages', 'author_id'],
  ['conversation_invites', 'invitee_id', 'conversation_invites_received'],
  ['conversation_invites', 'invited_by', 'conversation_invites_sent'],
  // Only the recipient may read the table; requests this person sent come from my_sent_requests() below.
  ['message_requests', 'recipient_id', 'message_requests_received'],
  ['chat_blocks', 'blocker_id'],
  ['chat_mutes', 'user_id'],
  ['chat_reports', 'reporter_id'],
  ['takedown_requests', 'requester_id'],
  ['grievances', 'user_id'],
  ['study_sessions', 'user_id'],
  ['study_blocks', 'user_id'],
  ['module_progress', 'user_id'],
  // Typed on the You page (migration 20270102000100).
  ['student_grades', 'user_id'],
  ['student_marks', 'user_id'],
];

/** Read through a function because RLS hides the table from this person, and the name the rows go under. */
export const EXPORT_RPCS: [fn: string, key: string][] = [['my_sent_requests', 'message_requests_sent']];

/** PostgREST's answer for a table or function this server does not have yet: nothing of theirs is in it. */
const notOnServer = (e: { code?: string; message?: string }) =>
  e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === '42P01' || e.code === '42883';

export interface DataExport {
  exportedAt: string;
  account: { id: string; email?: string };
  /** Rows by table. */
  data: Record<string, unknown[]>;
  /** Tables the server would not read this time. Empty when the export is whole. */
  missing: string[];
}

/**
 * Reads what the server holds about this person into one object. It never returns a partial export without saying so:
 * a table that failed is listed in `missing`, and if nothing could be read at all it throws, so the screen does not
 * hand over an empty file as if it were everything.
 */
export async function exportMyData(client: SupabaseClient, user: { id: string; email?: string }, now = new Date()): Promise<DataExport> {
  const data: Record<string, unknown[]> = {};
  const missing: string[] = [];
  let tablesFailed = 0;
  await Promise.all([
    ...EXPORT_TABLES.map(async ([table, column, key = table]) => {
      try {
        const { data: rows, error } = await client.from(table).select('*').eq(column, user.id);
        if (!error) data[key] = rows ?? [];
        else if (notOnServer(error)) data[key] = [];
        else (missing.push(key), tablesFailed++);
      } catch {
        missing.push(key);
        tablesFailed++;
      }
    }),
    ...EXPORT_RPCS.map(async ([fn, key]) => {
      try {
        const { data: rows, error } = await client.rpc(fn);
        if (!error) data[key] = Array.isArray(rows) ? rows : [];
        else if (notOnServer(error)) data[key] = [];
        else missing.push(key);
      } catch {
        missing.push(key);
      }
    }),
  ]);
  if (tablesFailed === EXPORT_TABLES.length) throw new Error('Could not reach the server. Check your connection and try again.');
  return { exportedAt: now.toISOString(), account: { id: user.id, email: user.email }, data, missing: missing.sort() };
}

import type { SupabaseClient } from '@supabase/supabase-js';

/** Every table that holds something about one person, and the column that says whose it is. RLS lets a person read only their own. */
export const EXPORT_TABLES: [table: string, column: string][] = [
  ['profiles', 'id'],
  ['class_members', 'user_id'],
  ['consents', 'user_id'],
  // files.uploader_id is not readable by clients; the view answers it to the uploader (migration 20261214001320).
  ['files_shown', 'uploader_id'],
  ['kept_answers', 'author_id'],
  ['class_messages', 'author_id'],
  ['conversation_messages', 'author_id'],
  ['message_requests', 'sender_id'],
  ['chat_blocks', 'blocker_id'],
  ['takedown_requests', 'requester_id'],
  ['grievances', 'user_id'],
  ['study_sessions', 'user_id'],
  ['study_blocks', 'user_id'],
  ['module_progress', 'user_id'],
  // TODO(after 20261215000010/000020 are applied): add ['college_emails', 'user_id'] and ['staff_roles', 'user_id'].
  // Not before: a table the server does not have yet would mark every export as incomplete.
];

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
  await Promise.all(
    EXPORT_TABLES.map(async ([table, column]) => {
      try {
        const { data: rows, error } = await client.from(table).select('*').eq(column, user.id);
        if (error) missing.push(table);
        else data[table] = rows ?? [];
      } catch {
        missing.push(table);
      }
    }),
  );
  if (missing.length === EXPORT_TABLES.length) throw new Error('Could not reach the server. Check your connection and try again.');
  return { exportedAt: now.toISOString(), account: { id: user.id, email: user.email }, data, missing: missing.sort() };
}

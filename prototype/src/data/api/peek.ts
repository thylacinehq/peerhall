import type { ClassPreview } from './types';

/**
 * peek_class(p_code) answers one row (or a one-row array) with the college, programme, term, group and
 * member count, and nothing else. The names below are the columns it is expected to return; a few
 * spellings are accepted so a small rename on the server does not blank the screen.
 */
type Raw = Record<string, unknown>;
const text = (r: Raw, ...keys: string[]): string => {
  for (const k of keys) {
    const v = r[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number') return String(v);
  }
  return '';
};

export function toClassPreview(data: unknown): ClassPreview | null {
  const row = (Array.isArray(data) ? data[0] : data) as Raw | null | undefined;
  if (!row || typeof row !== 'object') return null;
  const institution = text(row, 'institution', 'college_name', 'college');
  if (!institution) return null;
  const sem = text(row, 'semester');
  const count = Number(row.member_count ?? row.members ?? 0);
  return {
    institution,
    programme: text(row, 'programme', 'program_name', 'program'),
    termLabel: text(row, 'term_label') || (sem ? `Semester ${sem}` : ''),
    groupName: text(row, 'group_name', 'division'),
    memberCount: Number.isFinite(count) && count > 0 ? Math.floor(count) : 0,
  };
}

/** Postgres "function does not exist" and PostgREST "not in the schema cache". */
export const peekMissing = (e: { code?: string; message?: string }) =>
  e.code === '42883' || e.code === 'PGRST202' || /could not find the function|does not exist/i.test(e.message ?? '');

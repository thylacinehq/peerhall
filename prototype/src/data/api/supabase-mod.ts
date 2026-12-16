import type { SupabaseClient } from '@supabase/supabase-js';
import type { AccountHistory, CaseDetail, CaseKind, CaseSummary, Lane, ModApi } from './mod-types';
import { RESTORE_WAIT_DAYS } from '../legal-rules';

/**
 * The moderator console against supabase/migrations/20261214000700_moderator_console.sql (and 20261217000500, which
 * adds the takedown lane). Every function there checks the admin role itself; `access()` only decides whether to
 * show the screen. Objections are read straight from file_removals (admins may read every row) and restored with
 * admin_restore_file; a takedown is hidden while checked with admin_hide_for_takedown. Both write their own audit row.
 */
interface QueueRow {
  kind: CaseKind; ref: string; severity: number; due_at: string | null; created_at: string; label: string | null; reasons: string[] | null;
  report_count: number | null; category: string | null; source: string | null; lane?: Lane | null; hidden_at?: string | null;
}
interface AccountJson { name: string; suspended: boolean; muted_until: string | null; strikes_30d: number; strikes: { reason: string; at: string }[]; actions: { action: string; kind: CaseKind; note: string | null; at: string }[] }
interface CaseJson {
  kind: CaseKind; ref: string; body?: string | null; title?: string | null; context?: { who: 'author' | 'other'; body: string; at: string }[];
  reports?: { reason: string; details: string | null }[]; report_count?: number; category?: string | null; due_at?: string | null; requester?: string | null;
  file_title?: string | null; reasons?: string[]; reason?: string | null; account?: AccountJson | null;
  status?: string | null; target?: string | null; lane?: Lane | null; hide_due_at?: string | null; hidden_at?: string | null; channel?: 'account' | 'public' | null;
  has_file?: boolean | null; source?: string | null; state?: string | null; hidden?: boolean | null; item_kind?: string | null; file_kind?: string | null;
}
interface RemovalRow {
  id: string; lane: Lane; removed_at: string; objected_at: string; objection: string; file_id: string | null; uploader_id: string | null;
  file?: { title: string | null } | null;
}

const DAY = 86_400_000;
const must = <T>(r: { data: T | null; error: { message: string; code?: string } | null }): T => {
  if (r.error) throw Object.assign(new Error(r.error.code === '42501' ? 'Only moderators can do this.' : r.error.code === 'P0002' ? 'Someone already dealt with this case.' : r.error.message), { code: r.error.code });
  return r.data as T;
};

const account = (a: AccountJson | null | undefined): AccountHistory | undefined =>
  a ? { name: a.name, suspended: a.suspended, mutedUntil: a.muted_until ?? undefined, strikes30d: a.strikes_30d, strikes: a.strikes, actions: a.actions.map((x) => ({ ...x, note: x.note ?? undefined })) } : undefined;

const restoreFrom = (objectedAt: string) => new Date(Date.parse(objectedAt) + RESTORE_WAIT_DAYS * DAY).toISOString();
const REMOVAL_COLS = 'id,lane,removed_at,objected_at,objection,file_id,uploader_id';

export function createSupabaseMod(client: SupabaseClient): ModApi {
  /** Objections still waiting: the uploader objected and the file is not back yet. A failed read leaves them out. */
  const objections = async (): Promise<RemovalRow[]> => {
    const base = () => client.from('file_removals').select(`${REMOVAL_COLS},file:files(title)`).not('objected_at', 'is', null).is('restored_at', null);
    type Res = { data: unknown; error: { message: string } | null };
    let r: Res = await base().order('objected_at', { ascending: true });
    // Without the embedded title (an older PostgREST schema cache), ask for the row alone.
    if (r.error) r = await client.from('file_removals').select(REMOVAL_COLS).not('objected_at', 'is', null).is('restored_at', null).order('objected_at', { ascending: true });
    return r.error ? [] : ((r.data ?? []) as unknown as RemovalRow[]);
  };
  return {
    /** Moderators are admins: the JWT claim, or an admin row in staff_roles (migration 20261215000010). */
    async access() {
      const { data } = await client.auth.getSession();
      if (data.session?.user.app_metadata?.role === 'admin') return true;
      if (!data.session) return false;
      const r = await client.rpc('my_staff_role');
      return !r.error && r.data === 'admin';
    },
    async queue() {
      const [rows, objected] = await Promise.all([client.rpc('mod_queue'), objections()]);
      const cases = must<QueueRow[]>(rows).map((r): CaseSummary => ({
        kind: r.kind, ref: r.ref, severity: Math.min(3, Math.max(1, r.severity)) as 1 | 2 | 3, dueAt: r.due_at ?? undefined, createdAt: r.created_at,
        label: r.label ?? undefined, reasons: r.reasons ?? [], reportCount: r.report_count ?? 0, category: r.category ?? undefined, source: r.source ?? undefined,
        lane: r.lane ?? undefined, hiddenAt: r.hidden_at ?? undefined,
      }));
      return [
        ...cases,
        ...objected.map((o): CaseSummary => ({
          kind: 'objection', ref: o.id, severity: 2, createdAt: o.objected_at, label: o.file?.title ?? undefined, reasons: ['The uploader objected'],
          reportCount: 0, lane: o.lane, restoreFrom: restoreFrom(o.objected_at),
        })),
      ];
    },
    async open(kind, ref) {
      if (kind === 'objection') {
        const res = await client.from('file_removals').select(`${REMOVAL_COLS},file:files(title)`).eq('id', ref).limit(1);
        const r = must<RemovalRow[]>(res as unknown as { data: RemovalRow[] | null; error: { message: string; code?: string } | null });
        const o = r[0];
        if (!o) throw Object.assign(new Error('Someone already dealt with this case.'), { code: 'P0002' });
        return {
          kind, ref, title: o.file?.title ?? undefined, body: o.objection, context: [], reports: [], reportCount: 0, lane: o.lane,
          removedAt: o.removed_at, restoreFrom: restoreFrom(o.objected_at),
        };
      }
      const j = must<CaseJson>(await client.rpc('mod_open_case', { p_kind: kind, p_ref: ref }));
      const detail: CaseDetail = {
        kind, ref, body: j.body ?? j.reason ?? undefined, title: j.title ?? j.file_title ?? undefined, context: j.context ?? [],
        reports: (j.reports ?? []).map((r) => ({ reason: r.reason, details: r.details ?? undefined })), reportCount: j.report_count ?? 0,
        category: j.category ?? undefined, dueAt: j.due_at ?? undefined, requester: j.requester ?? undefined, account: account(j.account),
        lane: j.lane ?? undefined, hideDueAt: j.hide_due_at ?? undefined, hiddenAt: j.hidden_at ?? undefined, status: j.status ?? undefined,
        channel: j.channel ?? undefined, target: j.target ?? undefined, hasFile: j.has_file ?? undefined, source: j.source ?? undefined,
        state: j.state ?? undefined, hidden: j.hidden ?? undefined, itemKind: j.item_kind ?? undefined, fileKind: j.file_kind ?? undefined,
      };
      return detail;
    },
    async act(kind, ref, action, note) {
      const n = note?.trim() || null;
      if (action === 'hide') {
        if (kind !== 'takedown') throw new Error('Only a takedown can be hidden while it is checked.');
        must(await client.rpc('admin_hide_for_takedown', { p_request: ref }));
        return;
      }
      if (action === 'restore') {
        if (kind !== 'objection') throw new Error('Only an objection can restore a file.');
        must(await client.rpc('admin_restore_file', { p_removal: ref, p_note: n }));
        return;
      }
      must(await client.rpc('mod_act', { p_kind: kind, p_ref: ref, p_action: action, p_note: n }));
    },
  };
}

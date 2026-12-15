import type { SupabaseClient } from '@supabase/supabase-js';
import type { AccountHistory, CaseDetail, CaseKind, CaseSummary, ModApi } from './mod-types';

/**
 * The moderator console against supabase/migrations/20261214000700_moderator_console.sql. Every function there
 * checks the admin role itself; `access()` only decides whether to show the screen.
 */
interface QueueRow { kind: CaseKind; ref: string; severity: number; due_at: string | null; created_at: string; label: string | null; reasons: string[] | null; report_count: number | null; category: string | null; source: string | null }
interface AccountJson { name: string; suspended: boolean; muted_until: string | null; strikes_30d: number; strikes: { reason: string; at: string }[]; actions: { action: string; kind: CaseKind; note: string | null; at: string }[] }
interface CaseJson {
  kind: CaseKind; ref: string; body?: string | null; title?: string | null; context?: { who: 'author' | 'other'; body: string; at: string }[];
  reports?: { reason: string; details: string | null }[]; report_count?: number; category?: string | null; due_at?: string | null; requester?: string | null;
  file_title?: string | null; reasons?: string[]; reason?: string | null; account?: AccountJson | null;
}

const must = <T>(r: { data: T | null; error: { message: string; code?: string } | null }): T => {
  if (r.error) throw Object.assign(new Error(r.error.code === '42501' ? 'Only moderators can do this.' : r.error.code === 'P0002' ? 'Someone already dealt with this case.' : r.error.message), { code: r.error.code });
  return r.data as T;
};

const account = (a: AccountJson | null | undefined): AccountHistory | undefined =>
  a ? { name: a.name, suspended: a.suspended, mutedUntil: a.muted_until ?? undefined, strikes30d: a.strikes_30d, strikes: a.strikes, actions: a.actions.map((x) => ({ ...x, note: x.note ?? undefined })) } : undefined;

export function createSupabaseMod(client: SupabaseClient): ModApi {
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
      return must<QueueRow[]>(await client.rpc('mod_queue')).map((r): CaseSummary => ({
        kind: r.kind, ref: r.ref, severity: Math.min(3, Math.max(1, r.severity)) as 1 | 2 | 3, dueAt: r.due_at ?? undefined, createdAt: r.created_at,
        label: r.label ?? undefined, reasons: r.reasons ?? [], reportCount: r.report_count ?? 0, category: r.category ?? undefined, source: r.source ?? undefined,
      }));
    },
    async open(kind, ref) {
      const j = must<CaseJson>(await client.rpc('mod_open_case', { p_kind: kind, p_ref: ref }));
      const detail: CaseDetail = {
        kind, ref, body: j.body ?? j.reason ?? undefined, title: j.title ?? j.file_title ?? undefined, context: j.context ?? [],
        reports: (j.reports ?? []).map((r) => ({ reason: r.reason, details: r.details ?? undefined })), reportCount: j.report_count ?? 0,
        category: j.category ?? undefined, dueAt: j.due_at ?? undefined, requester: j.requester ?? undefined, account: account(j.account),
      };
      return detail;
    },
    async act(kind, ref, action, note) {
      must(await client.rpc('mod_act', { p_kind: kind, p_ref: ref, p_action: action, p_note: note?.trim() || null }));
    },
  };
}

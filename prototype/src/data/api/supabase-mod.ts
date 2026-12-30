import type { SupabaseClient } from '@supabase/supabase-js';
import type { AccountHistory, CaseDetail, CaseKind, CaseSummary, Lane, ModApi } from './mod-types';
import { RESTORE_WAIT_DAYS } from '../legal-rules';

/**
 * The moderator console against supabase/migrations/20261214000700_moderator_console.sql (and 20261217000500, which
 * adds the takedown lane). Every function there checks the admin role itself; `access()` only decides whether to
 * show the screen. Waiting objections are listed from file_removals (admins may read every row), opened with
 * mod_open_objection (which writes the 'view' row), restored with admin_restore_file and closed with the file still
 * down by mod_keep_down (migration 20261217000500). A takedown is hidden while checked with admin_hide_for_takedown.
 * Each writes its own audit row. On a server without that migration, an objection opens from the table directly.
 * Grievances (migration 20261217100000) come from mod_grievance_queue (no text), open with mod_open_grievance (which
 * writes the 'view' row) and move with mod_grievance_act. On a server without it the queue simply has no grievances.
 */
interface QueueRow {
  kind: CaseKind; ref: string; severity: number; due_at: string | null; created_at: string; label: string | null; reasons: string[] | null;
  report_count: number | null; category: string | null; source: string | null; lane?: Lane | null; hidden_at?: string | null;
  ai_verdict?: string | null;
}
interface AccountJson { name: string; suspended: boolean; muted_until: string | null; strikes_30d: number; strikes: { reason: string; at: string }[]; actions: { action: string; kind: CaseKind; note: string | null; at: string }[] }
interface CaseJson {
  kind: CaseKind; ref: string; body?: string | null; title?: string | null; context?: { who: 'author' | 'other'; body: string; at: string }[];
  reports?: { reason: string; details: string | null }[]; report_count?: number; category?: string | null; due_at?: string | null; requester?: string | null;
  file_title?: string | null; reasons?: string[]; reason?: string | null; account?: AccountJson | null;
  status?: string | null; target?: string | null; lane?: Lane | null; hide_due_at?: string | null; hidden_at?: string | null; channel?: 'account' | 'public' | null;
  has_file?: boolean | null; source?: string | null; state?: string | null; hidden?: boolean | null; item_kind?: string | null; file_kind?: string | null;
  ai_verdict?: string | null;
}
interface ObjectionJson { ref: string; lane: Lane; removed_at: string; objected_at: string; objection: string; file_title: string | null; account?: AccountJson | null }
interface RemovalRow {
  id: string; lane: Lane; removed_at: string; objected_at: string; objection: string; file_id: string | null; uploader_id: string | null;
  file?: { title: string | null } | null;
}

interface GrievanceRow {
  ref: string; category: string; status: string; created_at: string; ack_due_at: string; resolve_due_at: string; due_at: string;
  acknowledged_at: string | null; has_reply: boolean;
}
interface GrievanceJson {
  ref: string; category: string; body: string; status: string; created_at: string; ack_due_at: string; resolve_due_at: string;
  acknowledged_at: string | null; response: string | null; contact: string | null; signed_in: boolean;
}
const grievanceCase = (g: GrievanceRow): CaseSummary => ({
  kind: 'grievance', ref: g.ref, severity: 2, dueAt: g.due_at, createdAt: g.created_at, reasons: [], reportCount: 0, category: g.category,
  ackDueAt: g.ack_due_at, resolveDueAt: g.resolve_due_at, ...(g.acknowledged_at ? { acknowledgedAt: g.acknowledged_at } : {}), hasReply: g.has_reply,
});

const DAY = 86_400_000;
const must = <T>(r: { data: T | null; error: { message: string; code?: string } | null }): T => {
  if (r.error) throw Object.assign(new Error(r.error.code === '42501' ? 'Only moderators can do this.' : r.error.code === 'P0002' ? 'Someone already dealt with this case.' : r.error.message), { code: r.error.code });
  return r.data as T;
};

const account = (a: AccountJson | null | undefined): AccountHistory | undefined =>
  a ? { name: a.name, suspended: a.suspended, mutedUntil: a.muted_until ?? undefined, strikes30d: a.strikes_30d, strikes: a.strikes, actions: a.actions.map((x) => ({ ...x, note: x.note ?? undefined })) } : undefined;

/** The server has no such function yet (PostgREST: not in its schema cache). */
const missingFn = (e: { code?: string } | null) => e?.code === 'PGRST202';
const restoreFrom = (objectedAt: string) => new Date(Date.parse(objectedAt) + RESTORE_WAIT_DAYS * DAY).toISOString();
const REMOVAL_COLS = 'id,lane,removed_at,objected_at,objection,file_id,uploader_id';

export function createSupabaseMod(client: SupabaseClient): ModApi {
  /**
   * Objections still waiting: the uploader objected, the file is not back and nobody kept it down. A failed read
   * leaves them out. Tried narrowest first: without the kept_down_at column (migration 20261217000500 not applied)
   * every objection is still waiting; without the embedded title (an older PostgREST schema cache) the row comes alone.
   */
  const objections = async (): Promise<RemovalRow[]> => {
    type Res = { data: unknown; error: { message: string } | null };
    let r: Res = { data: null, error: { message: 'not read' } };
    for (const [cols, kept] of [[`${REMOVAL_COLS},file:files(title)`, true], [REMOVAL_COLS, true], [`${REMOVAL_COLS},file:files(title)`, false], [REMOVAL_COLS, false]] as const) {
      let b = client.from('file_removals').select(cols).not('objected_at', 'is', null).is('restored_at', null);
      if (kept) b = b.is('kept_down_at', null);
      r = await b.order('objected_at', { ascending: true });
      if (!r.error) break;
    }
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
      const [rows, objected, griev] = await Promise.all([client.rpc('mod_queue'), objections(), client.rpc('mod_grievance_queue')]);
      const cases = must<QueueRow[]>(rows).map((r): CaseSummary => ({
        kind: r.kind, ref: r.ref, severity: Math.min(3, Math.max(1, r.severity)) as 1 | 2 | 3, dueAt: r.due_at ?? undefined, createdAt: r.created_at,
        label: r.label ?? undefined, reasons: r.reasons ?? [], reportCount: r.report_count ?? 0, category: r.category ?? undefined, source: r.source ?? undefined,
        lane: r.lane ?? undefined, hiddenAt: r.hidden_at ?? undefined, ...(r.ai_verdict ? { aiVerdict: r.ai_verdict } : {}),
      }));
      return [
        ...cases,
        ...objected.map((o): CaseSummary => ({
          kind: 'objection', ref: o.id, severity: 2, createdAt: o.objected_at, label: o.file?.title ?? undefined, reasons: ['The uploader objected'],
          reportCount: 0, lane: o.lane, restoreFrom: restoreFrom(o.objected_at),
        })),
        // Only a server without the function (migration 20261217100000 not applied) leaves grievances out. Any other
        // failed read shows as an error with a retry: they carry legal due times, so "nothing waiting" must be true.
        ...(missingFn(griev.error) ? [] : (must<GrievanceRow[] | null>(griev) ?? []).map(grievanceCase)),
      ];
    },
    async open(kind, ref) {
      if (kind === 'grievance') {
        const g = must<GrievanceJson>(await client.rpc('mod_open_grievance', { p_grievance: ref }));
        return {
          kind, ref, body: g.body, context: [], reports: [], reportCount: 0, category: g.category, status: g.status,
          dueAt: g.acknowledged_at ? g.resolve_due_at : g.ack_due_at, ackDueAt: g.ack_due_at, resolveDueAt: g.resolve_due_at,
          acknowledgedAt: g.acknowledged_at ?? undefined, response: g.response ?? undefined, contact: g.contact ?? undefined, signedIn: g.signed_in,
        };
      }
      if (kind === 'objection') {
        const opened = await client.rpc('mod_open_objection', { p_removal: ref });
        if (!missingFn(opened.error)) {
          const j = must<ObjectionJson>(opened);
          return {
            kind, ref, title: j.file_title ?? undefined, body: j.objection, context: [], reports: [], reportCount: 0, lane: j.lane,
            removedAt: j.removed_at, restoreFrom: restoreFrom(j.objected_at), account: account(j.account),
          };
        }
        // Older server: read the row directly (no audit row there; the migration adds it).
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
        ...(j.ai_verdict ? { aiVerdict: j.ai_verdict } : {}),
      };
      return detail;
    },
    async act(kind, ref, action, note) {
      const n = note?.trim() || null;
      if (kind === 'grievance' || action === 'acknowledge' || action === 'reply' || action === 'resolve') {
        if (kind !== 'grievance' || !(action === 'acknowledge' || action === 'reply' || action === 'resolve')) throw new Error('That step is not for this case.');
        must(await client.rpc('mod_grievance_act', { p_grievance: ref, p_action: action, p_note: n }));
        return;
      }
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
      if (action === 'keep_down') {
        if (kind !== 'objection') throw new Error('Only an objection can keep a file down.');
        if (!n) throw new Error('A note is required to keep the file down.');
        const r = await client.rpc('mod_keep_down', { p_removal: ref, p_note: n });
        if (missingFn(r.error)) throw new Error('This server cannot close an objection yet. It needs the latest update.');
        must(r);
        return;
      }
      must(await client.rpc('mod_act', { p_kind: kind, p_ref: ref, p_action: action, p_note: n }));
    },
  };
}

import type { SupabaseClient } from '@supabase/supabase-js';

export interface Call {
  table: string;
  ops: [string, ...unknown[]][];
}

type Result = { data: unknown; error: { message: string; code?: string } | null };

/**
 * A recording stand-in for the Supabase client. Each `from(table)` call becomes a chain whose steps are
 * logged; awaiting the chain resolves with whatever `tables` holds for that table (or the `respond` hook).
 * No network, no real PostgREST: it proves what the adapter asks for, not what the server answers.
 */
export function fakeClient(
  tables: Record<string, unknown[]>,
  opts: { idTokenError?: object; userId?: string | null; respond?: (c: Call) => Result | undefined; rpc?: (fn: string, args: unknown) => Result; verifyError?: object; userError?: object } = {},
) {
  const calls: Call[] = [];
  const rpcCalls: { fn: string; args: unknown }[] = [];
  const userId = opts.userId === undefined ? 'u1' : opts.userId;
  const resolve = (c: Call): Result => {
    const custom = opts.respond?.(c);
    if (custom) return custom;
    let rows = tables[c.table] ?? [];
    // The syllabus is one table read at two depths, so this table (only) honours is(col,null) and in(col,[...]).
    if (c.table === 'syllabus_nodes') {
      for (const [n, col, v] of c.ops) {
        if (n === 'is' && v === null) rows = rows.filter((r) => (r as Record<string, unknown>)[col as string] == null);
        if (n === 'in') rows = rows.filter((r) => (v as unknown[]).includes((r as Record<string, unknown>)[col as string]));
      }
    }
    if (c.ops.some(([n]) => n === 'single')) return { data: rows[0] ?? { id: 'new-id' }, error: null };
    if (c.ops.some(([n]) => n === 'insert' || n === 'delete' || n === 'update') && !c.ops.some(([n]) => n === 'select')) return { data: null, error: null };
    return { data: rows, error: null };
  };
  const client = {
    from(table: string) {
      const call: Call = { table, ops: [] };
      calls.push(call);
      const chain: unknown = new Proxy(
        {},
        {
          get(_t, prop: string) {
            if (prop === 'then') return (ok: (r: Result) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(resolve(call)).then(ok, bad);
            return (...args: unknown[]) => (call.ops.push([prop, ...args]), chain);
          },
        },
      );
      return chain;
    },
    rpc(fn: string, args: unknown) {
      rpcCalls.push({ fn, args });
      return Promise.resolve(opts.rpc?.(fn, args) ?? { data: 'class-1', error: null });
    },
    auth: {
      getSession: async () => ({ data: { session: userId ? { user: { id: userId } } : null } }),
      signInWithOtp: async (a: unknown) => ((client.auth as { otp?: unknown }).otp = a, { error: null }),
      signInWithOAuth: async (a: unknown) => ((client.auth as { oauth?: unknown }).oauth = a, { error: null }),
      signInWithIdToken: async (a: unknown) => ((client.auth as { idToken?: unknown }).idToken = a, { error: opts.idTokenError ?? null }),
      verifyOtp: async (a: unknown) => ((client.auth as { verify?: unknown }).verify = a, { error: opts.verifyError ?? null }),
      getUser: async () => ({ error: opts.userError ?? null }),
      signOut: async () => ({ error: null }),
    },
  };
  return { client: client as unknown as SupabaseClient, calls, rpcCalls, raw: client };
}

export const ops = (c: Call) => c.ops.map(([n, ...a]) => `${n}(${a.map((x) => JSON.stringify(x)).join(',')})`);
export const callsTo = (calls: Call[], table: string) => calls.filter((c) => c.table === table);

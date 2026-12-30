import { claimDevice, clearUserDevice } from '../signout-clear';
import { useEffect, useState } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { explain } from './errors';
import { exportMyData } from './export-data';
import { reachTheTeam, type MyGrievance } from '../grievance';
import { createSupabaseClasses } from './supabase-classes';
import { accountWasDeleted, markAccountGone, markSignedIn, markSignedOutByUser, normalizeCode, sessionDead, userGone, wasDropped } from '../../features/auth/onboarding';

/** Sign-in, sign-out and the class join step, over a Supabase client. */
export function createAuthApi(client: SupabaseClient) {
  const redirect = () => `${window.location.origin}${import.meta.env.BASE_URL}`;
  return {
    getSession: async (): Promise<Session | null> => (await client.auth.getSession()).data.session,
    onChange(cb: (s: Session | null) => void) {
      const { data } = client.auth.onAuthStateChange((_e, s) => cb(s));
      return () => data.subscription.unsubscribe();
    },
    /**
     * Sends a six-digit code, not a link: one flow for the browser and the desktop app, and a mail scanner
     * cannot use it up. The email templates must print {{ .Token }}. Creates the account on first use.
     */
    async sendEmailCode(email: string) {
      const { error } = await client.auth.signInWithOtp({ email: email.trim() });
      if (error) throw error;
    },
    /** Checks the code from the email. On success the session is set and onChange fires. */
    async verifyEmailCode(email: string, token: string) {
      const { error } = await client.auth.verifyOtp({ email: email.trim(), token: token.trim(), type: 'email' });
      if (error) throw error;
    },
    async signInWithGoogle(redirectTo = redirect()) {
      const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
      if (error) throw error;
    },
    /** Finishes Google Identity Services sign-in: `nonce` is the RAW nonce whose SHA-256 hex was given to Google. */
    async signInWithGoogleIdToken(credential: string, nonce: string) {
      const { error } = await client.auth.signInWithIdToken({ provider: 'google', token: credential, nonce });
      if (error) throw error;
    },
    /** Ends THIS device only: the other devices stay signed in. */
    async signOut() {
      markSignedOutByUser();
      await clearUserDevice();
      await client.auth.signOut({ scope: 'local' });
    },
    /** Ends every device this person is signed in on, this one included. Falls back to this device if the server cannot be reached. */
    async signOutEverywhere() {
      markSignedOutByUser();
      await clearUserDevice();
      const { error } = await client.auth.signOut({ scope: 'global' });
      if (error) await client.auth.signOut({ scope: 'local' });
    },
    /** Asks the server whether this person still exists. A live token can outlast a deleted account by up to an hour. */
    async userStatus(): Promise<'ok' | 'gone' | 'revoked' | 'unknown'> {
      const { error } = await client.auth.getUser();
      if (!error) return 'ok';
      return userGone(error) ? 'gone' : sessionDead(error) ? 'revoked' : 'unknown';
    },
    /**
     * The signed-in person's team role (migration 20261215000010): 'admin', 'developer' or null for everyone else.
     * Throws when the server cannot answer, so a caller that gates on it can fail closed.
     */
    async staffRole(): Promise<StaffRole | null> {
      const { data, error } = await client.rpc('my_staff_role');
      if (error) throw new Error(explain(new Error(error.message)));
      return data === 'admin' || data === 'developer' ? data : null;
    },
    /** Drops the stored session on this device without a server call. */
    async dropLocalSession(opts: { keepMarker?: boolean } = {}) {
      if (!opts.keepMarker) markSignedOutByUser();
      await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    },
    /** The display name on the profile, or '' when none is set yet. */
    async profileName(userId: string): Promise<string> {
      const { data, error } = await client.from('profiles').select('display_name').eq('id', userId).limit(1);
      if (error) throw error;
      return ((data?.[0] as { display_name?: string } | undefined)?.display_name ?? '').trim();
    },
    async setName(userId: string, name: string) {
      const { error } = await client.from('profiles').update({ display_name: name.trim() }).eq('id', userId);
      if (error) throw new Error(explain(new Error(error.message)));
    },
    /**
     * Deletes the account through the delete-account Edge Function (it erases the data, empties Storage, then removes
     * the sign-in; a SQL-only delete cannot while the person owns stored files), then drops this browser's session.
     * `deleteShared` is the deletion screen's choice: false (default) keeps files shared with a class, detached.
     * Throws before touching the session if the server refused. The server erases in steps and each one can be run
     * again, so the way out of a part-way delete is to try again. A retry after a delete that did finish
     * (the app gave up waiting, the server did not) is refused as "not signed in": if the account is really gone,
     * that counts as done, not as an error.
     */
    async deleteAccount(opts: { deleteShared?: boolean } = {}) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const slow = new Promise<never>((_, no) => {
        timer = setTimeout(() => no(new Error(DELETE_SLOW)), DELETE_WAIT_MS);
      });
      try {
        const { error } = await Promise.race([client.functions.invoke('delete-account', { body: { deleteShared: opts.deleteShared === true } }), slow]);
        if (error && !(await alreadyGone(client, error))) throw new Error(await deleteFailure(error));
      } finally {
        clearTimeout(timer);
      }
      await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    },
    /** Everything the server holds about the signed-in person, as one object for a download. */
    async exportMyData() {
      const { data, error } = await client.auth.getUser();
      if (error || !data.user) throw new Error(error ? explain(error) : 'Your sign-in has expired. Sign in again.');
      return exportMyData(client, { id: data.user.id, email: data.user.email });
    },
    /** Sends a problem or complaint to the people who run Peerhall (the grievances table). Needs a signed-in account. */
    /** Files it and returns the row id, which the sender can quote (the grievances_read policy lets them read their own). */
    async fileGrievance(g: { category: 'content' | 'privacy' | 'account' | 'other'; body: string; contact?: string }): Promise<string | null> {
      const { data } = await client.auth.getSession();
      const userId = data.session?.user.id;
      if (!userId) throw new Error('Sign in to send this.');
      const { data: row, error } = await client
        .from('grievances')
        .insert({ user_id: userId, category: g.category, body: g.body.trim(), contact_email: g.contact?.trim() || null })
        .select('id')
        .single();
      if (error) throw new Error(explain(new Error(error.message)));
      return (row as { id?: string } | null)?.id ?? null;
    },
    /**
     * The signed-in person's own grievances, newest first, with status, due times and the team's reply (the
     * grievances_read policy returns own rows only). Signed out: none.
     */
    async myGrievances(): Promise<MyGrievance[]> {
      const { data } = await client.auth.getSession();
      const userId = data.session?.user.id;
      if (!userId) return [];
      const { data: rows, error } = await client
        .from('grievances')
        .select('id,category,body,status,created_at,ack_due_at,resolve_due_at,acknowledged_at,resolved_at,response')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw new Error(explain(new Error(error.message)));
      type Row = { id: string; category: MyGrievance['category']; body: string; status: MyGrievance['status']; created_at: string; ack_due_at: string; resolve_due_at: string; acknowledged_at: string | null; resolved_at: string | null; response: string | null };
      return ((rows ?? []) as Row[]).map((r) => ({
        id: r.id, category: r.category, body: r.body, status: r.status, createdAt: r.created_at, ackDueAt: r.ack_due_at, resolveDueAt: r.resolve_due_at,
        acknowledgedAt: r.acknowledged_at ?? undefined, resolvedAt: r.resolved_at ?? undefined, response: r.response ?? undefined,
      }));
    },
    /** True when the signed-in person already belongs to a class. */
    async hasClass(userId: string): Promise<boolean> {
      const { data, error } = await client.from('class_members').select('class_id').eq('user_id', userId).limit(1);
      if (error) throw error;
      return (data?.length ?? 0) > 0;
    },
    /** join_class(p_code): returns the class id. Errors become sentences a student can act on. */
    async joinClass(code: string): Promise<string> {
      const { data, error } = await client.rpc('join_class', { p_code: normalizeCode(code) });
      if (error) throw new Error(joinMessage(error));
      // A wrong or expired code comes back as null (the server counts it as a miss), not as an error.
      if (!data) throw new Error(joinMessage({ code: 'P0002' }));
      return data as string;
    },
    /** peek_class(p_code): what the code opens, before anyone signs in. Null when the code is wrong or expired. */
    async peekClass(code: string): Promise<ClassPreview | null> {
      const { data, error } = await client.rpc('peek_class', { p_code: code.trim() });
      if (error) throw new Error(joinMessage(error));
      const r = (data as PeekRow[] | null)?.[0];
      return r ? { institution: r.institution, programme: r.programme, termLabel: r.term_label, group: r.group_name, members: Number(r.member_count) } : null;
    },
    /** create_class: any signed-in adult starts a class. Returns the class id. (The Start your class screens use `classes`.) */
    async createClass(a: { collegeId: string; programId: string; semester: number; division?: string }): Promise<string> {
      const { data, error } = await client.rpc('create_class', {
        p_college: a.collegeId, p_program: a.programId, p_semester: a.semester, p_division: a.division ?? '',
      });
      if (error) throw new Error(joinMessage(error));
      return data as string;
    },
    /** Start your class: the lists, the duplicate check, create_class, request_to_join and approving. */
    classes: createSupabaseClasses(client),
    /** rotate_invite_code: any member. Returns the new code; the old one stops working. */
    async rotateInviteCode(classId: string): Promise<string> {
      const { data, error } = await client.rpc('rotate_invite_code', { p_class: classId });
      if (error) throw new Error(joinMessage(error));
      return data as string;
    },
  };
}
export const DELETE_WAIT_MS = 25_000;
/**
 * The app stopped waiting; the server may still be working, or may have stopped after some steps. So never "nothing
 * was deleted": the honest line is that it may be part-way, and trying again finishes it.
 */
export const DELETE_SLOW = 'Deleting is taking too long, so the app stopped waiting. It may have stopped part-way. Check your connection and try again to finish.';
/** Some steps may have run (the server got the request, then failed or went quiet). Trying again finishes it. */
export const DELETE_PART_WAY = 'Your account may be part-way deleted. Some of your data may already be gone. Try again to finish. If it keeps failing, wait a few minutes and try once more.';
/** The connection failed: the request may never have arrived, or it arrived and the answer was lost. */
export const DELETE_DROPPED = 'The connection dropped. If the request got through, your account may be part-way deleted. Check your connection and try again to finish.';
export const DELETE_UNAVAILABLE =
  `Deleting an account from the app is not switched on yet. Nothing was deleted and you are still signed in. To have it deleted now, ${reachTheTeam()}.`;
type FnError = { name?: string; message: string; context?: unknown };
type FnResponse = { status?: number; json?: () => Promise<{ error?: string; step?: string }> };
/**
 * The function answers { error, step } in its body; the client library only says "non-2xx". A function that is not
 * deployed answers 404. Only two cases can promise that nothing was deleted: the function is not there (404), and
 * the very first step (step "data", one SQL call that either runs whole or not at all) failed. Anything else may
 * have stopped after some steps.
 */
export async function deleteFailure(e: FnError): Promise<string> {
  const res = e.context as FnResponse | undefined;
  if (e.name === 'FunctionsFetchError' || /failed to fetch|networkerror|load failed/i.test(e.message)) return DELETE_DROPPED;
  if (res?.status === 404) return DELETE_UNAVAILABLE;
  // The function checks the sign-in before it touches anything.
  if (res?.status === 401) return 'Your sign-in has expired, so nothing was deleted. Sign in again, then delete from your notebook.';
  let step: string | undefined;
  try {
    step = (await res?.json?.())?.step;
  } catch { /* no body: treat as part-way */ }
  if (step === 'data') return 'The server could not delete your account. Nothing was deleted and you are still signed in. Try again in a few minutes.';
  return DELETE_PART_WAY;
}

/**
 * True when a failed delete call failed because the account no longer exists: the function answers 401 for a sign-in
 * whose user is gone, which happens when an earlier try finished after the app stopped waiting. Asks the auth
 * server directly, so a 401 for any other reason (an expired session) is still an error.
 */
async function alreadyGone(client: SupabaseClient, e: FnError): Promise<boolean> {
  const res = e.context as FnResponse | undefined;
  if (res?.status !== 401) return false;
  try {
    const { error } = await client.auth.getUser();
    return userGone(error);
  } catch {
    return false;
  }
}
interface PeekRow { institution: string; programme: string; term_label: string; group_name: string; member_count: number | string }
export interface ClassPreview { institution: string; programme: string; termLabel: string; group: string; members: number }

export type AuthApi = ReturnType<typeof createAuthApi>;
/** Peerhall's own team. admin (the founder) > developer. Everyone else has no role. */
export type StaffRole = 'admin' | 'developer';

export function joinMessage(e: { code?: string; message?: string }): string {
  if (e.code === 'P0002') return 'That code does not match a class. Check it with someone in your class.';
  if (e.code === '42501') return 'That class is at a different college from the one on your account.';
  if (e.code === '28000') return 'Your sign-in has expired. Sign in again.';
  if (e.code === 'PH001') return 'Confirm you are 18 or older and accept the terms first.';
  if (e.code === 'PH002') return `This account is suspended. To ask about it, ${reachTheTeam()}.`;
  if (e.code === '54000') return 'Too many tries. Wait a little and try again.';
  if (e.code === '23505') return 'This class already exists. Ask a classmate for the link.';
  return explain(e.message ? new Error(e.message) : undefined);
}

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  /** There was a session on this device and it is gone: it ran out, or it was ended elsewhere. */
  | { status: 'expired' }
  /** The server says this account no longer exists. */
  | { status: 'deleted' }
  | { status: 'needsClass'; userId: string; email?: string; needsName: boolean; suggestedName: string }
  | { status: 'ready'; userId: string; email?: string }
  | { status: 'error'; message: string };

/** The auth state for the whole app. `needsClass` means signed in but not in a class yet. */
export function useAuth(auth: AuthApi | null): AuthState & { refresh: () => void } {
  const [state, setState] = useState<AuthState>({ status: auth ? 'loading' : 'signedOut' });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!auth) return;
    let live = true;
    // The server will not honour the stored session (ended elsewhere, refresh token used up): clear it here and say so.
    const endedElsewhere = async () => {
      // Keep the "was signed in" marker so the null session that follows reads as a dropped one, not a chosen sign-out.
      await auth.dropLocalSession({ keepMarker: true });
      if (live) setState({ status: 'expired' });
    };
    // At start the stored session arrives twice at once, from getSession and from onChange: check it once. Later events
    // for the same session check again, so one that hung or failed is not the last word.
    let checked: { token?: string; at: number } | undefined;
    const settle = async (s: Session | null) => {
      if (s?.access_token && checked?.token === s.access_token && Date.now() - checked.at < 1000) return;
      checked = { token: s?.access_token, at: Date.now() };
      if (!s) return live && setState({ status: accountWasDeleted() ? 'deleted' : wasDropped() ? 'expired' : 'signedOut' });
      try {
        const status = await auth.userStatus();
        if (status === 'gone') {
          markAccountGone();
          await clearUserDevice();
          await auth.dropLocalSession();
          return live && setState({ status: 'deleted' });
        }
        if (status === 'revoked') return await endedElsewhere();
        markSignedIn();
        await claimDevice(s.user.id);
        const has = await auth.hasClass(s.user.id);
        if (!live) return;
        if (has) return setState({ status: 'ready', userId: s.user.id, email: s.user.email });
        // A profile read that fails must not block joining: skip the name step instead.
        const name = await auth.profileName(s.user.id).catch(() => 'unknown');
        const meta = s.user.user_metadata as { full_name?: string; name?: string } | undefined;
        if (live) setState({ status: 'needsClass', userId: s.user.id, email: s.user.email, needsName: name === '', suggestedName: (meta?.full_name ?? meta?.name ?? '').trim() });
      } catch (e) {
        if (sessionDead(e as Error)) return void (await endedElsewhere());
        if (live) setState({ status: 'error', message: explain(e) });
      }
    };
    setState({ status: 'loading' });
    void auth.getSession().then(settle, (e: Error) => (sessionDead(e) ? endedElsewhere() : live && setState({ status: 'error', message: explain(e) })));
    const off = auth.onChange((s) => void settle(s));
    return () => {
      live = false;
      off();
    };
  }, [auth, tick]);

  return { ...state, refresh: () => setTick((t) => t + 1) };
}

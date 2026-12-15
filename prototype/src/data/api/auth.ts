import { clearOnSignOut } from '../signout-clear';
import { useEffect, useState } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { explain } from './errors';
import { exportMyData } from './export-data';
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
      clearOnSignOut();
      await client.auth.signOut({ scope: 'local' });
    },
    /** Ends every device this person is signed in on, this one included. Falls back to this device if the server cannot be reached. */
    async signOutEverywhere() {
      markSignedOutByUser();
      clearOnSignOut();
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
     * Throws before touching the session if the server refused, so nothing is half-deleted.
     */
    async deleteAccount(opts: { deleteShared?: boolean } = {}) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const slow = new Promise<never>((_, no) => {
        timer = setTimeout(() => no(new Error(DELETE_SLOW)), DELETE_WAIT_MS);
      });
      try {
        const { error } = await Promise.race([client.functions.invoke('delete-account', { body: { deleteShared: opts.deleteShared === true } }), slow]);
        if (error) throw new Error(await deleteFailure(error));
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
export const DELETE_SLOW = 'Deleting is taking too long, so it was stopped. Nothing was deleted and you are still signed in. Check your connection and try again.';
export const DELETE_UNAVAILABLE =
  'Deleting an account from the app is not switched on yet. Nothing was deleted and you are still signed in. To have it deleted now, write to the grievance officer (the address is on the privacy page).';
/** The function answers { error } in its body; the client library only says "non-2xx". A function that is not deployed answers 404. */
export async function deleteFailure(e: { name?: string; message: string; context?: unknown }): Promise<string> {
  const res = e.context as { status?: number; json?: () => Promise<{ error?: string }> } | undefined;
  if (e.name === 'FunctionsFetchError' || /failed to fetch|networkerror|load failed/i.test(e.message)) return 'Could not reach the server. Nothing was deleted and you are still signed in. Check your connection and try again.';
  if (res?.status === 404) return DELETE_UNAVAILABLE;
  try {
    const body = await res?.json?.();
    if (body?.error) return body.error;
  } catch { /* fall through */ }
  if (res?.status && res.status >= 500) return 'The server could not finish deleting your account. Nothing was deleted and you are still signed in. Try again in a few minutes.';
  return e.message === 'Edge Function returned a non-2xx status code' ? 'The account could not be deleted. Nothing was deleted and you are still signed in. Try again later.' : explain(new Error(e.message));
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
  if (e.code === 'PH002') return 'This account is suspended. To ask about it, write to the grievance officer (the address is on the privacy page).';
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
    const settle = async (s: Session | null) => {
      if (!s) return live && setState({ status: accountWasDeleted() ? 'deleted' : wasDropped() ? 'expired' : 'signedOut' });
      try {
        const status = await auth.userStatus();
        if (status === 'gone') {
          markAccountGone();
          await auth.dropLocalSession();
          return live && setState({ status: 'deleted' });
        }
        if (status === 'revoked') return await endedElsewhere();
        markSignedIn();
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

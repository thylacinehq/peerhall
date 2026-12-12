import { useEffect, useState } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { explain } from './errors';
import { accountWasDeleted, markAccountGone, markSignedIn, markSignedOutByUser, normalizeCode, userGone, wasDropped } from '../../features/auth/onboarding';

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
    async signOut() {
      markSignedOutByUser();
      const { error } = await client.auth.signOut();
      if (error) throw error;
    },
    /** Asks the server whether this person still exists. A live token can outlast a deleted account by up to an hour. */
    async userStatus(): Promise<'ok' | 'gone' | 'unknown'> {
      const { error } = await client.auth.getUser();
      if (!error) return 'ok';
      return userGone(error) ? 'gone' : 'unknown';
    },
    /** Drops the stored session on this device without a server call. */
    async dropLocalSession() {
      markSignedOutByUser();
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
     * Erases the account on the server (delete_my_account), then drops this browser's session.
     * Throws before touching the session if the server refused, so nothing is half-deleted.
     */
    async deleteAccount() {
      const { error } = await client.rpc('delete_my_account');
      if (error) throw new Error(explain(new Error(error.message)));
      await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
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
      return data as string;
    },
  };
}
export type AuthApi = ReturnType<typeof createAuthApi>;

export function joinMessage(e: { code?: string; message?: string }): string {
  if (e.code === 'P0002') return 'That code does not match a class. Check it with someone in your class.';
  if (e.code === '42501') return 'That class is at a different college from the one on your account.';
  if (e.code === '28000') return 'Your sign-in has expired. Sign in again.';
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
    const settle = async (s: Session | null) => {
      if (!s) return live && setState({ status: accountWasDeleted() ? 'deleted' : wasDropped() ? 'expired' : 'signedOut' });
      try {
        if ((await auth.userStatus()) === 'gone') {
          markAccountGone();
          await auth.dropLocalSession();
          return live && setState({ status: 'deleted' });
        }
        markSignedIn();
        const has = await auth.hasClass(s.user.id);
        if (!live) return;
        if (has) return setState({ status: 'ready', userId: s.user.id, email: s.user.email });
        // A profile read that fails must not block joining: skip the name step instead.
        const name = await auth.profileName(s.user.id).catch(() => 'unknown');
        const meta = s.user.user_metadata as { full_name?: string; name?: string } | undefined;
        if (live) setState({ status: 'needsClass', userId: s.user.id, email: s.user.email, needsName: name === '', suggestedName: (meta?.full_name ?? meta?.name ?? '').trim() });
      } catch (e) {
        if (live) setState({ status: 'error', message: explain(e) });
      }
    };
    setState({ status: 'loading' });
    void auth.getSession().then(settle, (e: Error) => live && setState({ status: 'error', message: explain(e) }));
    const off = auth.onChange((s) => void settle(s));
    return () => {
      live = false;
      off();
    };
  }, [auth, tick]);

  return { ...state, refresh: () => setTick((t) => t + 1) };
}

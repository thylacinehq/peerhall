import { useEffect, useState } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { explain } from './errors';

/** Sign-in, sign-out and the class join step, over a Supabase client. */
export function createAuthApi(client: SupabaseClient) {
  const redirect = () => `${window.location.origin}${import.meta.env.BASE_URL}`;
  return {
    getSession: async (): Promise<Session | null> => (await client.auth.getSession()).data.session,
    onChange(cb: (s: Session | null) => void) {
      const { data } = client.auth.onAuthStateChange((_e, s) => cb(s));
      return () => data.subscription.unsubscribe();
    },
    /** Sends a one-time link. Creates the account on first use. */
    async signInWithEmail(email: string, redirectTo = redirect()) {
      const { error } = await client.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo } });
      if (error) throw error;
    },
    async signInWithGoogle(redirectTo = redirect()) {
      const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
      if (error) throw error;
    },
    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw error;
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
      const { data, error } = await client.rpc('join_class', { p_code: code.trim() });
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
    /** create_class: any signed-in adult starts a class. Returns the class id. */
    async createClass(a: { collegeId: string; programId: string; semester: number; division?: string }): Promise<string> {
      const { data, error } = await client.rpc('create_class', {
        p_college: a.collegeId, p_program: a.programId, p_semester: a.semester, p_division: a.division ?? '',
      });
      if (error) throw new Error(joinMessage(error));
      return data as string;
    },
    /** rotate_invite_code: any member. Returns the new code; the old one stops working. */
    async rotateInviteCode(classId: string): Promise<string> {
      const { data, error } = await client.rpc('rotate_invite_code', { p_class: classId });
      if (error) throw new Error(joinMessage(error));
      return data as string;
    },
  };
}
interface PeekRow { institution: string; programme: string; term_label: string; group_name: string; member_count: number | string }
export interface ClassPreview { institution: string; programme: string; termLabel: string; group: string; members: number }

export type AuthApi = ReturnType<typeof createAuthApi>;

export function joinMessage(e: { code?: string; message?: string }): string {
  if (e.code === 'P0002') return 'That code does not match a class. Check it with your class rep.';
  if (e.code === '42501') return 'That class is at a different college from the one on your account.';
  if (e.code === '28000') return 'Your sign-in has expired. Sign in again.';
  if (e.code === 'PH001') return 'Confirm you are 18 or older and accept the terms first.';
  if (e.code === 'PH002') return 'This account is suspended. You can send us a grievance from the sign-in screen.';
  if (e.code === '54000') return 'Too many tries. Wait a little and try again.';
  if (e.code === '23505') return 'This class already exists. Ask a classmate for the link.';
  return explain(e.message ? new Error(e.message) : undefined);
}

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'needsClass'; userId: string; email?: string }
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
      if (!s) return live && setState({ status: 'signedOut' });
      try {
        const has = await auth.hasClass(s.user.id);
        if (live) setState({ status: has ? 'ready' : 'needsClass', userId: s.user.id, email: s.user.email });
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

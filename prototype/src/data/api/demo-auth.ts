import { clearUserDevice } from '../signout-clear';
import type { Session } from '@supabase/supabase-js';
import type { AuthApi, ClassPreview, StaffRole } from './auth';
import { createDemoClasses } from './demo-classes';
import { demoGrievances } from './demo-grievances';
import type { MyGrievance } from '../grievance';
import { markSignedIn, markSignedOutByUser, normalizeCode, pendingCode, rememberCode, type StorageLike } from '../../features/auth/onboarding';

/**
 * A pretend sign-in for the public demo, so anyone can walk the real first-run flow: welcome, age and
 * terms, Google or an email code, name, "is this your class?", then the app. Nothing leaves the browser.
 * Every screen is the one a real student sees; only this object differs from the Supabase one.
 */
export const DEMO_CODE = 'DEMO1234';
const KEY = 'peerhall-demo-session';

interface Stored {
  id: string;
  email: string;
  name: string;
  /** The name Google would have given; empty for the email route. */
  suggested: string;
  joined: boolean;
}

const local = (): StorageLike | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export function createDemoAuth(st: StorageLike | null = local()) {
  const listeners = new Set<(s: Session | null) => void>();
  const read = (): Stored | null => {
    try {
      const raw = st?.getItem(KEY);
      return raw ? (JSON.parse(raw) as Stored) : null;
    } catch {
      return null;
    }
  };
  const write = (s: Stored | null) => {
    try {
      if (s) st?.setItem(KEY, JSON.stringify(s));
      else st?.removeItem(KEY);
    } catch {
      /* private mode: the demo still works for this visit */
    }
  };
  const session = (s: Stored | null): Session | null =>
    s ? ({ access_token: 'demo', user: { id: s.id, email: s.email, user_metadata: { full_name: s.suggested } } } as unknown as Session) : null;
  const emit = () => {
    const s = session(read());
    listeners.forEach((cb) => cb(s));
  };
  const signIn = (email: string, suggested: string) => {
    write({ id: 'demo-user', email, name: '', suggested, joined: false });
    // The demo class is the one to join, so the next screen is "is this your class?".
    if (!pendingCode()) rememberCode(DEMO_CODE);
    markSignedIn();
    // Let the calling screen finish its own state update before the gate moves on.
    setTimeout(emit, 0);
  };
  const markJoined = () => {
    const s = read();
    if (s) write({ ...s, joined: true });
  };
  const classes = createDemoClasses(st, markJoined, () => read()?.email);
  const preview: ClassPreview = { institution: 'Periyar College of Engineering', programme: 'Computer Science and Engineering', termLabel: 'Semester 5', group: 'Division B', members: 58 };

  const demo = {
    /** Screens use this to say "this is the demo" where a real email would be sent. */
    demo: true as const,
    getSession: async () => session(read()),
    onChange(cb: (s: Session | null) => void) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    async sendEmailCode(email: string) {
      if (!email.trim()) throw new Error('Enter your email address.');
    },
    async verifyEmailCode(email: string, token: string) {
      if (!/^\d{6}$/.test(token.trim())) throw new Error('Enter the 6 digits. In the demo any 6 digits work.');
      signIn(email.trim(), '');
    },
    async signInWithGoogle() {
      signIn('demo.student@example.com', 'Asha Menon');
    },
    /** The demo has no Google; the panel never calls this because `demo` is set. */
    async signInWithGoogleIdToken(_credential: string, _nonce: string) {
      signIn('demo.student@example.com', 'Asha Menon');
    },
    async signOut() {
      markSignedOutByUser();
      await clearUserDevice();
      write(null);
      emit();
    },
    async signOutEverywhere() {
      markSignedOutByUser();
      await clearUserDevice();
      write(null);
      emit();
    },
    userStatus: async (): Promise<'ok' | 'gone' | 'revoked' | 'unknown'> => 'ok',
    /**
     * The demo has no accounts and no data to protect, so whoever opens it is treated as the team; a gate here would
     * only lock the team out of its own demo. Set the demo staff role to 'none' in localStorage to see the notice.
     */
    staffRole: async (): Promise<StaffRole | null> => {
      try {
        if (st?.getItem('peerhall-demo-staff') === 'none') return null;
      } catch {
        /* storage blocked: treat as the team */
      }
      return 'developer';
    },
    async dropLocalSession(_opts: { keepMarker?: boolean } = {}) {
      write(null);
    },
    profileName: async (_userId?: string) => read()?.name ?? '',
    async setName(_userId: string, name: string) {
      const s = read();
      if (s) write({ ...s, name: name.trim() });
    },
    /** `deleteShared` is the deletion screen's choice; the demo holds no shared files, so it only accepts it. */
    async deleteAccount(opts: { deleteShared?: boolean } = {}) {
      demo.lastDeleteShared = opts.deleteShared === true;
      write(null);
    },
    /** What the last deleteAccount call asked for. Demo only; lets a test see the choice arrive. */
    lastDeleteShared: undefined as boolean | undefined,
    /** The demo holds nothing on a server; the Me page downloads the device's own data instead. */
    exportMyData: async () => ({ exportedAt: new Date().toISOString(), account: { id: 'demo', email: read()?.email }, data: {} as Record<string, unknown[]>, missing: [] as string[] }),
    /** The demo sends nothing anywhere. */
    // The demo sends nothing off the device: it keeps the message in memory, so My reports and the demo moderator
    // console can show it (demo-grievances.ts). A reload forgets it.
    fileGrievance: async (g: { category: 'content' | 'privacy' | 'account' | 'other'; body: string; contact?: string }): Promise<string | null> =>
      demoGrievances.add(g),
    myGrievances: async (): Promise<MyGrievance[]> =>
      demoGrievances.all().filter((g) => g.mine).map(({ mine: _m, contact: _c, ...g }) => g),
    hasClass: async (_userId?: string) => read()?.joined ?? false,
    async joinClass(code: string) {
      const made = classes.classIdForCode(normalizeCode(code));
      if (!made && normalizeCode(code).toUpperCase() !== DEMO_CODE) throw new Error(`That code does not match a class. In the demo, use ${DEMO_CODE}.`);
      markJoined();
      return made ?? 'demo-class';
    },
    peekClass: async (code: string) => (normalizeCode(code).toUpperCase() === DEMO_CODE ? preview : null),
    async createClass(a: { collegeId: string; programId: string; semester: number; division?: string }): Promise<string> {
      return (await classes.createClass({ collegeId: a.collegeId, programId: a.programId, stage: a.semester, division: a.division ?? '' })).classId;
    },
    /** Start your class: lists, duplicate check, create, ask to join. */
    classes,
    async rotateInviteCode(): Promise<string> {
      return DEMO_CODE;
    },
  };
  return demo satisfies AuthApi;
}

export const isDemoAuth = (a: unknown): boolean => !!a && typeof a === 'object' && (a as { demo?: boolean }).demo === true;

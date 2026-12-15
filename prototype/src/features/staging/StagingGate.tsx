import { useEffect, useState, type ReactNode } from 'react';
import type { StaffRole } from '../../data/api/auth';
import { LoadingBar } from '../../ui/QueryView';
import { Centered, Wordmark } from '../auth/Centered';

/**
 * Staging only (built in when VITE_STAGING_TOUR=1; production never downloads it, and tailwind.config.js leaves this
 * folder out of production CSS, so every class here is one the app already uses).
 *
 * The staging site is for the team: after sign-in it asks the server for the person's role (my_staff_role, migration
 * 20261215000100). admin and developer go through; anyone else gets a calm notice pointing at the real Peerhall and a
 * way to sign out. If the role cannot be read it fails closed, with a retry. The legal pages never reach this gate
 * (AuthGate opens them first), so they stay readable here too.
 */
export const PRODUCT_URL = 'https://peerhall.pages.dev';

export type GateState = 'checking' | 'team' | 'outside' | 'error';

/** One question to the server, turned into what the gate shows. Never throws. */
export async function checkTeam(staffRole: () => Promise<StaffRole | null>): Promise<GateState> {
  try {
    return (await staffRole()) ? 'team' : 'outside';
  } catch {
    return 'error';
  }
}

interface GateAuth {
  staffRole: () => Promise<StaffRole | null>;
  signOut: () => Promise<void>;
}

export function StagingGate({ auth, userId, children }: { auth: GateAuth; userId: string; children: ReactNode }) {
  const [state, setState] = useState<GateState>('checking');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setState('checking');
    void checkTeam(() => auth.staffRole()).then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, [auth, userId, tick]);
  return (
    <StagingGateView state={state} onRetry={() => setTick((t) => t + 1)} onSignOut={() => void auth.signOut()}>
      {children}
    </StagingGateView>
  );
}

export function StagingGateView({ state, onRetry, onSignOut, children }: { state: GateState; onRetry: () => void; onSignOut: () => void; children: ReactNode }) {
  if (state === 'team') return <>{children}</>;
  if (state === 'checking') {
    return (
      <Centered>
        <LoadingBar done={0} total={0} label="Checking your access" what="Checking your access" />
      </Centered>
    );
  }
  const signOut = (
    <button type="button" onClick={onSignOut} className="btn btn-secondary mt-3 h-11 w-full justify-center text-[14px]">
      Sign out
    </button>
  );
  if (state === 'error') {
    return (
      <Centered>
        <p className="text-[14px] font-semibold">Access could not be checked</p>
        <p className="mt-1 text-[13px] text-ink-2">This test site is for the Peerhall team, and we could not confirm your account just now.</p>
        <button type="button" onClick={onRetry} className="btn btn-primary mt-3 h-11 w-full justify-center text-[14px]">
          Try again
        </button>
        {signOut}
      </Centered>
    );
  }
  return (
    <Centered>
      <div data-testid="staging-notice">
        <Wordmark />
        <h1 className="mt-5 text-[24px] font-semibold leading-tight tracking-[-0.02em]">This is the Peerhall team&rsquo;s test site.</h1>
        <p className="mt-1.5 text-[13.5px] text-ink-2">
          Peerhall itself is at{' '}
          <a href={PRODUCT_URL} className="font-semibold underline">
            peerhall.pages.dev
          </a>
          .
        </p>
        <a href={PRODUCT_URL} className="btn btn-primary mt-5 h-11 w-full justify-center text-[14px]">
          Open Peerhall
        </a>
        {signOut}
      </div>
    </Centered>
  );
}

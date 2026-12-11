import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { auth as authApi } from '../../data/api';
import { useAuth, type AuthApi } from '../../data/api/auth';
import { LoadingBar } from '../../ui/QueryView';
import { JoinClass } from './JoinClass';
import { SignIn } from './SignIn';
import { Centered } from './Centered';

/** Pages anyone may read without an account: the terms and the privacy notice. */
const OPEN = ['/terms', '/privacy'];

/**
 * In supabase mode the app opens only for a signed-in person who belongs to a class. In demo mode
 * there is no `authApi`, and this renders its children untouched.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  return authApi ? <Gate auth={authApi}>{children}</Gate> : <>{children}</>;
}

function Gate({ auth, children }: { auth: AuthApi; children: ReactNode }) {
  const state = useAuth(auth);
  const { pathname } = useLocation();
  if (OPEN.includes(pathname)) return <>{children}</>;
  switch (state.status) {
    case 'ready':
      return <>{children}</>;
    case 'loading':
      return (
        <Centered>
          <LoadingBar done={0} total={0} label="Checking your sign-in" what="Checking your sign-in" />
        </Centered>
      );
    case 'error':
      return (
        <Centered>
          <p className="text-[14px] font-semibold">Sign-in could not be checked</p>
          <p className="mt-1 text-[13px] text-ink-2">{state.message}</p>
          <button onClick={state.refresh} className="btn btn-secondary mt-3">
            Try again
          </button>
        </Centered>
      );
    case 'needsClass':
      return <JoinClass auth={auth} email={state.email} onJoined={state.refresh} />;
    default:
      return <SignIn auth={auth} />;
  }
}

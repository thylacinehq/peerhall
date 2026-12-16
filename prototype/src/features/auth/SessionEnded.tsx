import { useNavigate } from 'react-router';
import type { AuthApi } from '../../data/api/auth';
import { Centered, Wordmark } from './Centered';
import { SignInPanel } from './SignInPanel';
import { clearAccountGone, markSignedOutByUser, sharedFilesWereDeleted } from './onboarding';
import { REAL } from '../../data/mode';

/** L1. There was a session on this device and it is gone. Sign back in and land on the same page. */
export function SessionExpired({ auth }: { auth: AuthApi }) {
  return (
    <Centered left>
      <Wordmark />
      <h1 className="anim-appear mt-6 text-[24px] font-semibold leading-tight tracking-[-0.02em]">You were signed out</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">Your sign-in ran out, or it was ended on another device. Sign in again to carry on. Anything saved on this device is still here.</p>
      <div className="anim-appear mt-5 rounded-tile border border-rule bg-sheet p-5">
        <SignInPanel auth={auth} />
      </div>
      <button onClick={() => { markSignedOutByUser(); window.location.reload(); }} className="hit mt-4 text-[12.5px] font-semibold text-ink-2 underline hoverable:text-ink">
        Use a different account
      </button>
    </Centered>
  );
}

/** L3. The server says this account is gone. Says what went and what stayed, then offers a clean start. */
export function AccountDeleted() {
  const navigate = useNavigate();
  const restart = () => {
    clearAccountGone();
    navigate('/');
    window.location.reload();
  };
  const sharedGone = sharedFilesWereDeleted();
  return (
    <Centered left>
      <Wordmark />
      <h1 className="anim-appear mt-6 text-[24px] font-semibold leading-tight tracking-[-0.02em]">Your account is deleted</h1>
      <p className="mt-1.5 text-[13.5px] text-ink-2">You are signed out. You can start again with a new account whenever you like.</p>
      <div className="anim-appear mt-5 rounded-tile border border-rule bg-sheet p-5 text-[14px] leading-snug">
        <h2 className="text-[13px] font-semibold">Deleted</h2>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-2">
          <li>Your name, sign-in and notebook.</li>
          {!REAL && <li>Your practice history.</li>}
          <li>Files you uploaded that you did not share.</li>
          {sharedGone && <li>Files you shared with your class.</li>}
        </ul>
        <h2 className="mt-4 text-[13px] font-semibold">Stays</h2>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-2">
          {!REAL && <li>Answers your class kept, with your name removed.</li>}
          {!sharedGone && <li>Files you shared with your class, shown as from a former member.</li>}
          <li>Takedown reports, for 3 years.</li>
          <li>Anything the law says we must keep.</li>
        </ul>
      </div>
      <button onClick={restart} className="btn btn-secondary mt-5 w-full justify-center">
        Back to the start
      </button>
    </Centered>
  );
}

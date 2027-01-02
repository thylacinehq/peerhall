import { useState } from 'react';
import { auth } from '../../data/api';
import { wipeThisDevice } from '../../data/wipe';
import { markAccountGone } from '../auth/onboarding';
import { Link } from 'react-router';
import { Sheet } from '../../ui/Sheet';
import { ErrorLine } from '../../ui/Feedback';
import { REAL } from '../../data/mode';

/** Confirm step for deleting the account. On a real account it asks the server first and, only if that works, clears this device too. If the server fails, the message says whether anything may already be gone, and trying again finishes the job. */
export function DeleteAccountSheet({ onClose }: { onClose: () => void }) {
  const [deleteShared, setDeleteShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      // Server first: if it refuses, keep the local copy so nothing is half-deleted.
      if (auth) await auth.deleteAccount({ deleteShared });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The account could not be deleted. Try again.');
      setBusy(false);
      return;
    }
    const restart = () => {
      // Signed-in accounts see the goodbye page next; the flag is set after the wipe because the wipe clears our own keys.
      if (auth) markAccountGone(undefined, deleteShared);
      window.location.assign(import.meta.env.BASE_URL);
    };
    wipeThisDevice().then(restart, restart);
  };
  return (
    <Sheet
      title="Delete your account?"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          {/* The safe choice takes focus, so a tired Enter keeps the account. */}
          <button onClick={onClose} disabled={busy} data-autofocus className="btn btn-secondary flex-1">
            Keep my account
          </button>
          <button onClick={() => void go()} disabled={busy} className="btn btn-danger flex-1">
            {busy ? 'Deleting' : 'Delete everything'}
          </button>
        </div>
      }
    >
      <div className="space-y-4 px-5 py-4 text-[14px] leading-snug">
        <p>This cannot be undone. You will be signed out.</p>
        {error && (
          <div className="space-y-1.5">
            <ErrorLine id="delete-err" message={error} />
            <Link to="/help?about=account" className="btn btn-tertiary -ml-2 h-8 px-2 text-[13px]">Get help with this</Link>
          </div>
        )}
        <label className="flex items-start gap-3 rounded-[14px] border border-rule bg-paper p-3.5">
          <input type="checkbox" checked={deleteShared} onChange={(e) => setDeleteShared(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-[var(--verdigris)]" />
          <span>
            <span className="block font-semibold text-ink">Also delete the files I shared with my class</span>
            <span className="mt-0.5 block text-[13px] text-ink-2">If you leave this off, files you shared stay for your class, shown as from a former member.</span>
          </span>
        </label>
        <div>
          <h3 className="text-[13px] font-semibold">Deleted</h3>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-2">
            <li>Your name, sign-in and notebook.</li>
            <li>The grades and marks you typed in.</li>
            {!REAL && <li>Your practice history.</li>}
            <li>Files you uploaded that you did not share.</li>
            {deleteShared && <li>Files you shared with your class.</li>}
            <li>Everything Peerhall saved on this device.</li>
          </ul>
        </div>
        <div>
          <h3 className="text-[13px] font-semibold">Stays</h3>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-2">
            {!REAL && <li>Answers your class kept. Your name is removed from them.</li>}
            {!deleteShared && <li>Files you shared with your class, shown as from a former member.</li>}
            <li>Takedown reports, for 3 years.</li>
            <li>Anything the law says we must keep.</li>
          </ul>
        </div>
      </div>
    </Sheet>
  );
}

import { useState } from 'react';
import type { AuthApi } from '../../data/api/auth';
import { explain } from '../../data/api/errors';
import { Centered } from './Centered';

/** The join step: anyone already in the class shares its code, and join_class() puts the student in it. */
export function JoinClass({ auth, email, onJoined }: { auth: AuthApi; email?: string; onJoined: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await auth.joinClass(code);
      onJoined();
    } catch (e) {
      setError(explain(e));
      setBusy(false);
    }
  };

  return (
    <Centered>
      <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">Join your class</h1>
      <p className="mt-1 text-[13px] text-ink-2">Anyone already in your class can share its 8-character code. It puts you in the class timetable and the class files.</p>
      <form
        className="mt-6 rounded-tile border border-rule bg-sheet p-5 text-left"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label htmlFor="jc-code" className="label-caps text-ink-3">
          Join code
        </label>
        <input
          id="jc-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          maxLength={32}
          placeholder="a1b2c3d4"
          className="mt-2 h-11 w-full rounded-full border border-rule bg-paper px-4 font-mono text-[14px] outline-none placeholder:text-[var(--ph)] focus:border-verdigris"
        />
        <button type="submit" disabled={busy || code.trim().length < 4} className="btn btn-primary mt-3 w-full justify-center">
          {busy ? 'Joining' : 'Join class'}
        </button>
        {error && (
          <p role="alert" className="mt-3 text-[13px] text-copper-ink">
            {error}
          </p>
        )}
      </form>
      <p className="mt-4 text-[12px] text-ink-3">
        {email ? `Signed in as ${email}. ` : ''}
        <button onClick={() => void auth.signOut().then(onJoined)} className="hit font-semibold text-ink-2 underline hover:text-ink">
          Sign out
        </button>
      </p>
    </Centered>
  );
}

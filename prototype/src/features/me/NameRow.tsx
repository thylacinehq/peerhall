import { useState } from 'react';
import { auth } from '../../data/api';
import { explain } from '../../data/api/errors';
import { ErrorLine } from '../../ui/Feedback';
import { NAME_MAX, nameProblem } from './me-logic';

/**
 * The name the class sees, changed in place. Checked here first (2 to 60 letters), then saved to the account.
 * Says "Saved" when it worked and keeps the typed name with the reason when it did not.
 */
export function NameRow({ name, onSaved }: { name: string; onSaved: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const problem = nameProblem(draft);
  const shown = (tried && problem) || error;

  const save = async () => {
    setTried(true);
    if (problem) return;
    setBusy(true);
    setError(null);
    try {
      const s = await auth.getSession();
      if (!s) throw new Error('You are signed out. Sign in again to change your name.');
      await auth.setName(s.user.id, draft);
      onSaved(draft.trim());
      setEditing(false);
      setSaved(true);
    } catch (e) {
      setError(`Not saved. ${explain(e)}`);
    } finally {
      setBusy(false);
    }
  };

  if (!editing) {
    return (
      <>
        <p className="me-name">{name || <span className="text-ink-2">No name yet</span>}</p>
        <p role="status" className="mt-2.5 text-[13.5px] text-ink-2">
          {saved ? <span className="anim-appear font-semibold text-ink">Saved.</span> : name ? 'This is what your class sees.' : 'Your class sees no name for you yet.'}
        </p>
        <button
          onClick={() => {
            setDraft(name);
            setTried(false);
            setError(null);
            setSaved(false);
            setEditing(true);
          }}
          className="btn btn-secondary mt-4"
        >
          {name ? 'Change name' : 'Add your name'}
        </button>
      </>
    );
  }
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <input
        id="me-name"
        aria-label="Your name"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          setError(null);
        }}
        autoFocus
        autoComplete="name"
        maxLength={NAME_MAX}
        aria-invalid={!!shown || undefined}
        aria-describedby="me-name-err"
        className="me-name"
      />
      <ErrorLine id="me-name-err" message={shown || null} className="mt-2.5" />
      {!shown && <p className="mt-2.5 text-[13.5px] text-ink-2">This is what your class sees.</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="btn btn-secondary">
          {busy ? 'Saving' : 'Save'}
        </button>
        <button type="button" disabled={busy} onClick={() => setEditing(false)} className="btn btn-tertiary">
          Cancel
        </button>
      </div>
    </form>
  );
}

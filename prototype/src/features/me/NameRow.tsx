import { useState } from 'react';
import { auth } from '../../data/api';
import { explain } from '../../data/api/errors';
import { ErrorLine } from '../../ui/Feedback';
import { field } from '../auth/Centered';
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
      <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 py-4">
        <div className="min-w-0 max-w-read flex-1 basis-[16rem]">
          <p className="text-[14px] font-semibold">Your name</p>
          <p className="text-[12.5px] leading-snug text-ink-2">{name ? `Your class sees "${name}".` : 'You have not set a name yet.'}</p>
          {saved && (
            <p role="status" className="anim-appear text-[12.5px] font-semibold text-ink">
              Saved.
            </p>
          )}
        </div>
        <button
          onClick={() => {
            setDraft(name);
            setTried(false);
            setError(null);
            setSaved(false);
            setEditing(true);
          }}
          className="btn btn-secondary"
        >
          Change name
        </button>
      </li>
    );
  }
  return (
    <li className="py-4">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label htmlFor="me-name" className="text-[14px] font-semibold">
          Your name
        </label>
        <input
          id="me-name"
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
          className={`${field} mt-2 ${shown ? 'border-bad' : ''}`}
        />
        <ErrorLine id="me-name-err" message={shown || null} className="mt-2" />
        <div className="mt-2 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={() => setEditing(false)} className="btn btn-tertiary">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn btn-primary">
            {busy ? 'Saving' : 'Save'}
          </button>
        </div>
      </form>
    </li>
  );
}

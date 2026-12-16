import { useId, useState } from 'react';
import { Link } from 'react-router';
import { Sheet } from './Sheet';
import { showToast } from './Toast';
import { ErrorLine } from './Feedback';

/**
 * "Flag for review": asks a moderator to look at someone else's file or notice (wrong subject, spam, not for this
 * class). It lands in the moderator queue (flag_file, flag_item). It is not the legal complaint: copyright and
 * "this is about me" go to the Report form, which has deadlines in law. The sheet says so and links there.
 */
export function FlagSheet({ what, reportTo, onSend, onClose }: { what: 'file' | 'notice'; reportTo?: string; onSend: (reason?: string) => Promise<void>; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const send = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSend(reason.trim() || undefined);
      onClose();
      showToast({ text: 'Flagged. A moderator will look at it.' });
    } catch (e) {
      setError((e as Error).message || 'Could not send the flag. Try again.');
      setBusy(false);
    }
  };
  return (
    <Sheet
      title={`Flag this ${what} for review`}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button onClick={() => void send()} disabled={busy} className="btn btn-primary">{busy ? 'Sending' : 'Flag'}</button>
        </div>
      }
    >
      <form className="px-5 py-4" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <label htmlFor={id} className="text-[13px] font-semibold">What is wrong with it? (optional)</label>
        <input id={id} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus placeholder="Wrong subject, spam, not for this class" className="mt-1.5 h-11 w-full rounded-ctl border border-rule bg-paper px-3 text-[14px] outline-none focus:border-verdigris" />
        <p className="mt-2 text-[12.5px] text-ink-3">
          A moderator looks at it. The person who posted it is not told it was you.
          {reportTo && (
            <>
              {' '}For copyright, or something about you, use{' '}
              <Link to={reportTo} onClick={onClose} className="text-verdigris-ink hoverable:underline">Report</Link> instead.
            </>
          )}
        </p>
        <ErrorLine id={`${id}-err`} message={error} />
      </form>
    </Sheet>
  );
}

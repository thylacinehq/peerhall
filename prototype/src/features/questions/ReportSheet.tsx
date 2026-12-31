import { useId, useState } from 'react';
import { explain } from '../../data/api/errors';
import { ErrorLine } from '../../ui/Feedback';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/Toast';

/** The words shown, and the moderation queue's own word where it has one. */
const REASONS: [label: string, code?: string][] = [['It is not about studying', 'off_topic'], ['It is rude or unkind', 'harassment'], ['It gives out private contact details', 'contact_details'], ['It is spam', 'spam'], ['It is wrong and could mislead'], ['Something else']];

/** Report a question or an answer to the moderators. The reason is one tap; a line of detail is optional. */
export function ReportSheet({ what, onSend, onClose }: { what: 'question' | 'answer'; onSend: (reason: string) => Promise<void>; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [more, setMore] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const send = async () => {
    if (busy) return;
    if (!reason) return setError('Pick what is wrong with it.');
    setBusy(true);
    setError(null);
    try {
      const code = REASONS.find(([l]) => l === reason)?.[1];
      await onSend(more.trim() || !code ? [reason, more.trim()].filter(Boolean).join('. ') : code);
      onClose();
      showToast({ text: 'Reported. A moderator will look at it.' });
    } catch (e) {
      setError(explain(e));
      setBusy(false);
    }
  };
  return (
    <Sheet
      title={`Report this ${what}`}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button onClick={() => void send()} disabled={busy} className="btn btn-primary">{busy ? 'Sending' : 'Report'}</button>
        </div>
      }
    >
      <form className="px-5 py-4" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <fieldset aria-describedby={`${id}-e`}>
          <legend className="text-[13px] font-semibold">What is wrong with it?</legend>
          {REASONS.map(([r]) => (
            <label key={r} className="flex min-h-11 items-center gap-3 text-[14px]">
              <input type="radio" name={id} checked={reason === r} onChange={() => (setReason(r), setError(null))} />
              {r}
            </label>
          ))}
        </fieldset>
        <label htmlFor={`${id}-m`} className="mt-2 block text-[13px] font-semibold">Anything to add? (optional)</label>
        <input id={`${id}-m`} value={more} onChange={(e) => setMore(e.target.value)} maxLength={300} className="mt-1.5 h-11 w-full rounded-ctl border border-rule bg-paper px-3 text-[14px] outline-none focus:border-verdigris" />
        <p className="mt-2 text-[12.5px] text-ink-3">A moderator looks at it. The person who wrote it is not told it was you.</p>
        <ErrorLine id={`${id}-e`} message={error} />
      </form>
    </Sheet>
  );
}

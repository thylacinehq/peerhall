import { useEffect, useState } from 'react';
import { api, auth } from '../../data/api';
import type { JoinRequest } from '../../data/api/classes-types';
import { explain } from '../../data/api/errors';
import { clearNewClass, inviteLink, inviteText, loadNewClass, whatsappShare } from '../auth/classStart';
import { Icon } from '../../ui/Icon';
import { subjects } from '../../data/store';
import { REAL } from '../../data/mode';

/**
 * Shown on Today for the first days of a class this person started: the invite link, copy, WhatsApp, and what to
 * do while nobody else is here. Gone once dismissed, or after a week.
 */
export function NewClassCard({ onHide }: { onHide?: () => void } = {}) {
  const [rec, setRec] = useState(() => loadNewClass());
  const [copied, setCopied] = useState(false);
  // The record only says this person started the class. Ask the server how many are in it now, so the card never
  // says "first one here" to someone whose classmates already joined.
  const [members, setMembers] = useState<number | null>(null);
  useEffect(() => {
    if (!rec) return;
    let live = true;
    api.peekClass(rec.code).then((p) => live && p && setMembers(p.memberCount), () => undefined);
    return () => {
      live = false;
    };
  }, [rec]);
  if (!rec) return null;
  const others = members !== null && members > 1 ? members - 1 : 0;
  const noSubjects = REAL && subjects().length === 0;
  const link = inviteLink(rec.code, window.location.origin, import.meta.env.BASE_URL);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copy this link', link);
    }
  };
  return (
    <section aria-labelledby="new-class-h" className="anim-appear mt-6 rounded-tile border border-rule bg-sheet p-5 lg:p-6" data-testid="new-class-card">
      <p className="label-caps text-ink-3">{others ? 'Your class is growing' : 'Your class is live'}</p>
      <h2 id="new-class-h" className="mt-1 text-[19px] font-semibold leading-snug tracking-[-0.01em]" data-testid="new-class-title">
        {others ? `${members} people are in your class` : members === null ? 'Invite your class' : 'You are the first one here'}
      </h2>
      <p className="mt-1 max-w-read text-[14px] text-ink-2">
        {others
          ? `${others === 1 ? 'One classmate has' : `${others} classmates have`} joined. Keep sharing the link: every classmate who joins brings their notes.`
          : 'Send this link to your class group. Anyone in the class can share it and add to it. Nobody has to wait for you.'}
      </p>
      <p className="mt-4 break-all rounded-[14px] bg-sunk px-3.5 py-2.5 font-mono text-[13px]" data-testid="invite-link">
        {link}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button onClick={() => void copy()} className="btn btn-primary">
          {copied ? (
            <>
              <Icon name="check" size={14} /> Copied
            </>
          ) : (
            'Copy link'
          )}
        </button>
        <a href={whatsappShare(inviteText(link))} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
          Share on WhatsApp
        </a>
        <button
          onClick={() => {
            clearNewClass();
            setRec(null);
            onHide?.();
          }}
          className="hit text-[13px] font-semibold text-ink-2 hoverable:text-ink"
        >
          Hide this
        </button>
      </div>
      <ol className="mt-5 grid max-w-read gap-1.5 border-t border-rule pt-4 text-[13.5px] text-ink-2">
        <li>1. Share the link with two or three classmates first.</li>
        {noSubjects ? (
          <li>2. Your syllabus is not loaded yet, so there is nothing to add to. Tell us below that you need it.</li>
        ) : (
          <li>2. Add one PDF your class uses, or paste a notice from the group.</li>
        )}
        <li>3. Come back tomorrow. Today shows one small thing a day.</li>
      </ol>
    </section>
  );
}

/** Anyone in the class sees who asked to join and can let them in. One yes is enough. */
export function JoinRequestsCard({ onCount }: { onCount?: (n: number) => void } = {}) {
  const [rows, setRows] = useState<JoinRequest[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => {
    let live = true;
    auth.classes.pendingRequests().then((r) => live && setRows(r), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  // Home steps its own primary down to secondary while this card shows its "Let in" buttons.
  useEffect(() => onCount?.(rows.length), [rows.length, onCount]);
  if (rows.length === 0 && !error) return null;
  const decide = async (id: string, yes: boolean) => {
    setBusy(id);
    setError('');
    try {
      await auth.classes.decideRequest(id, yes);
      setRows((r) => r.filter((x) => x.id !== id));
    } catch (e) {
      setError(explain(e));
    }
    setBusy('');
  };
  return (
    <section aria-labelledby="join-req-h" className="anim-appear mt-6 rounded-tile border border-rule bg-sheet p-5 lg:p-6" data-testid="join-requests">
      <h2 id="join-req-h" className="text-[17px] font-semibold tracking-[-0.01em]">
        {rows.length === 1 ? 'Someone wants to join your class' : `${rows.length} people want to join your class`}
      </h2>
      <p className="mt-1 max-w-read text-[13.5px] text-ink-2">If you know them, let them in. Anyone in the class can, and one yes is enough.</p>
      <ul className="mt-3 grid gap-2">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-[14px] border border-rule p-3">
            <span className="min-w-0 flex-1 break-words text-[14px] font-medium">{r.name}</span>
            <button onClick={() => void decide(r.id, true)} disabled={busy === r.id} className="btn btn-primary">
              Let in
            </button>
            <button onClick={() => void decide(r.id, false)} disabled={busy === r.id} className="btn btn-tertiary">
              Not now
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-3 text-[13px] font-semibold text-ink">
          {error}
        </p>
      )}
    </section>
  );
}

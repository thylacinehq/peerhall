import { useEffect, useState } from 'react';
import { auth } from '../../data/api';
import type { MyClass } from '../../data/api/classes-types';
import { explain } from '../../data/api/errors';
import { Icon } from '../../ui/Icon';
import { inviteLink, inviteText, whatsappShare } from '../auth/classStart';
import { autoRenew, expiryLine, inviteFreshness } from './invite-expiry';

/** The signed-in person's class and its current invite code, read from the server each time the screen opens. */
export function useMyClass(): { status: 'loading' | 'ready' | 'error'; cls: MyClass | null; error: string; retry: () => void } {
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; cls: MyClass | null; error: string }>({ status: 'loading', cls: null, error: '' });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    if (!auth) return setState({ status: 'ready', cls: null, error: '' });
    auth.classes.myClass().then(
      (cls) => live && setState({ status: 'ready', cls, error: '' }),
      (e) => live && setState({ status: 'error', cls: null, error: explain(e) }),
    );
    return () => {
      live = false;
    };
  }, [tick]);
  return { ...state, retry: () => setTick((t) => t + 1) };
}

// One rotation per class at a time in this tab: two cards open at once (Classroom and a first-run card) must not
// each make a new link, because the second would kill the link the first one shows.
const rotating = new Map<string, Promise<string>>();
const rotateOnce = (classId: string) => {
  let p = rotating.get(classId);
  if (!p) {
    p = auth.rotateInviteCode(classId).finally(() => rotating.delete(classId));
    rotating.set(classId, p);
  }
  return p;
};

/**
 * "Invite classmates": the class link with copy, the phone's share sheet where there is one, and WhatsApp. Any member
 * sees it on any device, because the code comes from the server, not from the browser that started the class.
 * `quiet`: the page already has its one teal button.
 */
export function InviteClassmates({ className = '', quiet = false }: { className?: string; quiet?: boolean }) {
  const primary = quiet ? 'btn btn-secondary' : 'btn btn-primary';
  const { status, cls, error, retry } = useMyClass();
  const [copied, setCopied] = useState(false);
  // A link that has ended is replaced as the card opens, so what gets copied works. One that ends within two days
  // still works for the people who already have it, so it is only offered: rotating kills the old code at once.
  // Done once per card; if it fails, "Make a new link" tries again by hand.
  const [renew, setRenew] = useState<{ busy: boolean; error: string; tried: boolean }>({ busy: false, error: '', tried: false });
  const freshness = cls ? inviteFreshness(cls.codeExpiresAt, new Date()) : 'unknown';
  const stale = freshness === 'renew' || freshness === 'expired';
  const makeNew = async () => {
    if (!cls) return;
    setRenew({ busy: true, error: '', tried: true });
    try {
      await rotateOnce(cls.classId);
      setRenew({ busy: false, error: '', tried: true });
      retry();
    } catch (e) {
      setRenew({ busy: false, error: explain(e), tried: true });
    }
  };
  useEffect(() => {
    if (autoRenew(freshness) && !renew.tried) void makeNew();
  }, [freshness, renew.tried]);
  if (status === 'loading' || (status === 'ready' && !cls?.code)) return null;
  if (status === 'error') {
    return (
      <section className={`rounded-tile border border-rule bg-sheet p-5 lg:p-6 ${className}`} data-testid="invite-classmates">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Invite classmates</h2>
        <p role="alert" className="mt-2 text-[13px] font-semibold text-ink">{error}</p>
        <button onClick={retry} className="btn btn-secondary mt-3">Try again</button>
      </section>
    );
  }
  const link = inviteLink(cls!.code, window.location.origin, import.meta.env.BASE_URL);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copy this link', link);
    }
  };
  const share = () => {
    // A cancelled sheet rejects with AbortError; that is a choice, not a failure.
    navigator.share({ title: 'Join our class on Peerhall', text: inviteText(link), url: link }).catch(() => undefined);
  };
  return (
    <section aria-labelledby="invite-h" className={`rounded-tile border border-rule bg-sheet p-5 lg:p-6 ${className}`} data-testid="invite-classmates">
      <h2 id="invite-h" className="text-[17px] font-semibold tracking-[-0.01em]">Invite classmates</h2>
      <p className="mt-1 max-w-read text-[13.5px] text-ink-2">Anyone with this link can join your class. Send it only to your class group.</p>
      {freshness === 'expired' ? (
        <p className="mt-3 text-[13px] font-semibold text-ink" data-testid="invite-expiry">
          {renew.busy ? 'This link has stopped working. Making a new one.' : 'This link has stopped working.'}
        </p>
      ) : (
        <>
          <p className="mt-3 break-all rounded-[14px] bg-sunk px-3.5 py-2.5 font-mono text-[13px]" data-testid="invite-link">{link}</p>
          <p className="mt-1.5 text-[12.5px] text-ink-3" data-testid="invite-expiry">
            {renew.busy ? 'Making a new link.' : expiryLine(cls!.codeExpiresAt, new Date(), cls!.dateOrder, cls!.timezone)}
          </p>
        </>
      )}
      {renew.error && (
        <p role="alert" className="mt-2 text-[13px] text-bad-ink">
          Could not make a new link. {renew.error}
        </p>
      )}
      {stale && !renew.busy ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button onClick={() => void makeNew()} className={freshness === 'expired' ? primary : 'btn btn-secondary'}>
            Make a new link
          </button>
        </div>
      ) : null}
      {freshness !== 'expired' && <div className="mt-3 flex flex-wrap items-center gap-2">
        <button onClick={() => void copy()} className={primary}>
          {copied ? <><Icon name="check" size={14} /> Copied</> : 'Copy link'}
        </button>
        {canShare && <button onClick={share} className="btn btn-secondary">Share</button>}
        <a href={whatsappShare(inviteText(link))} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">Share on WhatsApp</a>
      </div>}
    </section>
  );
}

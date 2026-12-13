import { useEffect, useState } from 'react';
import { auth } from '../../data/api';
import type { MyClass } from '../../data/api/classes-types';
import { explain } from '../../data/api/errors';
import { Icon } from '../../ui/Icon';
import { inviteLink, inviteText, whatsappShare } from '../auth/classStart';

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

/**
 * "Invite classmates": the class link with copy, the phone's share sheet where there is one, and WhatsApp. Any member
 * sees it on any device, because the code comes from the server, not from the browser that started the class.
 */
export function InviteClassmates({ className = '' }: { className?: string }) {
  const { status, cls, error, retry } = useMyClass();
  const [copied, setCopied] = useState(false);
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
      <p className="mt-1 max-w-read text-[13.5px] text-ink-2">Anyone with this link can ask to join your class. Send it to your class group.</p>
      <p className="mt-3 break-all rounded-[14px] bg-sunk px-3.5 py-2.5 font-mono text-[13px]" data-testid="invite-link">{link}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button onClick={() => void copy()} className="btn btn-primary">
          {copied ? <><Icon name="check" size={14} /> Copied</> : 'Copy link'}
        </button>
        {canShare && <button onClick={share} className="btn btn-secondary">Share</button>}
        <a href={whatsappShare(inviteText(link))} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">Share on WhatsApp</a>
      </div>
    </section>
  );
}

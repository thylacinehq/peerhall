import { useEffect, useState } from 'react';
import { api } from '../../data/api';
import { explain } from '../../data/api/errors';
import type { GroupInvite } from '../../data/api/types';

/** Invites to a group chat. Shows nothing when there are none. Joining happens only on Accept. */
export function GroupInvites({ className }: { className?: string }) {
  const [list, setList] = useState<GroupInvite[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.groups.invites().then((l) => live && setList(l), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (list.length === 0) return null;
  const act = async (id: string, what: 'accept' | 'decline') => {
    setBusy(id);
    setError(null);
    try {
      await api.groups[what](id);
      setList((l) => l.filter((i) => i.id !== id));
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section aria-labelledby="invites-h" className={`rounded-tile border border-rule bg-sheet p-5 ${className ?? ''}`}>
      <h2 id="invites-h" className="text-[17px] font-semibold tracking-[-0.01em]">Group invites</h2>
      {error && <p role="alert" className="mt-2 text-[13px] font-semibold text-ink">{error}</p>}
      <ul className="mt-2 divide-y divide-rule">
        {list.map((i) => (
          <li key={i.id} className="anim-appear flex flex-wrap items-center justify-between gap-3 py-3">
            <span className="min-w-0">
              <span className="block text-[14px] font-medium text-ink">{i.groupName}</span>
              <span className="block text-[12.5px] text-ink-3">{i.invitedBy} invited you</span>
            </span>
            <span className="flex gap-2">
              <button disabled={busy === i.id} onClick={() => void act(i.id, 'decline')} className="btn btn-secondary">Decline</button>
              <button disabled={busy === i.id} onClick={() => void act(i.id, 'accept')} className="btn btn-primary">Accept</button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

import { Link } from 'react-router';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';

/** The way into Messages from the Notebook. Messages is not a tab: it stays out of the bottom bar. */
export function MessagesEntry({ className }: { className?: string }) {
  const q = useQuery(() => api.chat.counts(), [], ['chat']);
  const c = q.status === 'ready' ? q.data : null;
  const line = !c
    ? 'Chats with classmates, and requests from people outside your class.'
    : c.chats + c.requests === 0
      ? 'No chats yet. Open a classmate in the Classroom and choose Message.'
      : `${c.chats} ${c.chats === 1 ? 'chat' : 'chats'}${c.requests ? `, ${c.requests} ${c.requests === 1 ? 'request' : 'requests'} waiting` : ''}.`;
  return (
    <section aria-labelledby="msgs-h" className={`flex flex-wrap items-center justify-between gap-3 rounded-tile border border-rule bg-sheet p-5 ${className ?? ''}`}>
      <div className="min-w-0">
        <h2 id="msgs-h" className="text-[17px] font-semibold tracking-[-0.01em]">Messages</h2>
        <p className="mt-1 text-[13.5px] text-ink-2">{line}</p>
      </div>
      <Link to={c && c.requests ? '/messages?tab=requests' : '/messages'} className="btn btn-secondary">
        Open messages
        {!!c?.requests && (
          <span aria-hidden="true" className="grid h-[18px] min-w-[18px] place-items-center rounded-[5px] bg-ink px-1 font-mono text-[11px] text-sheet">{c.requests}</span>
        )}
      </Link>
    </section>
  );
}

import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import { Sheet } from '../../ui/Sheet';
import { MessageButton } from '../messages/MessageButton';

/** Who has seen a notice. Its own chunk, so Home does not carry the sheet. */
export function WhoSheet({ itemId, title, onClose }: { itemId: string; title?: string; onClose: () => void }) {
  const q = useQuery(() => api.notices.confirmers(itemId), [itemId]);
  return (
    <Sheet title="Who has seen this" kicker={title} onClose={onClose}>
      <div className="px-5 py-4 text-[14px] leading-snug">
        {q.status === 'loading' && <p className="text-ink-2">Loading.</p>}
        {q.status === 'error' && (
          <p role="alert" className="text-ink-2">
            Could not load the names. <button onClick={q.retry} className="font-semibold underline">Try again</button>
          </p>
        )}
        {q.status === 'ready' && q.data.length === 0 && <p className="text-ink-2">No names to show yet.</p>}
        {q.status === 'ready' && q.data.length > 0 && (
          <ul className="divide-y divide-rule">
            {q.data.map((p, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 py-2.5">
                <span className="font-medium text-ink">{p.name}</span>
                <span className="flex items-center gap-2">
                  {!p.counts && <span className="text-[12.5px] text-ink-3">new, not counted yet</span>}
                  {p.id && <MessageButton personId={p.id} name={p.name} />}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[12.5px] text-ink-3">People who joined in the last 3 days are listed but not counted until then.</p>
      </div>
    </Sheet>
  );
}

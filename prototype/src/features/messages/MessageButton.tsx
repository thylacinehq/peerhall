import { Suspense, lazy, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../../data/api';
import { explain } from '../../data/api/errors';
import { features } from '../../data/features';
import type { RequestTopic } from '../../data/api/types';

// The composer carries the moderation rules and the syllabus picker; it loads only when someone needs it.
const RequestSheet = lazy(() => import('./RequestSheet').then((m) => ({ default: m.RequestSheet })));

/**
 * "Message" next to a person's name. A classmate opens a direct chat. Anyone else opens a request, which must
 * say what it is about: pass `topic` when the person came from a file or a question, else they pick one.
 */
export function MessageButton({
  personId, name, topic, label = 'Message', className = 'btn btn-tertiary h-8 px-2 text-[12.5px]', children,
}: {
  personId: string;
  name: string;
  topic?: RequestTopic;
  label?: string;
  className?: string;
  /** The whole row as the button, in place of the word. Its own text is then its name. */
  children?: ReactNode;
}) {
  const navigate = useNavigate();
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = name.replace(/^(Prof\.|Dr\.)\s+/, '').split(/\s+/)[0];

  const click = async () => {
    setBusy(true);
    setError(null);
    try {
      const reach = await api.chat.reach(personId);
      if (reach.mode === 'direct') navigate(`/messages/${await api.chat.open(personId)}`);
      else if (reach.mode === 'request') setSheet(true);
      else if (!features.moderation) setError(`${first} is not in your class. Messages only work inside your class for now.`);
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => void click()} disabled={busy} className={className} aria-label={children ? undefined : `${label}: ${name}`}>
        {children ?? label}
      </button>
      {error && <span role="alert" className="text-[12px] text-ink-2">{error}</span>}
      {sheet && (
        <Suspense fallback={null}>
          <RequestSheet personId={personId} name={name} firstName={first} topic={topic} onClose={() => setSheet(false)} />
        </Suspense>
      )}
    </>
  );
}

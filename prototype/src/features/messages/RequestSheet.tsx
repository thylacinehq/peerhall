import { useId, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../data/api';
import { features } from '../../data/features';
import { explain } from '../../data/api/errors';
import { useSyllabus } from '../../data/api/syllabus';
import type { RequestTopic } from '../../data/api/types';
import { Sheet } from '../../ui/Sheet';
import { screenMessage } from '../../chat/moderation-rules';

const MAX = 500;

/** Ask someone outside your class. It lands in their Requests with the topic on top; they can accept, decline or ignore it. */
export function RequestSheet({
  personId, name, firstName, topic, onClose,
}: {
  personId: string;
  name: string;
  firstName: string;
  topic?: RequestTopic;
  onClose: () => void;
}) {
  const syl = useSyllabus();
  const nodes = syl.status === 'ready' ? syl.data.subjects().flatMap((s) => syl.data.modulesOf(s.id)) : [];
  const [picked, setPicked] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // A first message the screen would send for a second look. Without the AI check it waits for a moderator.
  const [held, setHeld] = useState(false);
  const bodyId = useId();
  const topicId = useId();

  const chosen: RequestTopic | undefined = topic ?? (picked ? nodeTopic(picked) : undefined);
  function nodeTopic(id: string): RequestTopic | undefined {
    const n = nodes.find((x) => x.id === id);
    if (!n) return undefined;
    const subject = syl.status === 'ready' ? syl.data.subjectOf(n.id) : undefined;
    return { kind: 'node', ref: n.id, label: `${subject?.name ?? n.name}, Module ${(n.code ?? '').replace(/\D/g, '') || n.name}` };
  }
  const ready = !!chosen && body.trim().length > 0 && body.length <= MAX && !busy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosen) return;
    // The same check the server runs, so a phone number is refused here with the reason before anything is sent.
    const v = screenMessage(`${body} ${chosen.label}`);
    if (v.verdict === 'block') return setError(v.reason ?? 'That cannot be sent.');
    setBusy(true);
    setError(null);
    try {
      await api.chat.request(personId, chosen, body.trim());
      setHeld(v.verdict === 'check');
      setDone(true);
    } catch (err) {
      setError(explain(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title={done ? 'Request sent' : `Ask ${firstName}`}
      kicker={<span className="text-[12px] text-ink-3">{name} is not in your class</span>}
      onClose={onClose}
      footer={
        done ? (
          <div className="flex justify-end"><button onClick={onClose} className="btn btn-primary">Done</button></div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] text-ink-3">5 requests a day</span>
            <span className="flex gap-2">
              <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
              <button type="submit" form="request-form" disabled={!ready} className="btn btn-primary">Send request</button>
            </span>
          </div>
        )
      }
    >
      {done ? (
        <div className="space-y-3 px-5 py-5 text-[14px] leading-snug text-ink-2" role="status">
          {features.moderation || !held ? (
            <>
              <p>Your request is waiting with {firstName}. If they accept, the chat opens in your <Link to="/messages" onClick={onClose} className="font-semibold text-ink underline">messages</Link>.</p>
              <p className="text-ink-3">You will not be told if they decline.</p>
            </>
          ) : (
            <>
              <p>Your request is held for review. A Peerhall moderator reads it before {firstName} can see it.</p>
              <p className="text-ink-3">If it passes, it goes to {firstName}. You will not be told if they decline.</p>
            </>
          )}
        </div>
      ) : (
        <form id="request-form" onSubmit={(e) => void submit(e)} className="space-y-4 px-5 py-4">
          {!features.moderation && (
            <p className="rounded-[14px] border border-rule bg-sunk px-3 py-2.5 text-[13px] text-ink">
              First messages are checked before they are delivered. One that needs a second look waits for a moderator. Chatting after they accept is not switched on yet.
            </p>
          )}
          {topic ? (
            <p className="rounded-[14px] border border-rule bg-paper px-3 py-2.5 text-[13.5px]">
              <span className="text-ink-3">About </span>
              <span className="font-semibold text-ink">{topic.label}</span>
            </p>
          ) : (
            <div>
              <label htmlFor={topicId} className="label-caps text-ink-3">About</label>
              <select id={topicId} value={picked} onChange={(e) => setPicked(e.target.value)} className="mt-1.5 h-10 w-full rounded-field border border-rule bg-paper px-3 text-[14px]">
                <option value="">Pick a topic from the syllabus</option>
                {nodes.map((n) => {
                  const t = nodeTopic(n.id);
                  return t ? <option key={n.id} value={n.id}>{t.label}</option> : null;
                })}
              </select>
            </div>
          )}
          <div>
            <label htmlFor={bodyId} className="label-caps text-ink-3">First message</label>
            <textarea
              id={bodyId}
              value={body}
              onChange={(e) => { setBody(e.target.value); setError(null); }}
              rows={4}
              maxLength={MAX}
              placeholder={`Say what you are stuck on, in a sentence or two.`}
              className="mt-1.5 w-full resize-none rounded-field border border-rule bg-paper px-3 py-2.5 text-[14px] leading-snug"
            />
            <p className="mt-1 flex justify-between text-[12px] text-ink-3">
              <span>Studies only. No phone numbers, links or social handles.</span>
              <span className="font-mono">{body.length}/{MAX}</span>
            </p>
          </div>
          {error && <p role="alert" className="rounded-[12px] border border-rule bg-sunk px-3 py-2 text-[13px] font-semibold text-ink">{error}</p>}
        </form>
      )}
    </Sheet>
  );
}

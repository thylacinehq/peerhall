import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import clsx from 'clsx';
import { api } from '../../data/api';
import { features } from '../../data/features';
import { explain } from '../../data/api/errors';
import { useSyllabus } from '../../data/api/syllabus';
import type { RequestTopic } from '../../data/api/types';
import { Sheet } from '../../ui/Sheet';
import { screenMessage } from '../../chat/moderation-rules';
import { clearGuess, guessTopics, type TopicGuess, type TopicOption } from './guess-topic';

const MAX = 500;
const CHIP = 'hit inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors';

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
  const options = useMemo<TopicOption[]>(
    () => (syl.status !== 'ready' ? [] : syl.data.subjects().flatMap((sub) => syl.data.modulesOf(sub.id).map((m) => {
      const no = (m.code ?? '').replace(/\D/g, '');
      return { id: m.id, code: sub.code ?? sub.name, module: no ? `Module ${no}` : m.name, name: m.name, topics: m.topics ?? [] };
    }))),
    [syl],
  );
  // What the student tapped. Until then the topic follows what they write.
  const [picked, setPicked] = useState<TopicGuess | null>(null);
  // Choosing by hand: undefined is closed, '' shows the subjects, a code shows that subject's modules.
  const [browse, setBrowse] = useState<string | undefined>();
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // A first message the screen would send for a second look. Without the AI check it waits for a moderator.
  const [held, setHeld] = useState(false);
  const bodyId = useId();
  const topicId = useId();

  const guesses = useMemo(() => guessTopics(body, options), [body, options]);
  const pick = picked ?? clearGuess(guesses);
  const labelOf = (g: TopicGuess) => {
    const o = options.find((x) => x.id === g.id);
    return o ? `${g.topic ? `${g.topic}, ` : ''}${o.code} ${o.module}`.slice(0, 120) : '';
  };
  const chosen: RequestTopic | undefined = topic ?? (pick ? { kind: 'node', ref: pick.id, label: labelOf(pick) } : undefined);
  const chips = picked && !guesses.some((g) => g.id === picked.id) ? [picked, ...guesses].slice(0, 3) : guesses;
  const codes = [...new Set(options.map((o) => o.code))];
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
          <div>
            <label htmlFor={bodyId} className="label-caps text-ink-3">What are you stuck on?</label>
            <textarea
              id={bodyId}
              data-autofocus
              value={body}
              onChange={(e) => { setBody(e.target.value); setError(null); }}
              rows={4}
              maxLength={MAX}
              placeholder="e.g. Why does Dijkstra fail with a negative edge?"
              className="mt-1.5 w-full resize-none rounded-field border border-rule bg-paper px-3 py-2.5 text-[14px] leading-snug"
            />
            <p className="mt-1 flex justify-between text-[12px] text-ink-3">
              <span>Studies only. No phone numbers, links or social handles.</span>
              <span className="font-mono">{body.length}/{MAX}</span>
            </p>
          </div>
          {topic ? (
            <p className="rounded-[14px] border border-rule bg-paper px-3 py-2.5 text-[13.5px]">
              <span className="text-ink-3">About </span>
              <span className="font-semibold text-ink">{topic.label}</span>
            </p>
          ) : (
            <div role="group" aria-labelledby={topicId}>
              <p id={topicId} className="label-caps text-ink-3">About</p>
              <p className="mt-1 text-[13px] text-ink-2" role="status">
                {picked ? `${firstName} sees this first.` : pick ? 'Picked from what you wrote. Tap another to change it.' : guesses.length ? 'Which one is it?' : 'Write your question and the topic fills in, or pick a subject.'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {chips.map((g) => (
                  <button key={g.id} type="button" aria-pressed={pick?.id === g.id} onClick={() => { setPicked(g); setBrowse(undefined); }} className={clsx(CHIP, pick?.id === g.id ? 'border-ink bg-ink text-paper' : 'border-rule text-ink hoverable:border-ink-3')}>
                    {labelOf(g)}
                  </button>
                ))}
                {chips.length > 0 && (
                  <button type="button" aria-expanded={browse !== undefined} onClick={() => setBrowse(browse === undefined ? '' : undefined)} className={clsx(CHIP, 'border-rule text-ink-2 hoverable:border-ink-3 hoverable:text-ink')}>
                    Something else
                  </button>
                )}
              </div>
              {(browse !== undefined || chips.length === 0) && (
                <div className="anim-appear mt-2">
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Subjects">
                    {codes.map((c) => (
                      <button key={c} type="button" aria-expanded={browse === c} onClick={() => setBrowse(browse === c ? '' : c)} className={clsx(CHIP, browse === c ? 'border-ink-3 bg-[var(--fill)] text-ink' : 'border-rule text-ink hoverable:border-ink-3')}>
                        {c}
                      </button>
                    ))}
                  </div>
                  {browse && (
                    <ul className="anim-appear mt-2" aria-label={`${browse} modules`}>
                      {options.filter((o) => o.code === browse).map((o) => (
                        <li key={o.id}>
                          <button type="button" onClick={() => { setPicked({ id: o.id, score: 0 }); setBrowse(undefined); }} className="press flex min-h-11 w-full min-w-0 items-center gap-2 rounded-[12px] px-3 text-left text-[14px] hoverable:bg-paper">
                            <span className="shrink-0 font-semibold text-ink">{o.module}</span>
                            {o.name !== o.module && <span className="min-w-0 flex-1 truncate text-ink-2">{o.name}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
          {error && <p role="alert" className="rounded-[12px] border border-rule bg-sunk px-3 py-2 text-[13px] font-semibold text-ink">{error}</p>}
        </form>
      )}
    </Sheet>
  );
}

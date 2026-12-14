import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import clsx from 'clsx';
import { api } from '../../data/api';
import { explain } from '../../data/api/errors';
import { useQuery } from '../../data/api/hooks';
import type { ChatMessage, ChatSummary, ChatThread, MessageRequest, ReportReasonId } from '../../data/api/types';
import { Icon } from '../../ui/Icon';
import { QueryView } from '../../ui/QueryView';
import { Sheet } from '../../ui/Sheet';
import { clock, shortAgo } from '../../ui/time';
import { shapeThread } from './thread-shape';
import { DRAFT_EVENT, readDraft, writeDraft } from './drafts';
import { features } from '../../data/features';
import { HELD_NOTE, REPORT_REASONS } from '../../chat/moderation-rules';

/**
 * Messages: Chats (classmates, and anyone who was accepted) and Requests (people outside your class who asked).
 * Phone shows one pane at a time; laptop shows the inbox beside the open chat.
 * Routes: /messages, /messages/:id (a chat), /messages/requests/:rid (a request waiting for an answer).
 */
export function MessagesPage() {
  const { id, rid } = useParams();
  const [params] = useSearchParams();
  const tab = rid || params.get('tab') === 'requests' ? 'requests' : 'chats';
  const open = !!(id || rid);
  return (
    <div className="flex h-full min-h-0">
      <section aria-label="Inbox" className={clsx('min-h-0 w-full shrink-0 flex-col border-rule bg-sunk lg:flex lg:w-[340px] lg:border-r', open ? 'hidden' : 'flex')}>
        <Inbox tab={tab} activeId={id} activeRequest={rid} />
      </section>
      <section aria-label={rid ? 'Request' : 'Conversation'} className={clsx('min-h-0 min-w-0 flex-1 flex-col lg:flex', open ? 'flex' : 'hidden')}>
        {id ? <Thread key={id} id={id} /> : rid ? <RequestView key={rid} rid={rid} /> : <NothingOpen />}
      </section>
    </div>
  );
}

// ---------- Small pieces ----------

function Initial({ name, size = 40 }: { name: string; size?: number }) {
  const letters = name.replace(/^(Prof\.|Dr\.)\s+/, '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden="true"
      className="inline-grid shrink-0 select-none place-items-center rounded-full font-ui text-[13px] font-semibold"
      style={{ width: size, height: size, background: `oklch(0.3 0.04 ${30 + (h % 80)})`, color: `oklch(0.9 0.05 ${30 + (h % 80)})` }}
    >
      {letters}
    </span>
  );
}

/** "now", "3h ago": the list needs a short time, in the device's words. */
const short = (iso: string) => shortAgo(iso);

const Chip = ({ children }: { children: React.ReactNode }) => (
  <span className="inline-flex h-[18px] items-center rounded-[5px] border border-rule px-1.5 font-mono text-[11px] text-ink-2">{children}</span>
);

function NothingOpen() {
  return (
    <div className="m-auto max-w-[34ch] px-6 text-center">
      <Icon name="ask" size={28} className="mx-auto text-ink-3" />
      <p className="mt-3 text-[15px] font-semibold">Pick a chat</p>
      <p className="mt-1 text-[13px] leading-snug text-ink-2">Chats here stay about studies. Messages are stored, and a moderator can read one if it is reported.</p>
    </div>
  );
}

// ---------- Inbox ----------

function Inbox({ tab, activeId, activeRequest }: { tab: 'chats' | 'requests'; activeId?: string; activeRequest?: string }) {
  const navigate = useNavigate();
  const chats = useQuery(() => api.chat.list(), [], ['chat']);
  const reqs = useQuery(() => api.chat.requests(), [], ['chat']);
  const sent = useQuery(() => api.chat.sent(), [], ['chat']);
  const pending = reqs.status === 'ready' ? reqs.data.length : 0;
  const tabs = [
    { id: 'chats', label: 'Chats', n: 0 },
    { id: 'requests', label: 'Requests', n: pending },
  ] as const;
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    navigate(tab === 'chats' ? '/messages?tab=requests' : '/messages');
  };
  return (
    <>
      <header className="border-b border-rule px-4 pb-3 pt-4">
        <h1 className="text-[17px] font-semibold leading-tight tracking-[-0.01em]">Messages</h1>
        <p className="mt-0.5 text-[12px] text-ink-3">Studies only. Stored, and reviewable if reported.</p>
        <div role="tablist" aria-label="Messages" onKeyDown={onKey} className="mt-3 inline-flex rounded-full bg-paper p-0.5">
          {tabs.map((t) => (
            <Link
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              tabIndex={tab === t.id ? 0 : -1}
              to={t.id === 'chats' ? '/messages' : '/messages?tab=requests'}
              className={clsx(
                'hit relative flex h-8 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-colors',
                tab === t.id ? 'bg-sheet text-ink shadow-[0_0_0_1px_var(--rule)]' : 'text-ink-3 hoverable:text-ink',
              )}
            >
              {t.label}
              {t.n > 0 && (
                <span aria-label={`${t.n} waiting`} className="grid h-[18px] min-w-[18px] place-items-center rounded-[5px] bg-ink px-1 font-mono text-[11px] text-sheet">
                  {t.n}
                </span>
              )}
            </Link>
          ))}
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto pb-6">
        {tab === 'chats' ? (
          <QueryView q={chats} what="Your chats">{(list) => <ChatList list={list} activeId={activeId} />}</QueryView>
        ) : (
          <>
            <QueryView q={reqs} what="Your requests">{(list) => <RequestList list={list} active={activeRequest} />}</QueryView>
            {sent.status === 'ready' && sent.data.length > 0 && (
              <section aria-label="Requests you sent" className="mt-5 px-4">
                <h2 className="label-caps text-ink-3">You asked</h2>
                <ul className="mt-1 divide-y divide-rule">
                  {sent.data.map((s) => (
                    <li key={s.id} className="py-2.5 text-[13px]">
                      <span className="font-medium text-ink">{s.to}</span>
                      <span className="block truncate text-ink-3">About: {s.topicLabel}</span>
                      <span className="text-[12px] text-ink-3">{s.status === 'accepted' ? 'Accepted' : 'Waiting'}</span>
                      {s.status === 'accepted' && s.chatId && <Link to={`/messages/${s.chatId}`} className="ml-2 text-[12px] font-semibold text-ink underline">Open</Link>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </>
  );
}

function ChatList({ list, activeId }: { list: ChatSummary[]; activeId?: string }) {
  // Drafts are typed in the thread beside this list on a laptop; redraw when one changes.
  const [, redraw] = useState(0);
  useEffect(() => {
    const on = () => redraw((n) => n + 1);
    window.addEventListener(DRAFT_EVENT, on);
    return () => window.removeEventListener(DRAFT_EVENT, on);
  }, []);
  if (list.length === 0)
    return (
      <div className="anim-appear px-4 py-6">
        <p className="text-[14px] font-semibold text-ink">No chats yet</p>
        <p className="mt-1 text-[13.5px] leading-snug text-ink-2">The quickest answers usually come from your own class. Open a classmate in the Classroom and choose Message.</p>
        <Link to="/classroom" className="btn btn-secondary mt-3">Open Classroom</Link>
      </div>
    );
  return (
    <ul className="space-y-px py-1">
      {list.map((c) => (
        <li key={c.id}>
          <Link
            to={`/messages/${c.id}`}
            aria-current={c.id === activeId ? 'page' : undefined}
            className={clsx('mx-2 flex items-center gap-3 rounded-[14px] px-2.5 py-2.5 transition-colors', c.id === activeId ? 'bg-[var(--fill)]' : 'hoverable:bg-paper')}
          >
            <Initial name={c.title} />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="flex items-center gap-2">
                <span className="truncate text-[14px] font-semibold">{c.title}</span>
                {c.college && !c.classmate && <Chip>{c.college}</Chip>}
              </span>
              {draftOf(c.id) ? (
                <span className="mt-0.5 block truncate text-[12.5px] text-ink-3"><span className="font-semibold text-ink-2">Draft: </span>{draftOf(c.id)}</span>
              ) : (
                <span className="mt-0.5 block truncate text-[12.5px] text-ink-3">{c.last ?? 'No messages yet'}</span>
              )}
            </span>
            <span className="shrink-0 self-start pt-0.5 text-[11.5px] text-ink-3">{short(c.at)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const draftOf = (chatId: string) => readDraft(chatId).trim().replace(/\s+/g, ' ');

function RequestList({ list, active }: { list: MessageRequest[]; active?: string }) {
  if (list.length === 0)
    return <p className="px-4 py-6 text-[13.5px] leading-snug text-ink-2">No requests. Someone outside your class can ask you about a topic; it shows up here first.</p>;
  return (
    <ul className="space-y-px py-1">
      {list.map((r) => (
        <li key={r.id}>
          <Link
            to={`/messages/requests/${r.id}`}
            aria-current={r.id === active ? 'page' : undefined}
            className={clsx('mx-2 flex items-start gap-3 rounded-[14px] px-2.5 py-2.5 transition-colors', r.id === active ? 'bg-[var(--fill)]' : 'hoverable:bg-paper')}
          >
            <Initial name={r.from} />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="flex items-center gap-2">
                <span className="truncate text-[14px] font-semibold">{r.from}</span>
                {r.college && <Chip>{r.college}</Chip>}
              </span>
              <span className="mt-0.5 block truncate text-[12.5px] font-medium text-ink-2">About: {r.topic.label}</span>
              <span className="mt-0.5 line-clamp-2 text-[12.5px] text-ink-3">{r.firstMessage}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// ---------- A request waiting for an answer ----------

function RequestView({ rid }: { rid: string }) {
  const navigate = useNavigate();
  const q = useQuery(() => api.chat.requests(), [rid], ['chat']);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const h = useId();

  const act = async (action: 'accept' | 'decline' | 'block') => {
    setBusy(action);
    setError(null);
    try {
      const chat = await api.chat.respond(rid, action);
      navigate(chat ? `/messages/${chat}` : '/messages?tab=requests', { replace: true });
    } catch (e) {
      setError(explain(e));
      setBusy(null);
    }
  };

  return (
    <QueryView q={q} what="This request">
      {(list) => {
        const r = list.find((x) => x.id === rid);
        if (!r)
          return (
            <div className="m-auto max-w-[34ch] px-6 text-center">
              <p className="text-[15px] font-semibold">This request is not here any more</p>
              <Link to="/messages?tab=requests" className="btn btn-secondary mt-3">Back to requests</Link>
            </div>
          );
        return (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <article aria-labelledby={h} className="mx-auto w-full max-w-[560px] px-5 py-6">
              <Link to="/messages?tab=requests" className="btn btn-tertiary -ml-2 mb-2 lg:hidden"><Icon name="chevron" size={16} className="rotate-180" /> Requests</Link>
              <div className="flex items-center gap-3">
                <Initial name={r.from} size={48} />
                <div className="leading-tight">
                  <h2 id={h} className="text-[18px] font-semibold tracking-[-0.01em]">{r.from}</h2>
                  <p className="mt-0.5 flex items-center gap-2 text-[13px] text-ink-2">{r.college && <Chip>{r.college}</Chip>} not in your class</p>
                </div>
              </div>
              <p className="mt-5 rounded-[14px] border border-rule bg-paper px-3.5 py-2.5 text-[13.5px]">
                <span className="text-ink-3">About </span><span className="font-semibold text-ink">{r.topic.label}</span>
              </p>
              <blockquote className="mt-3 rounded-[18px] border border-rule bg-sheet px-4 py-3.5 text-[15px] leading-relaxed text-ink">{r.firstMessage}</blockquote>
              <p className="mt-4 text-[12.5px] leading-snug text-ink-3">
                If you accept, you can chat. Pictures, files and links stay off until you have both replied. If you decline or block, they are not told which.
              </p>
              {error && <p role="alert" className="mt-3 text-[13px] font-semibold text-ink">{error}</p>}
              <div className="mt-5 flex flex-wrap gap-2">
                <button disabled={!!busy} onClick={() => void act('accept')} className="btn btn-primary">Accept</button>
                <button disabled={!!busy} onClick={() => void act('decline')} className="btn btn-secondary">Decline</button>
                <button disabled={!!busy} onClick={() => void act('block')} className="btn btn-tertiary">Block</button>
              </div>
            </article>
          </div>
        );
      }}
    </QueryView>
  );
}

// ---------- A conversation ----------

function Thread({ id }: { id: string }) {
  const q = useQuery(() => api.chat.thread(id), [id], ['chat']);
  return (
    <QueryView q={q} what="This chat">
      {(t) =>
        t ? (
          <ThreadBody t={t} />
        ) : (
          <div className="m-auto max-w-[34ch] px-6 text-center">
            <p className="text-[15px] font-semibold">This chat is not available</p>
            <p className="mt-1 text-[13px] text-ink-2">It may have been removed, or you blocked the person.</p>
            <Link to="/messages" className="btn btn-secondary mt-3">Back to messages</Link>
          </div>
        )
      }
    </QueryView>
  );
}

function ThreadBody({ t }: { t: ChatThread }) {
  const [text, setTextState] = useState(() => readDraft(t.id));
  const setText = (v: string) => {
    setTextState(v);
    writeDraft(t.id, v);
  };
  const [openMeta, setOpenMeta] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [announce, setAnnounce] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const seen = useRef({ n: t.messages.length, states: new Map(t.messages.map((m) => [m.id, m.state])) });
  const label = useId();

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    // A restored draft: size the box to it and put the caret at the end.
    if (el.value) {
      fit(el);
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, []);

  // Keep the newest message in view, and tell screen readers what changed (not what was already there).
  useLayoutEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
    const s = seen.current;
    const notes: string[] = [];
    if (t.messages.length > s.n) {
      const fresh = t.messages.slice(s.n).filter((m) => !m.mine);
      if (fresh.length) notes.push(`New message from ${t.title}: ${fresh[fresh.length - 1].body}`);
    }
    for (const m of t.messages) {
      const was = s.states.get(m.id);
      if (m.mine && was === 'sending' && m.state === 'delivered') notes.push('Your message was delivered.');
      if (m.mine && was === 'sending' && m.state === 'held') notes.push('Your message is held for review.');
    }
    s.n = t.messages.length;
    s.states = new Map(t.messages.map((m) => [m.id, m.state]));
    if (notes.length) setAnnounce(notes.join(' '));
  }, [t.messages, t.title]);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText('');
    setError(null);
    // The box goes back to one line as soon as the message leaves it.
    if (box.current) box.current.style.height = 'auto';
    try {
      await api.chat.send(t.id, body);
    } catch (err) {
      setText(body);
      setError(explain(err));
    }
    box.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <header className="flex items-center gap-3 border-b border-rule px-3 py-3 lg:px-5">
        <Link to="/messages" aria-label="Back to messages" className="hit grid h-9 w-9 place-items-center rounded-full text-ink-2 hoverable:bg-sunk lg:hidden">
          <Icon name="chevron" size={18} className="rotate-180" />
        </Link>
        <Initial name={t.title} size={38} />
        <div className="min-w-0 flex-1 leading-tight">
          <h2 className="truncate text-[15px] font-semibold">{t.title}</h2>
          <p className="mt-0.5 truncate text-[12px] text-ink-3">{t.classmate ? 'Your class' : t.college ? `${t.college}, came in through a request` : 'Came in through a request'}</p>
        </div>
        {t.kind === 'dm' && <button onClick={() => setBlocking(true)} className="btn btn-tertiary h-8 px-2 text-[12.5px]">Block</button>}
      </header>

      <div ref={log} role="log" aria-label={`Messages with ${t.title}`} aria-live="off" tabIndex={0} className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 py-4 lg:px-6">
        {/* mt-auto anchors a short thread to the composer instead of leaving a void above it. */}
        <ol className="mx-auto mt-auto flex w-full max-w-[640px] flex-col">
          {t.messages.length === 0 && <li className="py-8 text-center text-[13.5px] text-ink-3">Say hello, and keep it about the subject.</li>}
          {shapeThread(t.messages).map((it, i) =>
            it.kind === 'day' ? (
              <li key={it.key} className={clsx('flex items-center gap-3', i > 0 ? 'mb-2 mt-5' : 'mb-2')}>
                <span aria-hidden="true" className="h-px flex-1 bg-rule" />
                <span className="label-caps text-ink-3">{it.label}</span>
                <span aria-hidden="true" className="h-px flex-1 bg-rule" />
              </li>
            ) : (
              <Bubble
                key={it.key}
                m={it.m}
                first={it.first}
                last={it.last}
                metaOpen={openMeta === it.m.id}
                onToggleMeta={() => setOpenMeta((o) => (o === it.m.id ? null : it.m.id))}
                onReport={() => setReporting(it.m)}
                onEdit={() => {
                  setText(it.m.body);
                  const el = box.current;
                  if (el) {
                    el.value = it.m.body;
                    fit(el);
                    el.focus();
                  }
                }}
              />
            ),
          )}
        </ol>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>

      <form onSubmit={(e) => void send(e)} className="border-t border-rule bg-paper px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 lg:px-6">
        <div className="mx-auto max-w-[640px]">
          {error && <p role="alert" className="mb-2 text-[13px] font-semibold text-ink">{error}</p>}
          <div className="flex items-end gap-2">
            <button
              type="button"
              disabled
              aria-label={t.mediaOpen ? 'Pictures and files are not available in this version' : 'Pictures and files open once you have both replied'}
              title={t.mediaOpen ? 'Pictures and files are coming' : 'Pictures and files open once you have both replied'}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-rule text-ink-3 opacity-60"
            >
              <Icon name={t.mediaOpen ? 'clip' : 'lock'} size={17} />
            </button>
            <div className="min-w-0 flex-1">
              <label htmlFor={label} className="sr-only">Message {t.title}</label>
              <textarea
                id={label}
                ref={box}
                value={text}
                rows={1}
                maxLength={4000}
                onChange={(e) => {
                  setText(e.target.value);
                  fit(e.target);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder="Write about your studies"
                className="block max-h-[140px] min-h-11 w-full resize-none rounded-[20px] border border-rule bg-sheet px-4 py-2.5 text-[14.5px] leading-snug"
              />
            </div>
            {/* Disabled is a quiet solid circle: the dashed "not yet" outline read as broken on a round button. */}
            <button
              type="submit"
              disabled={!text.trim()}
              aria-label="Send"
              className={clsx('btn h-11 w-11 shrink-0 !px-0', text.trim() ? 'btn-primary' : 'cursor-not-allowed rounded-full bg-sunk text-ink-3')}
            >
              <Icon name="send" size={17} />
            </button>
          </div>
          <p className="mt-1.5 text-[11.5px] text-ink-3">
            {t.mediaOpen ? 'Messages are checked before they are delivered.' : 'Pictures, files and links open once you have both replied. Messages are checked before they are delivered.'}
          </p>
        </div>
      </form>

      {reporting && <ReportSheet chatId={t.id} m={reporting} who={t.title} onClose={() => setReporting(null)} />}
      {blocking && <BlockSheet chatId={t.id} who={t.title} onClose={() => setBlocking(false)} />}
    </>
  );
}

/** One line per textarea: grow with the text up to 140px. */
function fit(el: HTMLTextAreaElement) {
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
}

function Bubble({
  m,
  first,
  last,
  metaOpen,
  onToggleMeta,
  onReport,
  onEdit,
}: {
  m: ChatMessage;
  first: boolean;
  last: boolean;
  metaOpen: boolean;
  onToggleMeta: () => void;
  onReport: () => void;
  onEdit: () => void;
}) {
  const mine = m.mine;
  // Report is on demand: a delivered message from someone else shows it on hover or focus (laptop) or on a tap.
  const reportable = !mine && m.state === 'delivered';
  const showTime = m.state === 'delivered' && last;
  const meta = showTime || m.state !== 'delivered' || reportable;
  return (
    <li className={clsx('group flex flex-col', mine ? 'items-end' : 'items-start', first ? 'mt-2.5 first:mt-0' : 'mt-1')}>
      <div
        role={reportable ? 'button' : undefined}
        tabIndex={reportable ? 0 : undefined}
        aria-expanded={reportable ? metaOpen : undefined}
        aria-label={reportable ? `${m.author}: ${m.body}` : undefined}
        onClick={reportable ? onToggleMeta : undefined}
        onKeyDown={
          reportable
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onToggleMeta();
                }
              }
            : undefined
        }
        className={clsx(
          'max-w-[82%] whitespace-pre-wrap [overflow-wrap:anywhere] rounded-[18px] px-3.5 py-2.5 text-[14.5px] leading-snug transition-opacity',
          // Only the last bubble of a run gets the tail corner.
          mine ? 'bg-sunk text-ink' : 'border border-rule bg-sheet text-ink',
          last && (mine ? 'rounded-br-[6px]' : 'rounded-bl-[6px]'),
          reportable && 'cursor-pointer',
          m.state === 'sending' && 'opacity-70',
          // Held is a wait, not a "not sure": neutral ink, dashed, never copper.
          m.state === 'held' && 'border border-dashed border-ink-3',
          m.state === 'blocked' && 'border border-dashed border-bad bg-transparent text-ink-2',
        )}
      >
        {m.body}
      </div>
      {meta && (
        <div
          className={clsx(
            'max-w-[82%] flex-wrap items-center gap-x-2 px-1 text-[11.5px] text-ink-3',
            // A reportable bubble in the middle of a run has no time: its row only opens on demand.
            !showTime && reportable && !metaOpen ? 'hidden group-hover:flex group-focus-within:flex' : 'flex',
            'mt-1',
          )}
        >
          {showTime && <time dateTime={m.at}>{clock(m.at)}</time>}
          {m.state === 'sending' && <span>{features.moderation ? 'Sending' : 'Waiting for a check that is not switched on yet. Not delivered.'}</span>}
          {m.state === 'held' && <span className="font-medium text-ink-2">{HELD_NOTE}</span>}
          {m.state === 'blocked' && (
            <>
              <span role="alert" className="flex items-center gap-1 font-semibold text-bad-ink">
                <Icon name="alert" size={13} /> Not sent. {m.reason}
              </span>
              <button type="button" onClick={onEdit} className="btn btn-tertiary h-8 px-2 text-[12.5px]">Edit and resend</button>
            </>
          )}
          {reportable && (
            <button
              type="button"
              onClick={onReport}
              className={clsx(
                'btn btn-tertiary h-8 px-2 text-[12.5px] transition-opacity',
                metaOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
              )}
              aria-label={`Report this message from ${m.author}`}
            >
              Report
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function ReportSheet({ chatId, m, who, onClose }: { chatId: string; m: ChatMessage; who: string; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReasonId | ''>('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dId = useId();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason) return;
    setBusy(true);
    setError(null);
    try {
      await api.chat.report(chatId, m.id, reason, details.trim() || undefined);
      setDone(true);
    } catch (err) {
      setError(explain(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title={done ? 'Report sent' : `Report this message from ${who}`}
      onClose={onClose}
      footer={
        done ? (
          <div className="flex justify-end"><button onClick={onClose} className="btn btn-primary">Done</button></div>
        ) : (
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
            <button type="submit" form="report-form" disabled={!reason || busy} className="btn btn-primary">Send report</button>
          </div>
        )
      }
    >
      {done ? (
        <p role="status" className="px-5 py-5 text-[14px] leading-snug text-ink-2">
          Thank you. A moderator will read the message and the few before it. You will not be told what was decided. If you do not want more from {who}, you can block them.
        </p>
      ) : (
        <form id="report-form" onSubmit={(e) => void submit(e)} className="px-5 py-4">
          <blockquote className="mb-4 line-clamp-3 rounded-[14px] border border-rule bg-paper px-3 py-2 text-[13.5px] text-ink-2">{m.body}</blockquote>
          <fieldset>
            <legend className="label-caps text-ink-3">What is wrong with it</legend>
            <div role="radiogroup" className="mt-2 space-y-1.5">
              {REPORT_REASONS.map((r) => (
                <label key={r.id} className={clsx('flex min-h-11 cursor-pointer items-center gap-3 rounded-[14px] border px-3 text-[14px]', reason === r.id ? 'border-ink bg-sunk' : 'border-rule')}>
                  <input type="radio" name="reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} className="accent-[var(--ink)]" />
                  {r.label}
                </label>
              ))}
            </div>
          </fieldset>
          <label htmlFor={dId} className="label-caps mt-4 block text-ink-3">More detail, if you want to</label>
          <textarea id={dId} value={details} onChange={(e) => setDetails(e.target.value)} rows={2} maxLength={500} className="mt-1.5 w-full resize-none rounded-field border border-rule bg-paper px-3 py-2 text-[14px]" />
          <p className="mt-2 text-[12px] text-ink-3">Three reports from different people hide a message until a moderator has looked.</p>
          {error && <p role="alert" className="mt-2 text-[13px] font-semibold text-ink">{error}</p>}
        </form>
      )}
    </Sheet>
  );
}

function BlockSheet({ chatId, who, onClose }: { chatId: string; who: string; onClose: () => void }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    try {
      await api.chat.block(chatId);
      onClose();
      navigate('/messages', { replace: true });
    } catch (e) {
      setError(explain(e));
      setBusy(false);
    }
  };
  return (
    <Sheet
      title={`Block ${who}?`}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button onClick={onClose} data-autofocus className="btn btn-secondary">Cancel</button>
          <button onClick={() => void go()} disabled={busy} className="btn btn-danger">{busy ? 'Blocking' : 'Block'}</button>
        </div>
      }
    >
      <div className="px-5 py-4 text-[14px] leading-snug text-ink-2">
        <p>They will not be told. Their messages stop reaching you, and anything you send them is not shown to them.</p>
        {error && <p role="alert" className="mt-2 font-semibold text-ink">{error}</p>}
      </div>
    </Sheet>
  );
}

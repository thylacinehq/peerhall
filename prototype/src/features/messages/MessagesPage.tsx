import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import clsx from 'clsx';
import { api } from '../../data/api';
import { explain } from '../../data/api/errors';
import { useQuery } from '../../data/api/hooks';
import type { ChatMessage, ChatThread, ReportReasonId } from '../../data/api/types';
import { Icon } from '../../ui/Icon';
import { QueryView } from '../../ui/QueryView';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/Toast';
import { localDay } from '../../ui/intl';
import { clock } from '../../ui/time';
import { ITEM, Menu } from '../notes/FileActions';
import { Face, PeopleList, nowLine, withTab } from './PeopleList';
import { besideChat, tabOf } from './people-list';
import { usePeopleWide } from './people-wide';
import { shapeThread, THREAD_MAX } from './thread-shape';
import { readDraft, writeDraft } from './drafts';
import { features } from '../../data/features';
import { REAL } from '../../data/mode';
import { HELD_NOTE, REPORT_REASONS } from '../../chat/moderation-rules';
import '../../ui/frame.css';
import './people.css';

/**
 * People: everyone the student can message, what is waiting for an answer, and the chats themselves.
 * Phone shows one pane at a time. A laptop shows the list beside a chat, in the frame every page shares; when none was
 * picked it is the last one written in.
 * Routes: /messages, /messages/:id (a chat), /messages/requests/:rid (a request waiting for an answer).
 */
export function MessagesPage() {
  const { id, rid } = useParams();
  const wide = usePeopleWide();
  const chats = useQuery(() => api.chat.list(), [], ['chat']);
  const beside = useRef<string | undefined>(undefined);
  if (chats.status === 'ready') beside.current = besideChat(chats.data, beside.current);
  const shown = id ?? (wide && !rid ? beside.current : undefined);
  return (
    <div className="people-frame" data-open={id || rid ? '' : undefined}>
      <section aria-label="People" className="home-side people-side">
        <PeopleList activeId={shown} activeRequest={rid} />
      </section>
      <section aria-label={rid ? 'Request' : 'Conversation'} className="people-main">
        {/* Only a chat the student opened takes the cursor. */}
        {shown ? <Thread key={shown} id={shown} focus={!!id} /> : <div className="people-card">{rid ? <RequestView key={rid} rid={rid} /> : chats.status === 'loading' ? null : <NothingOpen />}</div>}
      </section>
    </div>
  );
}

// ---------- Small pieces ----------

function NothingOpen() {
  return (
    <div className="m-auto max-w-[34ch] px-6 text-center">
      <Icon name="ask" size={28} className="mx-auto text-ink-3" />
      <p className="mt-3 text-[15px] font-semibold">Pick someone to message</p>
      <p className="mt-1 text-[13px] leading-snug text-ink-2">Chats here stay about studies. Your classmates can be messaged straight away; anyone else gets a request first.</p>
    </div>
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
      navigate(chat ? `/messages/${chat}` : '/messages', { replace: true });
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
              <Link to="/messages" className="btn btn-secondary mt-3">Back to People</Link>
            </div>
          );
        return (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <article aria-labelledby={h} className="mx-auto w-full max-w-[560px] px-5 py-6">
              <Link to="/messages" className="btn btn-tertiary -ml-2 mb-2 lg:hidden"><Icon name="chevron" size={16} className="rotate-180" /> People</Link>
              <div className="flex items-center gap-3">
                <Face id={r.fromId ?? r.id} name={r.from} size={48} />
                <div className="leading-tight">
                  <h2 id={h} className="text-[18px] font-semibold tracking-[-0.01em]">{r.from}</h2>
                  <p className="mt-0.5 text-[13px] text-ink-2">{r.college ? `${r.college}, not in your class` : 'Not in your class'}</p>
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

function Thread({ id, focus }: { id: string; focus: boolean }) {
  const q = useQuery(() => api.chat.thread(id), [id], ['chat']);
  if (q.status === 'ready' && q.data) return <ThreadBody t={q.data} focus={focus} />;
  return (
    <div className="people-card">
      <QueryView q={q} what="This chat">
        {() => (
          <div className="m-auto max-w-[34ch] px-6 text-center">
            <p className="text-[15px] font-semibold">This chat is not available</p>
            <p className="mt-1 text-[13px] text-ink-2">It may have been removed, or you blocked the person.</p>
            <Link to="/messages" className="btn btn-secondary mt-3">Back to People</Link>
          </div>
        )}
      </QueryView>
    </div>
  );
}

function ThreadBody({ t, focus }: { t: ChatThread; focus: boolean }) {
  const [text, setTextState] = useState(() => readDraft(t.id));
  const setText = (v: string) => {
    setTextState(v);
    writeDraft(t.id, v);
  };
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const [blocking, setBlocking] = useState(false);
  const [announce, setAnnounce] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const seen = useRef({ states: new Map(t.messages.map((m) => [m.id, m.state])) });
  const label = useId();
  const tab = tabOf(useSearchParams()[0].get('tab'));
  const [menu, setMenu] = useState(false);
  const menuAt = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const now = nowLine(t.peerId);
  const from = t.kind === 'group' ? 'Group' : t.classmate ? 'Your class' : t.college ? `${t.college}, came in through a request` : 'Came in through a request';

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (focus) el.focus({ preventScroll: true });
    // A restored draft: size the box to it and put the caret at the end.
    if (el.value) {
      fit(el);
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [focus]);

  // Keep the newest message in view, and tell screen readers what changed (not what was already there).
  useLayoutEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
    const s = seen.current;
    const notes: string[] = [];
    // Told apart by id, not by count: a long chat is read THREAD_MAX at a time, so its count stops growing.
    const fresh = t.messages.filter((m) => !m.mine && !s.states.has(m.id));
    if (fresh.length) notes.push(`New message from ${t.title}: ${fresh[fresh.length - 1].body}`);
    for (const m of t.messages) {
      const was = s.states.get(m.id);
      if (m.mine && was === 'sending' && m.state === 'delivered') notes.push('Your message was delivered.');
      if (m.mine && was === 'sending' && m.state === 'held') notes.push('Your message is held for review.');
    }
    s.states = new Map(t.messages.map((m) => [m.id, m.state]));
    if (notes.length) setAnnounce(notes.join(' '));
  }, [t.messages, t.title]);

  const edit = useCallback((m: ChatMessage) => {
    setTextState(m.body);
    writeDraft(t.id, m.body);
    const el = box.current;
    if (el) {
      el.value = m.body;
      fit(el);
      el.focus();
    }
  }, [t.id]);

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
      <div className="people-card">
      <header className="people-head">
        <Link to={withTab('/messages', tab)} aria-label="Back to People" className="hit grid h-9 w-9 place-items-center rounded-full text-ink-2 hoverable:bg-sunk lg:hidden">
          <Icon name="chevron" size={18} className="rotate-180" />
        </Link>
        <Face id={t.kind === 'group' ? t.id : t.peerId ?? t.id} name={t.title} />
        <div className="min-w-0 flex-1 leading-tight">
          <h2 className="truncate text-[18px] font-bold leading-tight">{t.title}</h2>
          <p className="mt-0.5 truncate text-[13px] text-ink-2">{now ? `${from} · ${now}` : from}</p>
        </div>
        {t.kind === 'dm' && (
          <button ref={menuAt} type="button" onClick={() => setMenu(!menu)} aria-haspopup="menu" aria-expanded={menu} aria-controls={menu ? menuId : undefined} aria-label={`More for ${t.title}`} className="hit grid h-9 w-9 place-items-center rounded-full text-ink-2 transition-colors hoverable:bg-sunk">
            <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
          </button>
        )}
        {menu && (
          <Menu id={menuId} anchor={menuAt} label={`More for ${t.title}`} onClose={() => { setMenu(false); menuAt.current?.focus(); }}>
            <button type="button" role="menuitem" className={ITEM} onClick={() => { setMenu(false); setBlocking(true); }}>Block {t.title}</button>
          </Menu>
        )}
      </header>

      <div ref={log} role="log" aria-label={`Messages with ${t.title}`} aria-live="off" tabIndex={0} className="people-log">
        {/* mt-auto anchors a short thread to the composer instead of leaving a void above it. */}
        <ol className="mt-auto flex w-full flex-col">
          {t.messages.length >= THREAD_MAX && <li className="pb-4 text-center text-[13px] text-ink-2">The newest {THREAD_MAX} messages. Older ones are kept but not shown here.</li>}
          {t.messages.length === 0 && <li className="py-8 text-center text-[13.5px] text-ink-3">Say hello, and keep it about the subject.</li>}
          <Bubbles today={localDay(new Date())} messages={t.messages} onReport={setReporting} onEdit={edit} />
        </ol>
      </div>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>

      <form onSubmit={(e) => void send(e)} className="people-foot">
        {error && <p role="alert" className="mb-2 px-3 text-[13px] font-semibold text-ink">{error}</p>}
        {!t.mediaOpen && <p className="mb-2 px-3 text-[13px] text-ink-2">{REAL ? 'Links open once you have both replied.' : 'Pictures, files and links open once you have both replied.'}</p>}
        <div className="field-wrap people-write">
          {/* No picture or file can be sent on a real account yet, so there the button is not shown at all. */}
          {!REAL && (
            <button
              type="button"
              disabled
              aria-label={t.mediaOpen ? 'Pictures and files are not available in this version' : 'Pictures and files open once you have both replied'}
              title={t.mediaOpen ? 'Pictures and files are coming' : 'Pictures and files open once you have both replied'}
              className="people-round"
            >
              <Icon name={t.mediaOpen ? 'plus' : 'lock'} size={17} />
            </button>
          )}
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
          />
          {/* Disabled is a quiet solid circle: the dashed "not yet" outline read as broken on a round button. */}
          <button type="submit" disabled={!text.trim()} aria-label="Send" className={text.trim() ? 'btn btn-primary people-round !px-0' : 'people-round cursor-not-allowed'}>
            <Icon name="send" size={17} />
          </button>
        </div>
      </form>

      {reporting && <ReportSheet chatId={t.id} m={reporting} who={t.title} onClose={() => setReporting(null)} />}
      {blocking && <BlockSheet chatId={t.id} who={t.title} onClose={() => setBlocking(false)} />}
    </>
  );
}

/** The messages themselves. Typing in the box below does not draw them again; a new day does (`today`), for "Yesterday". */
const Bubbles = memo(function Bubbles({ messages, onReport, onEdit }: { today: string; messages: ChatMessage[]; onReport: (m: ChatMessage) => void; onEdit: (m: ChatMessage) => void }) {
  return shapeThread(messages).map((it, i) =>
    it.kind === 'day' ? (
      <li key={it.key} className={clsx('text-center text-[13px] text-ink-2', i > 0 ? 'mb-2 mt-5' : 'mb-2')}>{it.label}</li>
    ) : (
      <Bubble key={it.key} m={it.m} first={it.first} last={it.last} onReport={() => onReport(it.m)} onEdit={() => onEdit(it.m)} />
    ),
  );
});

/** One line per textarea: grow with the text up to 140px. */
function fit(el: HTMLTextAreaElement) {
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
}

/** How long a finger rests on a message before its menu opens, as in other chat apps. */
const HOLD_MS = 450;

function Bubble({ m, first, last, onReport, onEdit }: { m: ChatMessage; first: boolean; last: boolean; onReport: () => void; onEdit: () => void }) {
  const mine = m.mine;
  const reportable = !mine && m.state === 'delivered';
  const showTime = m.state === 'delivered' && last;
  const [menu, setMenu] = useState(false);
  const arrow = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const hold = useRef(0);
  const letGo = () => window.clearTimeout(hold.current);
  useEffect(() => letGo, []);
  const close = () => {
    setMenu(false);
    arrow.current?.focus({ preventScroll: true });
  };
  const copy = async () => {
    close();
    try {
      await navigator.clipboard.writeText(m.body);
      showToast({ text: 'Message copied' });
    } catch {
      showToast({ text: 'Could not copy. Select the text instead.' });
    }
  };
  return (
    <li className={clsx('flex flex-col', mine ? 'items-end' : 'items-start', first ? 'mt-2.5 first:mt-0' : 'mt-1')}>
      {/* The menu sits behind an arrow beside the bubble: shown on hover or focus, or press and hold on a phone.
          Nothing is added under the message, so the thread never moves. */}
      <div
        data-open={menu || undefined}
        onPointerDown={(e) => {
          letGo();
          if (e.pointerType !== 'mouse') hold.current = window.setTimeout(() => setMenu(true), HOLD_MS);
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onPointerMove={(e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 4) letGo(); }}
        onContextMenu={(e) => { if ((e.nativeEvent as PointerEvent).pointerType === 'touch') e.preventDefault(); }}
        className={clsx(
          'people-bubble relative whitespace-pre-wrap [overflow-wrap:anywhere] rounded-[18px] transition-opacity',
          // Only the last bubble of a run gets the tail corner.
          mine ? 'people-mine text-ink' : 'border border-rule people-theirs text-ink',
          last && (mine ? 'rounded-br-[6px]' : 'rounded-bl-[6px]'),
          m.state === 'sending' && 'opacity-70',
          // Held is a wait, not a "not sure": neutral ink, dashed, never copper.
          m.state === 'held' && 'border border-dashed border-ink-3',
          m.state === 'blocked' && 'border border-dashed border-bad bg-transparent text-ink-2',
        )}
      >
        {m.body}
        <button ref={arrow} type="button" onClick={() => setMenu(!menu)} aria-haspopup="menu" aria-expanded={menu} aria-controls={menu ? menuId : undefined} aria-label={`Options for the message from ${mine ? 'you' : m.author}: ${m.body.slice(0, 60)}`} data-mine={mine || undefined} className="people-arrow">
          <Icon name="down" size={16} />
        </button>
      </div>
      {menu && (
        <Menu id={menuId} anchor={arrow} start={!mine} onClose={close} label="Message options">
          <button type="button" role="menuitem" className={ITEM} onClick={() => void copy()}>Copy</button>
          {reportable && <button type="button" role="menuitem" className={ITEM} onClick={() => { setMenu(false); onReport(); }}>Report</button>}
        </Menu>
      )}
      {(showTime || m.state !== 'delivered') && (
        <div className="people-status mt-1 flex flex-wrap items-center gap-x-2 px-1 text-[13px] text-ink-2">
          {showTime && <time dateTime={m.at}>{clock(m.at)}</time>}
          {m.state === 'sending' && features.moderation && <span className="check-line" aria-hidden="true" />}
          {m.state === 'sending' && <span>{features.moderation ? 'Being checked, then delivered' : 'Waiting for a check that is not switched on yet. Not delivered.'}</span>}
          {m.state === 'held' && <span className="font-medium text-ink-2">{HELD_NOTE}</span>}
          {m.state === 'blocked' && (
            <>
              <span role="alert" className="flex items-center gap-1 font-semibold text-bad-ink">
                <Icon name="alert" size={13} /> Not sent. {m.reason}
              </span>
              <button type="button" onClick={onEdit} className="btn btn-tertiary h-8 px-2 text-[12.5px]">Edit and resend</button>
            </>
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

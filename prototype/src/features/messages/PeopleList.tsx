import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import clsx from 'clsx';
import { api } from '../../data/api';
import { explain } from '../../data/api/errors';
import { useQuery } from '../../data/api/hooks';
import type { ChatSummary } from '../../data/api/types';
import { REAL } from '../../data/mode';
import { circle, presence, type Presence } from '../../data/seed-student';
import { nodesById, peopleById, subjectOf, useApp } from '../../data/store';
import { pencilNote } from '../../data/store';
import { Avatar } from '../../ui/Avatar';
import { QueryView } from '../../ui/QueryView';
import { Dot, Segmented } from '../../ui/Tile';
import { ago, shortAgo } from '../../ui/time';
import { DRAFT_EVENT, readDraft } from './drafts';
import { MessageButton } from './MessageButton';
import { peopleRows, peopleSections, tabOf, type PeopleTab, type PersonRow } from './people-list';

const NOTE = 'Messages are checked and stored. A moderator can read one if it is reported.';
const ROW = 'mx-2 flex items-center gap-3 rounded-[14px] px-2.5 py-2.5 text-left transition-colors';
const H = 'px-4 text-[13px] font-semibold text-ink-2';

/** The tab goes along in every link, so opening a chat beside the list does not change the list. */
export const withTab = (path: string, tab: PeopleTab) => (tab === 'all' ? path : `${path}?tab=${tab}`);

/** People: what is waiting for an answer, then everyone the student can message, each person once. */
export function PeopleList({ activeId, activeRequest }: { activeId?: string; activeRequest?: string }) {
  const [params, setParams] = useSearchParams();
  const tab = tabOf(params.get('tab'));
  const chats = useQuery(() => api.chat.list(), [], ['chat']);
  const tabs: { id: PeopleTab; label: string }[] = [
    { id: 'all', label: 'Everyone' },
    { id: 'chats', label: 'Chats' },
    // A real class has no way to make a group chat yet, so there is nothing to show under Groups (audit #41).
    ...(REAL ? [] : [{ id: 'groups' as const, label: 'Groups' }]),
  ];
  return (
    <>
      <header className="px-4 pb-3 pt-4">
        <h1 className="text-[17px] font-semibold leading-tight tracking-[-0.01em]">People</h1>
        <p className="mt-1 text-[13px] text-ink-2">Tap anyone to message them. Studies only.</p>
        <div className="mt-3">
          <Segmented value={tab} options={tabs} onChange={(t) => setParams(t === 'all' ? {} : { tab: t }, { replace: true })} />
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto pb-6">
        {tab !== 'chats' && <Waiting activeRequest={activeRequest} groupsOnly={tab === 'groups'} tab={tab} />}
        <QueryView q={chats} what="Your chats">
          {(list) =>
            tab === 'all' ? <Everyone chats={list} activeId={activeId} />
              : tab === 'chats' ? <Chats list={list} activeId={activeId} />
                : <Groups list={list.filter((c) => c.kind === 'group')} activeId={activeId} />
          }
        </QueryView>
        <p className="mt-5 px-4 text-[12px] leading-snug text-ink-3">{NOTE}</p>
      </div>
    </>
  );
}

// ---------- Waiting for you ----------

function Waiting({ activeRequest, groupsOnly, tab }: { activeRequest?: string; groupsOnly: boolean; tab: PeopleTab }) {
  const navigate = useNavigate();
  const reqs = useQuery(() => api.chat.requests(), [], ['chat']);
  const invites = useQuery(() => (REAL ? Promise.resolve([]) : api.groups.invites()), [], ['chat']);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act = async (id: string, run: () => Promise<string | null | void>) => {
    setBusy(id);
    setError(null);
    try {
      const chat = await run();
      if (chat) navigate(withTab(`/messages/${chat}`, tab));
      // A declined request that is open beside the list has nothing left to show.
      else if (id === activeRequest) navigate(withTab('/messages', tab), { replace: true });
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(null);
    }
  };
  const r = !groupsOnly && reqs.status === 'ready' ? reqs.data : [];
  const g = invites.status === 'ready' ? invites.data : [];
  const n = r.length + g.length;
  if (!groupsOnly && reqs.status === 'error') return <p role="alert" className="px-4 pb-3 text-[13px] text-ink-2">Your requests did not load. Open this page again to retry.</p>;
  if (n === 0) return null;
  return (
    <section aria-labelledby="waiting-h" className="mb-5">
      <h2 id="waiting-h" className={clsx(H, 'flex justify-between')}>Waiting for you <span>{n}</span></h2>
      {error && <p role="alert" className="mt-2 px-4 text-[13px] font-semibold text-ink">{error}</p>}
      <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2 px-4">
        {r.map((x) => (
          <Ask key={x.id} busy={busy === x.id} on={x.id === activeRequest} name={x.from}
            onAccept={() => void act(x.id, () => api.chat.respond(x.id, 'accept'))}
            onDecline={() => void act(x.id, () => api.chat.respond(x.id, 'decline'))}>
            {/* The first message is one tap away, so nobody has to answer without reading it. */}
            <Link to={`/messages/requests/${x.id}`} aria-current={x.id === activeRequest ? 'page' : undefined} className="block">
              <span className="block text-[14px] font-semibold text-ink">{x.from} wants to chat</span>
              <span className="mt-0.5 block text-[13px] text-ink-2">{x.college || 'Not in your class'} · about {x.topic.label}</span>
              <span className="mt-0.5 block truncate text-[13px] text-ink-3">{x.firstMessage}</span>
            </Link>
          </Ask>
        ))}
        {g.map((x) => (
          <Ask key={x.id} busy={busy === x.id} name={x.groupName}
            onAccept={() => void act(x.id, () => api.groups.accept(x.id).then(() => x.id))}
            onDecline={() => void act(x.id, () => api.groups.decline(x.id))}>
            <span className="block text-[14px] font-semibold text-ink">Join "{x.groupName}"</span>
            <span className="mt-0.5 block text-[13px] text-ink-2">Group · {x.invitedBy} invited you</span>
          </Ask>
        ))}
      </ul>
    </section>
  );
}

function Ask({ children, busy, on = false, name, onAccept, onDecline }: { children: ReactNode; busy: boolean; on?: boolean; name: string; onAccept: () => void; onDecline: () => void }) {
  return (
    <li className={clsx('anim-appear rounded-[16px] border p-3.5', on ? 'border-ink-3 bg-[var(--fill)]' : 'border-rule bg-sheet')}>
      {children}
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={busy} onClick={onAccept} aria-label={`Accept: ${name}`} className="btn h-8 bg-ink px-3.5 text-[13px] text-paper">Accept</button>
        <button type="button" disabled={busy} onClick={onDecline} aria-label={`Decline: ${name}`} className="btn btn-tertiary h-8 px-3.5 text-[13px]">Decline</button>
      </div>
    </li>
  );
}

// ---------- Everyone ----------

/** The module Home says to revise, by the same rule, so the two screens agree: who else is on it comes first. */
function useMyModule(): string | undefined {
  const progress = useApp((s) => s.progress);
  const notes = useApp((s) => s.notes);
  const notToday = useApp((s) => s.notToday);
  const tone = useApp((s) => s.tone);
  // Nobody's presence is known when signed in, so there is no one to match.
  return circle.length ? pencilNote({ progress, notes, notToday, tone }).nodeId : undefined;
}

const moduleName = (id: string) => `${subjectOf(id)?.code ?? ''} Module ${(nodesById.get(id)?.code ?? '').replace(/\D/g, '')}`.trim();

function Everyone({ chats, activeId }: { chats: ChatSummary[]; activeId?: string }) {
  const mine = useMyModule();
  // The demo's circle names everyone. A signed-in class is read from its members.
  const mates = useQuery(() => (circle.length ? Promise.resolve([]) : api.groups.classmates()), []);
  const reqs = useQuery(() => api.chat.requests(), [], ['chat']);
  const waiting = reqs.status === 'ready' ? reqs.data.map((r) => r.fromId) : [];
  const rows = peopleRows({ circle, classmates: mates.status === 'ready' ? mates.data : [], chats, presence, nameOf: (id) => peopleById.get(id)?.name, waiting });
  const title: Record<string, string> = { near: mine ? `On ${moduleName(mine)}, like you` : '', class: 'Your class', beyond: 'Other colleges', teacher: 'Teachers' };
  return (
    <>
      {peopleSections(rows, mine).map((s) => (
        <section key={s.id} aria-labelledby={`ppl-${s.id}`} className="mb-5">
          <h2 id={`ppl-${s.id}`} className={H}>{title[s.id]}</h2>
          <ul className="mt-1 space-y-px">{s.rows.map((r) => <Person key={r.id} r={r} near={s.id === 'near'} active={!!r.chat && r.chat.id === activeId} />)}</ul>
        </section>
      ))}
      {mates.status === 'error' && <p role="alert" className="px-4 text-[13px] text-ink-2">Your class list did not load. Open this page again to retry.</p>}
      {mates.status === 'ready' && !rows.some((r) => r.ring === 'class') && (
        <div className="anim-appear px-4 py-2">
          <p className="text-[14px] font-semibold text-ink">Nobody else from your class is here yet</p>
          <p className="mt-1 text-[13px] leading-snug text-ink-2">When a classmate joins, they show up here and you can message them.</p>
          <Link to="/classroom" className="btn btn-secondary mt-3">Invite classmates</Link>
        </div>
      )}
    </>
  );
}

function doing(p: Presence | undefined): string {
  if (!p) return '';
  if (p.state === 'studying') return `${subjectOf(p.nodeId)?.code ?? ''} ${nodesById.get(p.nodeId)?.code ?? ''} · ${p.minutes} min`;
  return p.state === 'offline' ? `seen ${ago(p.seen)}` : p.note;
}

/** What the chat header says about someone: what they are on now, when that is known. */
export const nowLine = (id: string | undefined): string => {
  const p = id ? presence[id] : undefined;
  return p?.state === 'studying' ? `on ${moduleName(p.nodeId)} now` : doing(p);
};

export function Face({ id, name, size = 36 }: { id: string; name: string; size?: number }) {
  const p = presence[id];
  return (
    <span className="relative shrink-0">
      <Avatar id={id} name={name} size={size} />
      {p && <Dot state={p.state} />}
    </span>
  );
}

function Lines({ name, line, when }: { name: string; line: ReactNode; when?: string }) {
  return (
    <>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[14px] font-semibold">{name}</span>
        {line && <span className="mt-0.5 block truncate text-[13px] text-ink-2">{line}</span>}
      </span>
      {when && <span className="shrink-0 self-start pt-0.5 text-[12px] text-ink-2">{shortAgo(when)}</span>}
    </>
  );
}

/** Drafts are typed in the thread beside this list on a laptop; a row redraws when its own draft changes. */
const onDraft = (cb: () => void) => {
  window.addEventListener(DRAFT_EVENT, cb);
  return () => window.removeEventListener(DRAFT_EVENT, cb);
};

const lastLine = (c: ChatSummary, unsent: string): ReactNode => {
  const draft = unsent.trim().replace(/\s+/g, ' ');
  if (draft) return <><span className="font-semibold">Draft: </span>{draft}</>;
  return c.last ? `${c.lastMine ? 'You: ' : ''}${c.last}` : 'No messages yet';
};

function Person({ r, near, active }: { r: PersonRow; near: boolean; active: boolean }) {
  if (r.chat) return <ChatRow c={r.chat} id={r.id} tab="all" active={active} />;
  const away = near && r.ring === 'beyond' && r.presence?.state === 'studying';
  return (
    <li>
      <MessageButton personId={r.id} name={r.name} className={clsx(ROW, 'w-[calc(100%-1rem)] hoverable:bg-paper')}>
        <Face id={r.id} name={r.name} />
        <Lines name={r.name} line={away ? `Another college · ${r.presence?.state === 'studying' ? r.presence.minutes : 0} min in` : doing(r.presence)} />
      </MessageButton>
    </li>
  );
}

function ChatRow({ c, id, tab, active }: { c: ChatSummary; id: string; tab: PeopleTab; active: boolean }) {
  const unsent = useSyncExternalStore(onDraft, () => readDraft(c.id));
  return (
    <li>
      <Link to={withTab(`/messages/${c.id}`, tab)} aria-current={active ? 'page' : undefined} className={clsx(ROW, active ? 'bg-[var(--fill)]' : 'hoverable:bg-paper')}>
        <Face id={id} name={c.title} />
        <Lines name={c.title} line={lastLine(c, unsent)} when={c.last ? c.at : undefined} />
      </Link>
    </li>
  );
}

// ---------- Chats and Groups ----------

function Chats({ list, activeId }: { list: ChatSummary[]; activeId?: string }) {
  const sent = useQuery(() => api.chat.sent(), [], ['chat']);
  return (
    <>
      {list.length === 0 ? (
        <div className="anim-appear px-4 py-2">
          <p className="text-[14px] font-semibold text-ink">No chats yet</p>
          <p className="mt-1 text-[13px] leading-snug text-ink-2">Pick anyone under Everyone to start one.</p>
        </div>
      ) : (
        <ul className="space-y-px">{list.map((c) => <ChatRow key={c.id} c={c} id={c.peerId ?? c.id} tab="chats" active={c.id === activeId} />)}</ul>
      )}
      {sent.status === 'ready' && sent.data.length > 0 && (
        <section aria-labelledby="sent-h" className="mt-5">
          <h2 id="sent-h" className={H}>You asked</h2>
          <ul className="mt-1 px-4">
            {sent.data.map((s) => (
              <li key={s.id} className="py-2 text-[13px]">
                <span className="font-semibold text-ink">{s.to}</span>
                <span className="block truncate text-ink-2">{s.status === 'accepted' ? 'Accepted' : 'Waiting'} · about {s.topicLabel}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Groups({ list, activeId }: { list: ChatSummary[]; activeId?: string }) {
  if (list.length === 0)
    return (
      <div className="anim-appear px-4 py-2">
        <p className="text-[14px] font-semibold text-ink">No groups yet</p>
        <p className="mt-1 text-[13px] leading-snug text-ink-2">A group you join shows up here.</p>
      </div>
    );
  return <ul className="space-y-px">{list.map((c) => <ChatRow key={c.id} c={c} id={c.id} tab="groups" active={c.id === activeId} />)}</ul>;
}

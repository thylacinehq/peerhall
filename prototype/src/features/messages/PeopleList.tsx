import { BackArrow } from '../../ui/BackArrow';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api } from '../../data/api';
import { explain } from '../../data/api/errors';
import { useQuery, type Query } from '../../data/api/hooks';
import type { ChatSummary, Classmate } from '../../data/api/types';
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
import { peopleRows, peopleSections, tabOf, waitingAt, type PeopleTab, type PersonRow } from './people-list';

const NOTE = 'Messages are checked and stored. A moderator can read one if it is reported.';
const ROW = 'people-row';
const H = 'people-h';

/** The tab goes along in every link, so opening a chat beside the list does not change the list. */
export const withTab = (path: string, tab: PeopleTab) => (tab === 'all' ? path : `${path}?tab=${tab}`);

/**
 * People, in the shared frame: what waits for an answer is the bright card, then the list, each person once. The filter
 * and the first group share a card (on Everyone that is who is on the same module), the other groups the one under it.
 */
export function PeopleList({ activeId, activeRequest }: { activeId?: string; activeRequest?: string }) {
  const [params, setParams] = useSearchParams();
  const tab = tabOf(params.get('tab'));
  const chats = useQuery(() => api.chat.list(), [], ['chat']);
  const sent = useQuery(() => api.chat.sent(), [], ['chat']);
  const list = chats.status === 'ready' ? chats.data : [];
  const every = useEveryone(list);
  const tabs: { id: PeopleTab; label: string }[] = [
    { id: 'all', label: 'Everyone' },
    { id: 'chats', label: 'Chats' },
    // A real class has no way to make a group chat yet, so there is nothing to show under Groups (audit #41).
    ...(REAL ? [] : [{ id: 'groups' as const, label: 'Groups' }]),
  ];
  const section = (s: (typeof every.sections)[number]) => (
    <section key={s.id} aria-labelledby={`ppl-${s.id}`}>
      <h2 id={`ppl-${s.id}`} className={H}>{every.title[s.id]}</h2>
      <ul>{s.rows.map((r) => <Person key={r.id} r={r} near={s.id === 'near'} active={!!r.chat && r.chat.id === activeId} />)}</ul>
    </section>
  );
  const [first, ...rest] = every.sections;
  const asked = tab === 'chats' && sent.status === 'ready' ? sent.data : [];
  return (
    <>
      <header className="people-title">
        <div className="flex items-center gap-3">
          <BackArrow to="/me/people" className="lg:hidden" />
          <h1>People</h1>
        </div>
        <p className="mt-1 text-[13px] text-ink-2">Tap anyone to message them. Studies only.</p>
      </header>
      <Waiting activeRequest={activeRequest} tab={tab} />
      <div className="home-side-card people-first">
        <Segmented value={tab} options={tabs} onChange={(t) => setParams(t === 'all' ? {} : { tab: t }, { replace: true })} />
        <QueryView q={chats} what="Your chats">
          {() =>
            tab === 'all' ? <>{first && section(first)}<ClassNote mates={every.mates} alone={every.alone} /></>
              : tab === 'chats' ? <Chats list={list} activeId={activeId} />
                : <Groups list={list.filter((x) => x.kind === 'group')} activeId={activeId} />
          }
        </QueryView>
      </div>
      {tab === 'all' && chats.status === 'ready' && rest.length > 0 && <div className="home-side-card home-side-ask people-rest">{rest.map(section)}</div>}
      {asked.length > 0 && (
        <section aria-labelledby="sent-h" className="home-side-card home-side-ask people-rest">
          <h2 id="sent-h" className={H}>You asked</h2>
          <ul>
            {asked.map((s) => (
              <li key={s.id} className="py-1.5 text-[13px]">
                <span className="text-[14px] font-semibold text-ink">{s.to}</span>
                <span className="block truncate text-ink-2">{s.status === 'accepted' ? 'Accepted' : 'Waiting'} · about {s.topicLabel}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="px-[18px] text-[13px] leading-snug text-ink-2">{NOTE}</p>
    </>
  );
}

// ---------- Waiting for you ----------

/** Requests and group invites, one at a time, on the page's one bright card. With none it says what this page is for. */
function Waiting({ activeRequest, tab }: { activeRequest?: string; tab: PeopleTab }) {
  const navigate = useNavigate();
  const reqs = useQuery(() => api.chat.requests(), [], ['chat']);
  const invites = useQuery(() => (REAL ? Promise.resolve([]) : api.groups.invites()), [], ['chat']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const card = useRef<HTMLElement>(null);
  const items: Ask[] = [
    ...(reqs.status === 'ready' ? reqs.data : []).map((x): Ask => ({
      id: x.id, name: x.from, line: `wants to chat about ${x.topic.label}`, from: x.college || 'Not in your class', first: x.firstMessage, to: `/messages/requests/${x.id}`,
      accept: () => api.chat.respond(x.id, 'accept'), decline: () => api.chat.respond(x.id, 'decline'),
    })),
    ...(invites.status === 'ready' ? invites.data : []).map((x): Ask => ({
      id: x.id, name: x.groupName, line: `${x.invitedBy} asked you to join this group`,
      accept: () => api.groups.accept(x.id).then(() => x.id), decline: () => api.groups.decline(x.id),
    })),
  ];
  const at = waitingAt(items.map((x) => x.id), turn, activeRequest);
  const x = items[at];
  // Opening a request from a link moves the card to it, so "Next" goes on from there.
  useEffect(() => {
    if (activeRequest) setTurn(at);
  }, [activeRequest, at]);

  const act = async (run: () => Promise<string | null | void>) => {
    setBusy(true);
    setError(null);
    try {
      const chat = await run();
      if (chat) navigate(withTab(`/messages/${chat}`, tab));
      // The answered card is gone with its buttons: the keyboard goes on from the card that took its place.
      else card.current?.focus({ preventScroll: true });
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  };

  if (!x) {
    const failed = reqs.status === 'error';
    return (
      <section ref={card} tabIndex={-1} aria-label="Waiting for you" className="people-wait" data-idle={failed ? undefined : ''}>
        <div className="now-card">
          <p className="text-[13px] font-semibold">{failed ? 'Requests' : reqs.status === 'loading' ? 'Looking for requests' : 'Nobody is waiting on you'}</p>
          <p className="people-who">{failed ? 'Did not load' : 'People'}</p>
          {failed ? (
            <button type="button" onClick={reqs.retry} className="hit text-[14.5px] font-semibold underline underline-offset-4">Try again</button>
          ) : (
            <p className="text-[14.5px] leading-snug">Tap anyone to message them. Studies only.</p>
          )}
        </div>
      </section>
    );
  }
  // A request open beside the list has its own Accept and Decline there, so the card does not repeat them.
  const beside = x.id === activeRequest;
  const text = (
    <>
      <span className="people-who block">{x.name}</span>{' '}
      <span className="block text-[14.5px] leading-snug">{x.line}.</span>
      {x.from && <span className="block text-[14.5px] leading-snug">{x.from}</span>}
      {x.first && <span className="people-said">{x.first}</span>}
    </>
  );
  return (
    <section ref={card} tabIndex={-1} aria-labelledby="waiting-h" className="people-wait">
      <div className="now-card">
        <h2 id="waiting-h" className="flex justify-between gap-3 text-[13px] font-semibold">
          Waiting for you {items.length > 1 && <span role="status" className="tabular-nums">{at + 1} of {items.length}</span>}
        </h2>
        {/* The whole first message is one tap away, so nobody has to answer without reading it. */}
        {x.to ? <Link key={x.id} to={withTab(x.to, tab)} aria-current={beside ? 'page' : undefined} className="anim-fade block">{text}</Link> : <div key={x.id} className="anim-fade">{text}</div>}
        {error && <p role="alert" className="mt-2 text-[13px] font-semibold">{error}</p>}
        {(!beside || items.length > 1) && (
          <div className="mt-3.5 flex items-center gap-1.5">
            {!beside && (
              <>
                <button type="button" disabled={busy} onClick={() => void act(x.accept)} aria-label={`Accept: ${x.name}`} className="btn h-8 bg-paper px-3.5 text-[13px] text-ink">Accept</button>
                <button type="button" disabled={busy} onClick={() => void act(x.decline)} aria-label={`Decline: ${x.name}`} className="btn h-8 px-3.5 text-[13px]">Decline</button>
              </>
            )}
            {items.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setTurn((at + 1) % items.length);
                  // The open request holds the card, so moving on closes it.
                  if (beside) navigate(withTab('/messages', tab), { replace: true });
                }}
                className="hit ml-auto text-[13px] font-semibold"
              >
                Next
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

interface Ask {
  id: string;
  name: string;
  line: string;
  from?: string;
  first?: string;
  to?: string;
  accept: () => Promise<string | null | void>;
  decline: () => Promise<string | null | void>;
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

/** Everyone the student can message, in the list's groups, with each group's name. */
function useEveryone(chats: ChatSummary[]) {
  const mine = useMyModule();
  // The demo's circle names everyone. A signed-in class is read from its members.
  const mates = useQuery(() => (circle.length ? Promise.resolve([]) : api.groups.classmates()), []);
  const reqs = useQuery(() => api.chat.requests(), [], ['chat']);
  const waiting = reqs.status === 'ready' ? reqs.data.map((r) => r.fromId) : [];
  const rows = peopleRows({ circle, classmates: mates.status === 'ready' ? mates.data : [], chats, presence, nameOf: (id) => peopleById.get(id)?.name, waiting });
  const title: Record<string, string> = { near: mine ? `On ${moduleName(mine)}, like you` : '', class: 'Your class', beyond: REAL ? 'Outside your class' : 'Other colleges', teacher: 'Teachers' };
  return { sections: peopleSections(rows, mine), title, mates, alone: !rows.some((r) => r.ring === 'class') };
}

/** The class list did not load, or nobody else has joined yet. */
function ClassNote({ mates, alone }: { mates: Query<Classmate[]>; alone: boolean }) {
  if (mates.status === 'error')
    return (
      <p role="alert" className="mt-3 text-[13px] text-ink-2">
        Your class list did not load.{' '}
        <button type="button" onClick={mates.retry} className="hit font-semibold text-ink underline-offset-4 hoverable:underline">Try again</button>
      </p>
    );
  if (mates.status !== 'ready' || !alone) return null;
  return (
    <div className="anim-appear mt-4">
      <p className="text-[14px] font-semibold text-ink">Nobody else from your class is here yet</p>
      <p className="mt-1 text-[13px] leading-snug text-ink-2">When a classmate joins, they show up here and you can message them.</p>
      <Link to="/classroom" className="btn btn-secondary mt-3">Invite classmates</Link>
    </div>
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
    <span className="people-face relative shrink-0">
      <Avatar id={id} name={name} size={size} />
      {p && <Dot state={p.state} />}
    </span>
  );
}

function Lines({ name, line, when }: { name: string; line: ReactNode; when?: string }) {
  return (
    <span className="min-w-0 flex-1 leading-tight">
      <span className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-[14.5px] font-bold">{name}</span>{' '}
        {when && <span className="shrink-0 text-[13px] text-ink-2">{shortAgo(when)}</span>}
      </span>{' '}
      {line && <span className="mt-0.5 block truncate text-[13px] text-ink-2">{line}</span>}
    </span>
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
      <MessageButton personId={r.id} name={r.name} className={ROW}>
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
      <Link to={withTab(`/messages/${c.id}`, tab)} aria-current={active ? 'page' : undefined} className={ROW}>
        <Face id={id} name={c.title} />
        <Lines name={c.title} line={lastLine(c, unsent)} when={c.last ? c.at : undefined} />
      </Link>
    </li>
  );
}

// ---------- Chats and Groups ----------

function Chats({ list, activeId }: { list: ChatSummary[]; activeId?: string }) {
  if (list.length === 0)
    return (
      <div className="anim-appear mt-4">
        <p className="text-[14px] font-semibold text-ink">No chats yet</p>
        <p className="mt-1 text-[13px] leading-snug text-ink-2">Pick anyone under Everyone to start one.</p>
      </div>
    );
  return <ul className="mt-3">{list.map((c) => <ChatRow key={c.id} c={c} id={c.peerId ?? c.id} tab="chats" active={c.id === activeId} />)}</ul>;
}

function Groups({ list, activeId }: { list: ChatSummary[]; activeId?: string }) {
  if (list.length === 0)
    return (
      <div className="anim-appear mt-4">
        <p className="text-[14px] font-semibold text-ink">No groups yet</p>
        <p className="mt-1 text-[13px] leading-snug text-ink-2">A group you join shows up here.</p>
      </div>
    );
  return <ul className="mt-3">{list.map((c) => <ChatRow key={c.id} c={c} id={c.id} tab="groups" active={c.id === activeId} />)}</ul>;
}

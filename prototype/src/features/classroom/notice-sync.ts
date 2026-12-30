/**
 * Class notices on the server. The store's `noticeCards` stays what the screens read; with a server behind it,
 *   - pull: the class's merged notices replace the cards that came from the server (their ids are the server's uuids,
 *     which is what SeenVia's "who has seen this" needs);
 *   - push: a card added here (pasted, or ticked from a chat export) goes to post_or_merge, and the card is replaced
 *     by what the server answers, so a notice the class already had merges into it instead of doubling.
 * A failed post leaves the card on the device and is tried again at the next sign-in or when the phone is back online.
 */
import { api } from '../../data/api';
import { idMapLoader, type IdMap } from '../../data/api/idmap';
import { REAL } from '../../data/mode';
import { nodes } from '../../data/seed';
import { useApp } from '../../data/store';
import type { ServerNotice } from '../../data/api/types';
import type { NoticeCard } from '../../ingest/notice';
import { dedupeCards, isServerId } from '../../ingest/notice-dedupe';
import { inZone } from '../../ingest/dates';
import { classDateCtx } from './noticeCtx';
import { UNSENT_NOTICES_KEY } from '../../data/signout-clear';

export { isServerId };

// REAL: the store already holds server ids. Demo with a server (tests): matched by code, never cached while `nodes` is [].
const idMap = idMapLoader(REAL, async () => (await api.syllabus()).nodes, nodes);

/** A server notice as the card the screens already know how to show. */
export function toCard(n: ServerNotice, ids: IdMap): NoticeCard {
  const subjectId = ids.toSeed(n.subjectId);
  return {
    id: n.id,
    kind: n.kind,
    title: n.title,
    subjectId,
    subjectIds: subjectId ? [subjectId] : [],
    due: n.due ? { start: inZone(n.due.start, classDateCtx().timeZone), allDay: n.due.allDay, phrase: '', ambiguous: null, basis: 'explicit', pos: 0 } : undefined,
    dateCandidates: [],
    confidence: 'sure',
    reasons: [],
    doubts: [],
    sourceText: '',
    receivedAt: n.createdAt,
    seenVia: n.seenVia,
    manyDates: false,
    // Only a date a person has looked at counts as confirmed; an inferred one stays "not sure".
    dueConfirmed: n.dateState === 'checked' ? true : undefined,
    seenByMe: n.seenByMe,
    postedByMe: n.postedByMe,
    postedBy: n.postedBy,
    ...(n.layer ? { layer: n.layer, waiting: !!n.waiting } : {}),
  };
}

/** The server owns identity, count, date and its confirmation; the device keeps what only it knows (the text and the doubts). */
const withServer = (device: NoticeCard, server: NoticeCard): NoticeCard => ({
  ...device,
  id: server.id,
  kind: server.kind,
  title: server.title,
  due: server.due ?? device.due,
  seenVia: server.seenVia,
  dueConfirmed: server.dueConfirmed,
  seenByMe: server.seenByMe ?? device.seenByMe,
  postedByMe: server.postedByMe ?? device.postedByMe,
  postedBy: server.postedBy ?? device.postedBy,
  subjectId: device.subjectId ?? server.subjectId,
  ...(server.layer ? { layer: server.layer, waiting: !!server.waiting } : {}),
});

let applying = false;
const failed = new Set<string>();
const posting = new Set<string>();
/** Device id to the server's id, so Undo still finds a card that was swapped for the server's while the toast was up. */
const sentAs = new Map<string, string>();
/** Undone while its post was still on the way: taken back as soon as the server answers. */
const undone = new Set<string>();
/** Repeats of a notice this person had already posted. Undoing the repeat must not take back the first one. */
const repeats = new Set<string>();

/** Undo an add, wherever the card has got to by now: still here, on its way, or already on the server. */
export function undoCard(id: string): void {
  if (repeats.has(id)) return;
  if (posting.has(id)) undone.add(id);
  useApp.getState().removeNoticeCard(sentAs.get(id) ?? id);
}

/** Replaces the cards that came from the server with the class's current notices. Device-only cards stay. */
export async function pullNotices(): Promise<void> {
  const items = await api.notices.list();
  if (!items) return;
  const ids = await idMap();
  applying = true;
  try {
    useApp.setState((s) => ({ noticeCards: [...items.map((i) => toCard(i, ids)), ...s.noticeCards.filter((c) => !isServerId(c.id))] }));
  } finally {
    applying = false;
  }
}

const SWAP_WAIT_MS = 100;
let answers: { card: NoticeCard; next: NoticeCard; done: (kept: boolean) => void }[] = [];
let swapTimer: ReturnType<typeof setTimeout> | undefined;
/**
 * Swaps a posted card for the server's. While other posts are still on their way it waits up to SWAP_WAIT_MS, so the
 * answers to a whole calendar change the store together. False: the card was undone meanwhile and is not swapped in.
 */
function swapIn(card: NoticeCard, next: NoticeCard): Promise<boolean> {
  return new Promise((done) => {
    answers.push({ card, next, done });
    if (answers.length >= posting.size) swapAll();
    else swapTimer ??= setTimeout(swapAll, SWAP_WAIT_MS);
  });
}

function swapAll() {
  clearTimeout(swapTimer);
  swapTimer = undefined;
  const batch = answers.map((a) => ({ ...a, kept: !undone.delete(a.card.id) }));
  answers = [];
  const kept = batch.filter((a) => a.kept);
  for (const a of kept) sentAs.set(a.card.id, a.next.id);
  // Undone, but a pull brought the server's copy in while this waited: it goes too, and pushCard takes it back there.
  const gone = new Set(batch.filter((a) => !a.kept).map((a) => a.next.id));
  applying = true;
  try {
    if (batch.length)
      useApp.setState((s) => ({
        noticeCards: kept.reduce((list, a) => [withServer(a.card, a.next), ...list.filter((c) => c.id !== a.card.id && c.id !== a.next.id)], s.noticeCards.filter((c) => !gone.has(c.id))),
      }));
  } finally {
    applying = false;
    for (const a of batch) a.done(a.kept);
  }
}

/** Posts one device card and swaps it for the server's answer. */
export async function pushCard(card: NoticeCard): Promise<void> {
  if (isServerId(card.id) || posting.has(card.id)) return;
  posting.add(card.id);
  // Added again after an undo: the old server copy is not this one.
  sentAs.delete(card.id);
  try {
    const ids = await idMap();
    // The server wants its own subject id; a card about a subject it does not know goes without one.
    const sent = { ...card, subjectId: ids.toServer(card.subjectId) };
    const item = await api.notices.post(sent);
    if (!item) return;
    if (!(await swapIn(card, toCard(item, ids)))) {
      await api.notices.retract(item.id).catch(() => {});
      return;
    }
    failed.delete(card.id);
  } catch {
    failed.add(card.id);
  } finally {
    undone.delete(card.id);
    posting.delete(card.id);
  }
}

/**
 * Demo: a card for the college or the whole syllabus goes to the in-memory board, which says whether it still waits
 * for a second person. With a server, pushCard does this through post_wide_item.
 */
export async function settleWide(card: NoticeCard): Promise<void> {
  if (api.backend === 'supabase' || !card.layer || card.layer === 'class') return;
  const item = await api.notices.post(card);
  if (!item) return;
  useApp.setState((s) => ({ noticeCards: s.noticeCards.map((c) => (c.id === card.id ? { ...c, waiting: !!item.waiting, seenVia: item.seenVia } : c)) }));
}

/** "I looked at this and it is right." */
export async function confirmCard(id: string): Promise<void> {
  const item = await api.notices.confirm(id);
  if (!item) return;
  const next = toCard(item, await idMap());
  useApp.setState((s) => ({ noticeCards: s.noticeCards.map((c) => (c.id === id ? withServer(c, next) : c)) }));
}

/**
 * Remove, after its undo window. A device-only card just goes. A server card is taken back first and leaves the
 * screen only once the server agrees, so a refusal (not the poster, offline) throws for the screen to say so,
 * instead of the card vanishing and coming back at the next pull.
 */
export async function removeCard(card: NoticeCard): Promise<void> {
  if (isServerId(card.id)) await api.notices.retract(card.id);
  applying = true;
  try {
    useApp.setState((s) => ({ noticeCards: s.noticeCards.filter((c) => c.id !== card.id) }));
  } finally {
    applying = false;
  }
}

// ---------- Cards not on the server yet survive a reload ----------
// A card added here (pasted, or imported from a chat, dated or not) lives in memory until the server takes it. If the
// tab closes first, it would be lost; so the unsent ones are kept on this device, tagged with the class, and posted
// again at the next sign-in. Sign-out clears them (signout-clear.ts), so they are never posted as the next person.
const UNSENT_MAX = 200; // a whole calendar added offline
let unsentClass = '';
// Nothing is written until the kept cards were read back: a pull before that would otherwise wipe them.
let restored = false;

function saveUnsent(cards: NoticeCard[]) {
  if (!restored) return;
  try {
    const unsent = cards.filter((c) => !isServerId(c.id)).slice(0, UNSENT_MAX);
    if (unsent.length) localStorage.setItem(UNSENT_NOTICES_KEY, JSON.stringify({ classId: unsentClass, cards: unsent }));
    else localStorage.removeItem(UNSENT_NOTICES_KEY);
  } catch {
    /* full or blocked: the card still shows this visit */
  }
}

/** Puts back the cards this device had not sent yet, if they belong to the class this person is in now. */
export async function restoreUnsent(): Promise<void> {
  if (api.backend !== 'supabase') return;
  try {
    await readBack();
  } finally {
    // Offline or no class yet: the class is unknown, so the kept cards are left alone until the next catch-up.
    restored = !!unsentClass;
    saveUnsent(useApp.getState().noticeCards);
  }
}

async function readBack() {
  unsentClass = (await api.classInfo?.().catch(() => null))?.classId ?? '';
  let kept: { classId?: string; cards?: NoticeCard[] } | null = null;
  try {
    kept = JSON.parse(localStorage.getItem(UNSENT_NOTICES_KEY) ?? 'null');
  } catch {
    kept = null;
  }
  if (!kept || !unsentClass || kept.classId !== unsentClass || !Array.isArray(kept.cards)) return;
  const back = kept.cards.filter((c) => c && typeof c.id === 'string' && typeof c.title === 'string' && !isServerId(c.id));
  if (!back.length) return;
  useApp.setState((s) => {
    const have = new Set(s.noticeCards.map((c) => c.id));
    return { noticeCards: [...s.noticeCards, ...back.filter((c) => !have.has(c.id))] };
  });
}

/** What one change to the cards means for the server: new device cards are posted, removed server cards are taken back. */
function follow(now: NoticeCard[], before: NoticeCard[]) {
  const have = new Set(now.map((c) => c.id));
  const had = new Set(before.map((c) => c.id));
  const added = now.filter((c) => !isServerId(c.id) && !had.has(c.id));
  const gone = before.filter((c) => isServerId(c.id) && !have.has(c.id));
  // Adding a card can fold a server card into it. That is a repeat of the same notice, not taking the old one back.
  if (added.length && gone.some((c) => c.postedByMe || c.seenByMe)) for (const c of added) repeats.add(c.id);
  for (const c of now) if (!isServerId(c.id) && !failed.has(c.id) && !posting.has(c.id)) void pushCard(c);
  if (!added.length) for (const c of gone) void api.notices.retract(c.id).catch(() => {});
}

/** Adds a whole calendar or chat import: the same as addNoticeCard for each card in turn, but the store changes once. */
export function addCards(cards: NoticeCard[]): void {
  if (!cards.length) return;
  let list = useApp.getState().noticeCards;
  for (const c of cards) {
    const before = list;
    list = dedupeCards([c, ...before]);
    if (started) follow(list, before);
  }
  applying = true;
  try {
    useApp.setState({ noticeCards: list });
  } finally {
    applying = false;
  }
}

let started = false;
/** Watches the store: new device cards are posted, removed server cards are taken back. Safe to call again. */
export function startNoticeSync(): void {
  if (started || api.backend !== 'supabase') return;
  started = true;
  useApp.subscribe((s, prev) => {
    if (s.noticeCards !== prev.noticeCards) saveUnsent(s.noticeCards);
    if (applying || s.noticeCards === prev.noticeCards) return;
    follow(s.noticeCards, prev.noticeCards);
  });
}

/** How often the class's notices are read again while the tab is visible. Nothing is read while it is hidden. */
export const NOTICE_POLL_MS = 60_000;
let polling = false;
/**
 * Keeps notices fresh without a reload: read again when the tab becomes visible, and once a minute while it stays
 * visible. Started once per page load with a server behind it; safe to call again.
 */
export function startNoticePolling(): void {
  if (polling || api.backend !== 'supabase' || typeof document === 'undefined') return;
  polling = true;
  const pull = () => {
    if (!document.hidden) void pullNotices().catch(() => {});
  };
  setInterval(pull, NOTICE_POLL_MS);
  document.addEventListener('visibilitychange', pull);
}

/** Posts every device card again, for after the phone has been offline. */
export async function retryCards(): Promise<void> {
  failed.clear();
  for (const c of useApp.getState().noticeCards) if (!isServerId(c.id)) await pushCard(c);
}

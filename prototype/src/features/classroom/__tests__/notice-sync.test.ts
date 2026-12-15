import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoticeCard } from '../../../ingest/notice';
import { nodes } from '../../../data/seed';
import type { KNode } from '../../../data/types';

const serverNodes: KNode[] = [{ id: '11111111-1111-4111-8111-111111111111', kind: 'subject', name: 'Algorithms', code: 'DAA', parentId: null }];
const SERVER_SUBJECT = serverNodes[0].id;
const ITEM_ID = '99999999-9999-4999-8999-999999999999';

const post = vi.fn();
vi.mock('../../../data/api', () => ({
  api: {
    backend: 'supabase',
    syllabus: async () => ({ nodes: serverNodes, subjectIds: [], examPortion: [] }),
    notices: { list: async () => [], post: (c: unknown) => post(c), confirm: vi.fn(), retract: vi.fn(async () => undefined) },
  },
}));

const { pushCard, toCard, pullNotices, isServerId, removeCard } = await import('../notice-sync');
const { useApp } = await import('../../../data/store');
const { buildIdMap } = await import('../../../data/api/idmap');

const card = (o: Partial<NoticeCard> = {}): NoticeCard =>
  ({ id: 'hash1', kind: 'series-test', title: 'DAA test', subjectId: 'daa', subjectIds: ['daa'], dateCandidates: [], confidence: 'sure', reasons: [], doubts: [], sourceText: 't', receivedAt: 'x', seenVia: 1, manyDates: false, ...o }) as NoticeCard;
const item = (o = {}) => ({ id: ITEM_ID, kind: 'series-test', title: 'DAA test', subjectId: SERVER_SUBJECT, dateState: 'inferred', seenVia: 3, createdAt: '2026-12-10T00:00:00Z', ...o });

describe('notice sync', () => {
  beforeEach(() => {
    post.mockReset();
    useApp.setState({ noticeCards: [] });
  });

  it('shows a server notice as a card with its uuid and a subject the screens know', () => {
    const c = toCard(item({ due: { start: '2026-12-16T04:00:00Z', allDay: false }, dateState: 'checked' }) as never, buildIdMap(serverNodes, nodes));
    expect(isServerId(c.id)).toBe(true);
    expect(c).toMatchObject({ subjectId: 'daa', seenVia: 3, dueConfirmed: true, due: { start: '2026-12-16T04:00:00Z' } });
    expect(toCard(item({ dateState: 'inferred' }) as never, buildIdMap(serverNodes, nodes)).dueConfirmed).toBeUndefined();
  });

  it('posts a device card with the SERVER subject id and swaps in what the server answers', async () => {
    post.mockResolvedValue(item());
    useApp.setState({ noticeCards: [card()] });
    await pushCard(card());
    expect(post.mock.calls[0][0]).toMatchObject({ id: 'hash1', subjectId: SERVER_SUBJECT });
    const cards = useApp.getState().noticeCards;
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ id: ITEM_ID, seenVia: 3, subjectId: 'daa', sourceText: 't' });
  });

  it('a notice the class already had merges into one card, not two', async () => {
    useApp.setState({ noticeCards: [{ ...toCard(item() as never, buildIdMap(serverNodes, nodes)) }, card()] });
    post.mockResolvedValue(item({ seenVia: 4 }));
    await pushCard(card());
    const cards = useApp.getState().noticeCards;
    expect(cards.map((c) => c.id)).toEqual([ITEM_ID]);
    expect(cards[0].seenVia).toBe(4);
  });

  it('a failed post keeps the card on the device', async () => {
    post.mockRejectedValue(new Error('offline'));
    useApp.setState({ noticeCards: [card()] });
    await pushCard(card());
    expect(useApp.getState().noticeCards.map((c) => c.id)).toEqual(['hash1']);
  });

  it('pulling keeps device-only cards and replaces server cards', async () => {
    const { api } = await import('../../../data/api');
    (api.notices as { list: unknown }).list = async () => [item({ title: 'fresh' })];
    useApp.setState({ noticeCards: [card({ id: 'device-only' }), { ...card(), id: '88888888-8888-4888-8888-888888888888', title: 'stale' }] });
    await pullNotices();
    expect(useApp.getState().noticeCards.map((c) => c.title)).toEqual(['fresh', 'DAA test']);
  });

  it('carries who posted it onto the card', () => {
    const c = toCard(item({ postedBy: 'Meera', postedByMe: false }) as never, buildIdMap(serverNodes, nodes));
    expect(c).toMatchObject({ postedBy: 'Meera', postedByMe: false });
  });

  it('a removed class notice leaves only after the server agrees; a refusal keeps it and throws', async () => {
    const { api } = await import('../../../data/api');
    const retract = api.notices.retract as ReturnType<typeof vi.fn>;
    const server = { ...card(), id: ITEM_ID };
    useApp.setState({ noticeCards: [server] });
    retract.mockRejectedValueOnce(new Error('you did not post this'));
    await expect(removeCard(server)).rejects.toThrow('did not post');
    expect(useApp.getState().noticeCards.map((c) => c.id)).toEqual([ITEM_ID]);
    retract.mockClear();
    await removeCard(server);
    expect(useApp.getState().noticeCards).toEqual([]);
    // Taken back once, by this call, not a second time by the store watcher.
    expect(retract).toHaveBeenCalledTimes(1);
  });

  it('a device-only card is removed without asking the server', async () => {
    const { api } = await import('../../../data/api');
    const retract = api.notices.retract as ReturnType<typeof vi.fn>;
    retract.mockClear();
    useApp.setState({ noticeCards: [card()] });
    await removeCard(card());
    expect(useApp.getState().noticeCards).toEqual([]);
    expect(retract).not.toHaveBeenCalled();
  });
});

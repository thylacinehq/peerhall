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

const { pushCard, toCard, pullNotices, isServerId, removeCard, startNoticeSync, undoCard, addCards } = await import('../notice-sync');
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
    expect(c).toMatchObject({ subjectId: 'daa', seenVia: 3, dueConfirmed: true, due: { start: '2026-12-16T09:30:00+05:30' } });
    expect(toCard(item({ dateState: 'inferred' }) as never, buildIdMap(serverNodes, nodes)).dueConfirmed).toBeUndefined();
  });

  it('an all-day date is read in the class zone: the server sends 16 Dec in Kolkata as the evening of the 15th', () => {
    const c = toCard(item({ due: { start: '2026-12-15T18:30:00+00:00', allDay: true } }) as never, buildIdMap(serverNodes, nodes));
    expect(c.due?.start).toBe('2026-12-16T00:00:00+05:30');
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

  it('Undo reaches a card that is on its way, and one the server already took', async () => {
    const { api } = await import('../../../data/api');
    const retract = vi.fn(async () => undefined);
    (api.notices as { retract: unknown }).retract = retract;
    let answer: (v: unknown) => void = () => {};
    post.mockReturnValue(new Promise((r) => (answer = r)));
    useApp.setState({ noticeCards: [card({ id: 'slow' })] });
    const going = pushCard(card({ id: 'slow' }));
    undoCard('slow');
    await vi.waitFor(() => expect(post).toHaveBeenCalled());
    answer(item());
    await going;
    expect(retract).toHaveBeenCalledWith(ITEM_ID);
    expect(useApp.getState().noticeCards).toEqual([]);

    post.mockResolvedValue(item());
    useApp.setState({ noticeCards: [card({ id: 'taken' })] });
    await pushCard(card({ id: 'taken' }));
    undoCard('taken');
    expect(useApp.getState().noticeCards).toEqual([]);
  });

  it('adding a card never takes back a notice already on the server', async () => {
    const { api } = await import('../../../data/api');
    const retract = vi.fn(async () => undefined);
    (api.notices as { retract: unknown }).retract = retract;
    post.mockReturnValue(new Promise(() => {}));
    startNoticeSync();
    const due = { start: '2026-12-25T00:00:00+05:30', allDay: true, phrase: '', ambiguous: null, basis: 'explicit' as const, pos: 0 };
    const mine = card({ id: ITEM_ID, kind: 'holiday', title: 'Holiday', subjectId: undefined, due, postedByMe: true });
    useApp.setState({ noticeCards: [mine] });
    useApp.getState().addNoticeCard(card({ id: 'college-1', kind: 'holiday', title: 'College holiday', subjectId: undefined, due, layer: 'college' }));
    expect(useApp.getState().noticeCards.map((c) => c.id).sort()).toEqual([ITEM_ID, 'college-1'].sort());
    useApp.getState().addNoticeCard(card({ id: 'again', kind: 'holiday', title: 'Holiday', subjectId: undefined, due, dueConfirmed: true }));
    expect(useApp.getState().noticeCards.some((c) => c.id === ITEM_ID)).toBe(false);
    expect(retract).not.toHaveBeenCalled();
    // Taking a server card off on purpose still does.
    useApp.setState({ noticeCards: [mine] });
    useApp.getState().removeNoticeCard(ITEM_ID);
    expect(retract).toHaveBeenCalledWith(ITEM_ID);
  });

  describe('adding a whole calendar at once', () => {
    const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const on = (d: number) => ({ start: `2027-01-${String(d).padStart(2, '0')}T00:00:00+05:30`, allDay: true, phrase: '', ambiguous: null, basis: 'explicit' as const, pos: 0 });
    const row = (n: number, o: Partial<NoticeCard> = {}) => card({ id: `row-${n}`, title: `Row ${n}`, kind: 'event', subjectId: undefined, due: on(n), ...o });
    const reply = (c: NoticeCard) => item({ id: uuid(Number(c.id.split('-')[1])), kind: c.kind, title: c.title, subjectId: undefined });
    let retract: ReturnType<typeof vi.fn>;
    beforeEach(async () => {
      const { api } = await import('../../../data/api');
      retract = vi.fn(async () => undefined);
      (api.notices as { retract: unknown }).retract = retract;
      startNoticeSync();
    });

    it('posts every card once and ends with the server cards, in a few store changes', async () => {
      post.mockImplementation(async (c: NoticeCard) => reply(c));
      let changes = 0;
      const off = useApp.subscribe(() => changes++);
      addCards([1, 2, 3, 4, 5, 6].map((n) => row(n)));
      expect(changes).toBe(1);
      await vi.waitFor(() => expect(useApp.getState().noticeCards.every((c) => isServerId(c.id))).toBe(true));
      off();
      expect(post.mock.calls.map(([c]) => c.id).sort()).toEqual([1, 2, 3, 4, 5, 6].map((n) => `row-${n}`));
      expect(useApp.getState().noticeCards.map((c) => c.title).sort()).toEqual([1, 2, 3, 4, 5, 6].map((n) => `Row ${n}`));
      expect(changes).toBeLessThan(6);
      expect(retract).not.toHaveBeenCalled();
    });

    it('a refused one stays on the device, and one undone after its answer came is taken back', async () => {
      const answers = new Map<string, (v: unknown) => void>();
      post.mockImplementation((c: NoticeCard) => (c.id === 'row-32' ? Promise.reject(new Error('offline')) : new Promise((r) => answers.set(c.id, r))));
      addCards([row(1, { id: 'row-31' }), row(2, { id: 'row-32' }), row(3, { id: 'row-33' })]);
      await vi.waitFor(() => expect(answers.size).toBe(2));
      // Row 1 is answered while row 3 is still on its way, so it waits to be swapped in; the undo lands in that wait.
      answers.get('row-31')!(reply(row(1, { id: 'row-31' })));
      await new Promise((r) => setTimeout(r, 0));
      expect(useApp.getState().noticeCards.map((c) => c.id)).toContain('row-31');
      undoCard('row-31');
      answers.get('row-33')!(reply(row(3, { id: 'row-33' })));
      await vi.waitFor(() => expect(useApp.getState().noticeCards.map((c) => c.id).sort()).toEqual([uuid(33), 'row-32'].sort()));
      await vi.waitFor(() => expect(retract).toHaveBeenCalledTimes(1));
      expect(retract).toHaveBeenCalledWith(uuid(31));
    });

    it('one undone while its answer waits leaves the screen, even when a refresh brought the server copy in', async () => {
      const { api } = await import('../../../data/api');
      let other: (v: unknown) => void = () => {};
      post.mockImplementation((c: NoticeCard) => (c.id === 'slow' ? new Promise((r) => (other = r)) : Promise.resolve(item())));
      useApp.setState({ noticeCards: [card(), card({ id: 'slow', title: 'Slow one' })] });
      const both = [pushCard(card()), pushCard(card({ id: 'slow', title: 'Slow one' }))];
      await new Promise((r) => setTimeout(r, 10));
      (api.notices as { list: unknown }).list = async () => [item()];
      await pullNotices();
      expect(useApp.getState().noticeCards.map((c) => c.id)).toContain(ITEM_ID);
      undoCard('hash1');
      await both[0];
      expect(useApp.getState().noticeCards.map((c) => c.id)).toEqual(['slow']);
      other(null);
      await both[1];
    });

    it('a repeat of a notice this person already posted is not taken back, not by adding and not by Undo', () => {
      post.mockReturnValue(new Promise(() => {}));
      const mine = row(7, { id: uuid(70), title: 'Row 7', postedByMe: true });
      useApp.setState({ noticeCards: [mine] });
      addCards([row(7, { dueConfirmed: true }), row(8)]);
      expect(useApp.getState().noticeCards.map((c) => c.id)).toEqual(['row-8', 'row-7']);
      undoCard('row-7');
      expect(useApp.getState().noticeCards.map((c) => c.id)).toContain('row-7');
      expect(retract).not.toHaveBeenCalled();
    });

    it('leaves the same cards as adding them one by one', () => {
      post.mockReturnValue(new Promise(() => {}));
      const start = [row(1, { id: uuid(71), dueConfirmed: true }), row(2, { id: 'row-20' })];
      const more = [row(1, { id: 'row-10' }), row(2, { id: 'row-21', dueConfirmed: true }), row(3, { id: 'row-30' }), row(3, { id: 'row-30' })];
      useApp.setState({ noticeCards: start });
      for (const c of more) useApp.getState().addNoticeCard(c);
      const oneByOne = useApp.getState().noticeCards;
      useApp.setState({ noticeCards: start });
      addCards(more);
      expect(useApp.getState().noticeCards).toEqual(oneByOne);
    });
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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoticeCard } from '../../../ingest/notice';
import { UNSENT_NOTICES_KEY, clearOnSignOut } from '../../../data/signout-clear';

const ITEM_ID = '99999999-9999-4999-8999-999999999999';
const post = vi.fn();
const list = vi.fn(async () => [] as unknown[]);
let classId: string | null = 'class-1';
vi.mock('../../../data/api', () => ({
  api: {
    backend: 'supabase',
    syllabus: async () => ({ nodes: [], subjectIds: [], examPortion: [] }),
    classInfo: async () => (classId ? { classId, label: 'L', collegeShort: 'C', termLabel: '' } : null),
    notices: { list: () => list(), post: (c: unknown) => post(c), confirm: vi.fn(), retract: vi.fn(async () => undefined) },
  },
}));

const { restoreUnsent, retryCards, startNoticeSync, startNoticePolling, NOTICE_POLL_MS } = await import('../notice-sync');
const { useApp } = await import('../../../data/store');

const card = (o: Partial<NoticeCard> = {}): NoticeCard =>
  ({ id: 'device-1', kind: 'other', title: 'Bring the lab record', subjectIds: [], dateCandidates: [], confidence: 'sure', reasons: [], doubts: [], sourceText: 't', receivedAt: 'x', seenVia: 1, manyDates: false, from: { kind: 'whatsapp', author: 'A', sentAt: 'x' }, ...o }) as NoticeCard;
const kept = () => JSON.parse(localStorage.getItem(UNSENT_NOTICES_KEY) ?? 'null') as { classId: string; cards: NoticeCard[] } | null;

describe('notices not on the server yet', () => {
  beforeEach(() => {
    post.mockReset();
    post.mockRejectedValue(new Error('offline'));
    classId = 'class-1';
    localStorage.clear();
    useApp.setState({ noticeCards: [] });
  });

  it('an undated card that could not be sent is kept on this device and comes back after a reload', async () => {
    startNoticeSync();
    await restoreUnsent();
    useApp.setState({ noticeCards: [card()] });
    await vi.waitFor(() => expect(post).toHaveBeenCalled());
    expect(kept()).toMatchObject({ classId: 'class-1', cards: [{ id: 'device-1', title: 'Bring the lab record' }] });
    expect(kept()!.cards[0].due).toBeUndefined();

    // "Reload": the store starts empty (no change event on a real load), the card is read back and posted again.
    const disk = localStorage.getItem(UNSENT_NOTICES_KEY)!;
    useApp.setState({ noticeCards: [] });
    localStorage.setItem(UNSENT_NOTICES_KEY, disk);
    post.mockClear();
    post.mockResolvedValue({ id: ITEM_ID, kind: 'other', title: 'Bring the lab record', dateState: 'none', seenVia: 1, createdAt: 'x' });
    // What catch-up does at sign-in: read them back, then post every device card again.
    await restoreUnsent();
    await retryCards();
    await vi.waitFor(() => expect(useApp.getState().noticeCards.map((c) => c.id)).toEqual([ITEM_ID]));
    expect(post.mock.calls[0][0]).toMatchObject({ id: 'device-1' });
    expect((post.mock.calls[0][0] as NoticeCard).due).toBeUndefined();
    // Sent: nothing is kept any more.
    expect(kept()).toBeNull();
  });

  it('never puts back cards kept for another class', async () => {
    localStorage.setItem(UNSENT_NOTICES_KEY, JSON.stringify({ classId: 'class-other', cards: [card({ id: 'theirs' })] }));
    await restoreUnsent();
    expect(useApp.getState().noticeCards).toEqual([]);
  });

  it('leaves the kept cards alone while the class cannot be read (offline at start)', async () => {
    localStorage.setItem(UNSENT_NOTICES_KEY, JSON.stringify({ classId: 'class-1', cards: [card({ id: 'mine' })] }));
    classId = null;
    await restoreUnsent();
    useApp.setState({ noticeCards: [] });
    expect(kept()?.cards.map((c) => c.id)).toEqual(['mine']);
  });

  it('sign-out clears them, so the next person never posts them', () => {
    localStorage.setItem(UNSENT_NOTICES_KEY, JSON.stringify({ classId: 'class-1', cards: [card()] }));
    clearOnSignOut(localStorage, null);
    expect(localStorage.getItem(UNSENT_NOTICES_KEY)).toBeNull();
  });
});

describe('notices stay fresh', () => {
  const doc = { hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  beforeEach(() => vi.stubGlobal('document', doc));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('pulls once a minute while visible, not while hidden, and again when the tab comes back', async () => {
    vi.useFakeTimers();
    list.mockClear();
    startNoticePolling();
    startNoticePolling();
    await vi.advanceTimersByTimeAsync(NOTICE_POLL_MS);
    expect(list).toHaveBeenCalledTimes(1);
    doc.hidden = true;
    await vi.advanceTimersByTimeAsync(NOTICE_POLL_MS * 2);
    expect(list).toHaveBeenCalledTimes(1);
    doc.hidden = false;
    const onVisible = doc.addEventListener.mock.calls.find(([e]) => e === 'visibilitychange')![1] as () => void;
    onVisible();
    await vi.advanceTimersByTimeAsync(0);
    expect(list).toHaveBeenCalledTimes(2);
    expect(doc.addEventListener).toHaveBeenCalledTimes(1);
  });
});

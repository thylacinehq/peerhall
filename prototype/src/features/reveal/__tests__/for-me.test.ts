import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../data/api';
import type { ClassQuestion, QuestionsApi } from '../../../data/api/questions-types';
import { FOR_ME_FRESH_MS, leaveForMe, loadForMe, markSent, staleForMe, useForMe } from '../for-me';

const row = (id: string) => ({ id, title: id }) as ClassQuestion;
const ids = () => useForMe.getState().list.map((q) => q.id);
const real = api.questions;
const forMe = vi.fn(async () => [row('a'), row('b')]);

beforeEach(() => {
  forMe.mockReset().mockImplementation(async () => [row('a'), row('b')]);
  api.questions = { forMe } as unknown as QuestionsApi;
  useForMe.setState({ who: null, list: [], sent: {}, at: 0 });
});
afterEach(() => {
  api.questions = real;
});

describe('questions for me, read once', () => {
  it('the shell, Home and the card share one request, and a quick return asks for nothing', async () => {
    await Promise.all([loadForMe('u', 1000), loadForMe('u', 1000)]);
    await loadForMe('u', 1000 + FOR_ME_FRESH_MS - 1);
    expect(forMe).toHaveBeenCalledTimes(1);
    expect(ids()).toEqual(['a', 'b']);
    await loadForMe('u', 1000 + FOR_ME_FRESH_MS);
    expect(forMe).toHaveBeenCalledTimes(2);
  });
  it('is empty with no backend, and a failed read keeps what was there and is asked again', async () => {
    await loadForMe('u', 1000);
    staleForMe();
    forMe.mockRejectedValueOnce(new Error('offline'));
    await loadForMe('u', 2000);
    expect(ids()).toEqual(['a', 'b']);
    await loadForMe('u', 2001);
    expect(forMe).toHaveBeenCalledTimes(3);
    api.questions = undefined;
    await loadForMe('nobody', 3000);
    expect(ids()).toEqual([]);
  });
  it('another account never sees the last one\'s, even when an old read lands late', async () => {
    let land!: (r: ClassQuestion[]) => void;
    forMe.mockImplementationOnce(() => new Promise((r) => (land = r)));
    const old = loadForMe('u', 1000);
    forMe.mockResolvedValueOnce([row('c')]);
    const next = loadForMe('v', 1000);
    expect(ids()).toEqual([]);
    land([row('a')]);
    await Promise.all([old, next]);
    expect(ids()).toEqual(['c']);
  });
  it('an answer stays marked until Home is left, a refused one comes back, and one answered elsewhere goes at once', async () => {
    await loadForMe('u', 1000);
    markSent('a', true);
    markSent('b', true);
    markSent('b', false);
    expect(ids()).toEqual(['a', 'b']);
    leaveForMe();
    expect(ids()).toEqual(['b']);
    staleForMe('b');
    expect(ids()).toEqual([]);
    await loadForMe('u', 1001);
    expect(forMe).toHaveBeenCalledTimes(2);
  });
});

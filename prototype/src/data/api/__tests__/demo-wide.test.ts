import { describe, expect, it } from 'vitest';
import { createWideBoard } from '../demo-wide';
import { api } from '../index';
import { noticeToCard } from '../../../ingest/notice';
import { IST_CTX } from '../../../ingest/dates';
import { byline, WAITING_LINE } from '../../../features/classroom/stream-logic';
import { MAX_BYTES as READ_MAX } from '../../../features/classroom/read-for-add';
import { MAX_BYTES } from '../../../features/notes/upload';

const card = (text: string) => noticeToCard(text, '2026-12-01T10:00:00+05:30', { subjects: [], dates: IST_CTX });

describe('demo second-confirm gating', () => {
  it('a wider post shows only to its poster until a second person posts the same thing', () => {
    const b = createWideBoard();
    const one = b.post('u1', card('Commencement of classes on 16/12/2026'), 'college');
    expect(one.confirmers).toEqual(['u1']);
    expect(b.visibleTo('u1')).toHaveLength(1);
    expect(b.visibleTo('u2')).toHaveLength(0);
    // The poster again is still one person.
    b.post('u1', card('Commencement of classes on 16/12/2026'), 'college');
    expect(b.visibleTo('u3')).toHaveLength(0);
    const two = b.post('u2', card('Commencement of classes on 16/12/2026'), 'college');
    expect(two.id).toBe(one.id);
    expect(two.confirmers).toEqual(['u1', 'u2']);
    expect(b.visibleTo('u3')).toHaveLength(1);
  });

  it('a college post and a syllabus-wide post of the same thing are separate', () => {
    const b = createWideBoard();
    b.post('u1', card('Holiday on 25/12/2026'), 'college');
    b.post('u2', card('Holiday on 25/12/2026'), 'ktu');
    expect(b.visibleTo('u3')).toHaveLength(0);
  });

  it('the demo adapter keeps class cards in the store and gates wider ones', async () => {
    expect(await api.notices.post(card('Lab record on 5/1/2027'))).toBeNull();
    const wide = await api.notices.post({ ...card('End semester exams on 1/12/2026'), layer: 'ktu' });
    expect(wide).toMatchObject({ layer: 'ktu', waiting: true, seenVia: 1 });
  });

  it('the card says it is waiting', () => {
    expect(byline({ id: 'abc', waiting: true })).toBe(`Posted by you, ${WAITING_LINE}`);
    // Signed in, one that has not left the device is waiting for nobody yet.
    expect(byline({ id: 'abc', waiting: true }, true)).toBe('Posted by you');
    expect(byline({ id: 'abc' })).toBe('Posted by you');
  });

  it('the add box refuses what the upload would refuse', () => {
    expect(READ_MAX).toBe(MAX_BYTES);
  });
});

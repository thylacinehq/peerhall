import { describe, expect, it } from 'vitest';
import { parseWhatsApp as parseChat } from '../whatsapp.ts';
import { IST_CTX } from '../dates.ts';
const parseWhatsApp = (t: string) => parseChat(t, IST_CTX);
import { findNotices } from '../notice-filter.ts';
import { noticeToCard, subjectsFromNodes } from '../notice.ts';
import { nodes } from '../../data/seed.ts';

const subs = nodes.filter((n) => n.kind === 'subject');
const ctx = { subjects: subjectsFromNodes(subs, (id) => nodes.filter((n) => n.kind === 'module' && n.parentId === id)), dates: IST_CTX };

const CHAT = [
  '11/12/26, 8:02 am - Messages and calls are end-to-end encrypted.',
  '11/12/26, 9:15 am - Asha Varghese: Series test 2 for DAA on 16/12 FN. Portions module 3 and 4.',
  '11/12/26, 9:16 am - Kiran: ok',
  '11/12/26, 6:40 pm - Asha Varghese: CN lab record submission on Monday. Bring the printed record.',
  '11/12/26, 6:41 pm - Nikhil: thanks',
].join('\n');

describe('chat export to dated cards', () => {
  const found = findNotices(parseWhatsApp(CHAT).messages);
  const cards = found.map((f) => noticeToCard(f.message.text, f.message.at, ctx));

  it('finds the two notices and drops the chatter', () => {
    expect(found.map((f) => f.message.author)).toEqual(['Asha Varghese', 'Asha Varghese']);
  });

  it('dates each card from the time the message was sent, not today', () => {
    const [series, lab] = cards;
    expect(series.kind).toBe('series-test');
    expect(series.due?.start.slice(0, 10)).toBe('2026-12-16');
    expect(series.confidence).toBe('sure');
    // "Monday" said on Friday 11 Dec is 14 Dec, but a weekday guess always needs a yes.
    expect(lab.kind).toBe('lab-record');
    expect(lab.due?.start.slice(0, 10)).toBe('2026-12-14');
    expect(lab.confidence).toBe('not-sure');
  });
});

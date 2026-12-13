import { describe, expect, it } from 'vitest';
import { findNotices, scoreMessages } from '../notice-filter';
import { parseWhatsApp as parseChat } from '../whatsapp';
import { IST_CTX } from '../dates.ts';
const parseWhatsApp = (t: string) => parseChat(t, IST_CTX);
import * as F from './fixtures';

const verdicts = (text: string) => scoreMessages(parseWhatsApp(text).messages).map((s) => s.verdict);

describe('notice filter', () => {
  it('splits the 12h fixture into notices and chatter', () => {
    expect(verdicts(F.ANDROID_12H)).toEqual(['likely', 'chatter', 'chatter', 'likely']);
  });

  it('treats a document attachment as a likely notice, a bare image as borderline, a sticker as chatter', () => {
    expect(verdicts(F.MEDIA_LINES)).toEqual(['borderline', 'borderline', 'likely', 'borderline']);
    expect(verdicts(F.IOS)).toEqual(['likely', 'borderline', 'chatter']);
  });

  it('drops emoji only and drops a request for notes', () => {
    expect(verdicts(F.ANDROID_24H)).toEqual(['likely', 'chatter', 'chatter']);
  });

  it('findNotices leaves chatter out and keeps chat order', () => {
    const f = findNotices(parseWhatsApp(F.ANDROID_12H).messages);
    expect(f.map((s) => s.index)).toEqual([0, 3]);
    expect(f[0].reasons.length).toBeGreaterThan(0);
  });

  it('keeps a plain deleted-then-exam line', () => {
    expect(verdicts(F.DELETED)).toEqual(['likely']);
  });

  it('boosts long messages from prolific posters', () => {
    const long = 'Please note that everyone must collect the printed forms from the office and return them signed by the HOD soon';
    const text = [1, 2, 3, 4].map((i) => `0${i}/11/26, 9:00 am - Anita Rep: Exam update ${i}`).join('\n') + `\n09/11/26, 9:00 am - Anita Rep: ${long}`;
    const last = scoreMessages(parseWhatsApp(text).messages).at(-1)!;
    expect(last.reasons).toContain('from someone who posts many notices');
    expect(last.verdict).toBe('borderline');
  });
});

import { describe, expect, it } from 'vitest';
import { isPhoneLike, maskAuthor, parseWhatsApp, summarise } from '../whatsapp';
import * as F from './fixtures';

describe('parseWhatsApp', () => {
  it('reads Android 12h, drops system lines, handles narrow no-break space and a.m./p.m.', () => {
    const r = parseWhatsApp(F.ANDROID_12H);
    expect(r.messages).toHaveLength(4);
    expect(r.systemDropped).toBe(2);
    expect(r.messages[0]).toEqual({
      at: '2026-11-13T09:05:00+05:30',
      author: 'Anita Rep',
      text: 'Series 2 timetable is out. DAA on 20 Nov, CN on 22 Nov.',
      attachments: [],
    });
    expect(r.messages[1].at).toBe('2026-11-13T12:00:00+05:30'); // 12 pm is noon
    expect(r.messages[2].at).toBe('2026-11-13T00:30:00+05:30'); // 12:30 a.m.
    expect(r.messages[3].at).toBe('2026-11-13T23:59:00+05:30');
    expect(r.dateOrder).toBe('dmy');
  });

  it('reads Android 24h with four-digit years', () => {
    const r = parseWhatsApp(F.ANDROID_24H);
    expect(r.messages).toHaveLength(3);
    expect(r.messages[0].at).toBe('2026-12-03T21:41:00+05:30');
    expect(r.messages[2].at).toBe('2026-12-04T08:10:00+05:30');
  });

  it('reads iOS with brackets, seconds and the leading LRM mark', () => {
    const r = parseWhatsApp(F.IOS);
    expect(r.systemDropped).toBe(1);
    expect(r.messages).toHaveLength(3);
    expect(r.messages[0]).toMatchObject({ author: 'Dev Menon', at: '2026-11-12T21:42:10+05:30', text: 'Viva for CN lab on Friday' });
    expect(r.messages[1]).toEqual({ at: '2026-11-13T00:05:00+05:30', author: 'Joel', text: '', attachments: ['00000012-PHOTO.jpg'] });
    expect(r.messages[2].attachments).toEqual(['sticker omitted']);
  });

  it('joins continuation lines into one message', () => {
    const r = parseWhatsApp(F.MULTILINE);
    expect(r.messages).toHaveLength(2);
    expect(r.messages[0].text).toBe('Registration for the elective opens today.\nSteps:\n1. Log in to the portal\n\n2. Pick your elective');
  });

  it('drops system lines with no author', () => {
    const r = parseWhatsApp(F.SYSTEM_LINES);
    expect(r.systemDropped).toBe(4);
    expect(r.messages).toHaveLength(1);
    expect(r.messages[0].text).toBe('Welcome everyone');
  });

  it('keeps a real message that merely starts like a system line', () => {
    const r = parseWhatsApp(
      [
        '12/11/26, 9:41 pm - Rahul: You joined the lab group? Reply here',
        '12/11/26, 9:42 pm - Rahul: you were added to the CN viva list, check the sheet',
        '12/11/26, 9:43 pm - Group: Messages and calls are end-to-end encrypted.',
        '12/11/26, 9:44 pm - You joined using this group\'s invite link',
      ].join('\n'),
    );
    expect(r.messages.map((m) => m.text)).toEqual(['You joined the lab group? Reply here', 'you were added to the CN viva list, check the sheet']);
    expect(r.systemDropped).toBe(2);
  });

  it('turns media placeholders into attachments', () => {
    const r = parseWhatsApp(F.MEDIA_LINES);
    expect(r.messages).toHaveLength(4);
    expect(r.messages.map((m) => m.attachments)).toEqual([
      ['media omitted'],
      ['IMG-20261105-WA0004.jpg'],
      ['Series2_timetable.pdf'],
      ['image omitted'],
    ]);
    expect(r.messages[0].text).toBe('');
    expect(r.messages[3].text).toBe('Please read this');
  });

  it('drops deleted messages', () => {
    const r = parseWhatsApp(F.DELETED);
    expect(r.deletedDropped).toBe(2);
    expect(r.messages).toHaveLength(1);
    expect(r.messages[0].text).toBe('Exam hall changed to Block C');
  });

  it('detects MM/DD when a month-position value is above 12', () => {
    const r = parseWhatsApp(F.MDY);
    expect(r.dateOrder).toBe('mdy');
    expect(r.messages[0].at).toBe('2026-11-28T09:00:00+05:30');
    expect(r.messages[1].at).toBe('2026-12-03T09:00:00+05:30');
  });

  it('keeps DD/MM and says so when the file is ambiguous', () => {
    const r = parseWhatsApp(F.AMBIGUOUS);
    expect(r.dateOrder).toBe('dmy-assumed');
    expect(r.messages[0].at).toBe('2026-04-03T09:00:00+05:30');
    expect(r.messages[1].at).toBe('2026-05-04T09:00:00+05:30');
  });

  it('summarises and masks phone numbers', () => {
    const r = parseWhatsApp(F.ANDROID_12H);
    expect(summarise(r.messages)).toEqual({ messages: 4, people: 2, from: '2026-11-13T00:30:00+05:30', to: '2026-11-13T23:59:00+05:30' });
    const p = parseWhatsApp(F.PHONE_AUTHORS);
    expect(p.messages[0].author).toBe('+91 98765 43210');
    expect(isPhoneLike(p.messages[0].author)).toBe(true);
    expect(maskAuthor(p.messages[0].author)).toBe('Number ending 3210');
    expect(maskAuthor('Anita Rep')).toBe('Anita Rep');
  });

  it('returns nothing for text that is not a chat', () => {
    expect(parseWhatsApp('hello\nworld').messages).toHaveLength(0);
  });
});

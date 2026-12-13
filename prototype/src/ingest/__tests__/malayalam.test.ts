import { IST_CTX } from '../dates.ts';
import { describe, expect, it } from 'vitest';
import { classifyKind, dedupeCards, hashText, noticeToCard, normaliseText, subjectsFromNodes, type NoticeCard } from '../notice.ts';
import { scoreMessages } from '../notice-filter.ts';
import { uniRe } from '../lexicon.ts';
import { nodes } from '../../data/seed.ts';

const subs = nodes.filter((n) => n.kind === 'subject');
const ctx = { subjects: subjectsFromNodes(subs, (id) => nodes.filter((n) => n.kind === 'module' && n.parentId === id)), dates: IST_CTX };
const R = '2026-12-11T09:00:00+05:30';
const msg = (text: string, author = 'Asha') => ({ at: R, author, text, attachments: [] as string[] });
const verdict = (text: string) => scoreMessages([msg(text)])[0].verdict;

describe('Unicode word boundaries', () => {
  it('the ASCII \\b never matches Malayalam, uniRe does (marks count as part of the word)', () => {
    expect(/\bപരീക്ഷ\b/u.test('പരീക്ഷ')).toBe(false);
    expect(uniRe(String.raw`\bപരീക്ഷ\b`).test('നാളെ പരീക്ഷ ഉണ്ട്')).toBe(true);
    // Mid-word is still not a boundary, in any script.
    expect(uniRe(String.raw`\bexam\b`, 'i').test('reexamine')).toBe(false);
    expect(uniRe(String.raw`\bexam\b`, 'i').test('exam.')).toBe(true);
  });
});

describe('Malayalam script is noticed and classified', () => {
  it.each([
    ['നാളെ പരീക്ഷ ഉണ്ട്', 'exam'],
    ['പരീക്ഷയുടെ ടൈംടേബിൾ വന്നു', 'exam'],
    ['നാളെ അവധി ആണ്', 'holiday'],
    ['ക്ലാസ് മാറ്റി വച്ചു', 'timetable-change'],
    ['ഫീസ് അടയ്ക്കാനുള്ള അവസാന തീയതി', 'fee'],
    ['രജിസ്ട്രേഷൻ തുടങ്ങി', 'registration'],
    ['ലാബ് റെക്കോർഡ് സമർപ്പിക്കണം', 'lab-record'],
    ['വൈവ വെള്ളിയാഴ്ച', 'viva'],
  ])('%s', (text, kind) => {
    expect(classifyKind(text).kind).toBe(kind);
    expect(verdict(text)).not.toBe('chatter');
  });
  it('the chillu in ടൈംടേബിൾ is accepted in both encodings', () => {
    const atomic = 'ടൈംടേബിൾ വന്നു';
    const seq = 'ടൈംടേബിള്‍ വന്നു';
    expect(classifyKind(atomic).kind).toBe('timetable-change');
    expect(classifyKind(seq).kind).toBe('timetable-change');
  });
  it('plain Malayalam chatter stays chatter', () => {
    expect(verdict('ശരി, നന്ദി')).toBe('chatter');
  });
});

describe('one lexicon for the filter and the kind rules', () => {
  it.each(['pareeksha maatti vechu', 'pareeksha naale', 'avadhi aanu', 'series test 2 naale'])('%s is a notice and has a kind', (text) => {
    expect(verdict(text)).not.toBe('chatter');
    expect(classifyKind(text).kind).not.toBe('other');
  });
  it('Manglish exam postponed reads like English exam postponed', () => {
    expect(classifyKind('pareeksha maatti vechu').kind).toBe(classifyKind('exam postponed').kind);
  });
});

describe('normaliseText keeps every script', () => {
  it('does not reduce Malayalam or Hindi to an empty string', () => {
    expect(normaliseText('നാളെ പരീക്ഷ!')).toBe('നാളെ പരീക്ഷ');
    expect(normaliseText('कल परीक्षा है')).toBe('कल परीक्षा है');
  });
  it('different Malayalam notices hash differently, the same one hashes the same', () => {
    expect(hashText('നാളെ പരീക്ഷ ഉണ്ട്')).not.toBe(hashText('നാളെ അവധി ആണ്'));
    expect(hashText('നാളെ  പരീക്ഷ ഉണ്ട്!')).toBe(hashText('നാളെ പരീക്ഷ ഉണ്ട്'));
  });
  it('different Malayalam notices do not merge', () => {
    const a = noticeToCard('നാളെ പരീക്ഷ ഉണ്ട്', R, ctx);
    const b = noticeToCard('നാളെ അവധി ആണ്', R, ctx);
    expect(dedupeCards([a, b])).toHaveLength(2);
  });
});

describe('dedupe counts people, not messages', () => {
  const chat = (text: string, author: string): NoticeCard => ({ ...noticeToCard(text, R, ctx), from: { kind: 'whatsapp', author, sentAt: R } });
  it('one person posting the same notice twice is one', () => {
    const out = dedupeCards([chat('DAA series test on 16/12 FN', 'Asha'), chat('DAA series test on 16/12 FN!', ' asha '), chat('DAA series test 16/12', 'Kiran')]);
    expect(out).toHaveLength(1);
    expect(out[0].seenVia).toBe(2);
  });
  it('stays right when merged again later', () => {
    const first = dedupeCards([chat('DAA series test on 16/12 FN', 'Asha'), chat('DAA series test on 16/12', 'Kiran')]);
    const again = dedupeCards([chat('DAA series test on 16/12 FN', 'Asha'), ...first]);
    expect(again[0].seenVia).toBe(2);
  });
});

import type { ChatMessage } from './whatsapp';

/**
 * Rule-based guess at which chat messages are class notices. No AI. Conservative: a borderline
 * message is shown (unticked) rather than dropped. Every score comes with its reasons.
 */

export type NoticeVerdict = 'likely' | 'borderline' | 'chatter';

export interface Scored {
  index: number;
  message: ChatMessage;
  score: number;
  reasons: string[];
  verdict: NoticeVerdict;
}

export const LIKELY_AT = 3;
export const BORDERLINE_AT = 1.5;

const KEYWORDS: [RegExp, string][] = [
  [/\b(exams?|examination|end ?sem|hall ?tickets?)\b/i, 'exam'],
  [/\b(series ?(test|exam|1|2|i|ii)?|cat ?\d|internals?|model exam|class test|unit test)\b/i, 'internal or series test'],
  [/\b(assignments?|assgn|tutorials?|worksheet)\b/i, 'assignment'],
  [/\b(submit|submission|submitted|hand ?in)\b/i, 'submission'],
  [/\b(deadline|last date|due (date|on|by|tomorrow)|before \d)/i, 'deadline'],
  [/\b(labs?|laboratory|experiment)\b/i, 'lab'],
  [/\b(records?|observation book|lab record|manuals?)\b/i, 'record'],
  [/\b(viva|seminar|presentation|mini ?project|project review)\b/i, 'viva or review'],
  [/\b(holidays?|no class|class cancell?ed|cancell?ed|postponed|rescheduled|prepone[d]?|off day)\b/i, 'holiday or change'],
  [/\b(time ?table|schedule|period|substitution|extra class|adjustment)\b/i, 'timetable'],
  [/\b(fees?|fine|payment|pay before|due amount|scholarship)\b/i, 'fee'],
  [/\b(registration|register|enrol?l?ment|reg\.? open)\b/i, 'registration'],
  [/\b(notice|circular|announcement|important|urgent|attention|compulsory|mandatory|must (attend|bring|submit))\b/i, 'notice wording'],
  [/\b(results?|revaluation|re-?valuation|marks|attendance|syllabus|portion|module \d|question paper|qp)\b/i, 'results or syllabus'],
  [/\b(venue|reporting time|bring|dress code|id card|reach by)\b/i, 'logistics'],
];

const DOC_EXT = /\.(pdf|docx?|pptx?|xlsx?)$/i;
const STICKERISH = /sticker|gif|audio|voice|ptt/i;
const CHATTER = /^(ok+a?y?|okay|k|kk|thanks?( you)?|thank u|thx|ty|yes|yeah|yep|no|nope|hi+|hello|hey|lol|haha+|hmm+|sure|done|fine|good|nice|welcome|np|same|true|right|acha|sari|ayyo|enthu|seen|noted|ok sir|ok ma'?am|thank you sir|thank you ma'?am|good (morning|night|evening))\W*$/i;
const DATEISH = /\b(\d{1,2}(st|nd|rd|th)?\s*(of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*\d{1,2}|\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?|tomorrow|today|tonight|monday|tuesday|wednesday|thursday|friday|saturday|next week)\b/i;
const URL = /https?:\/\/\S+|\b(forms\.gle|docs\.google|drive\.google|meet\.google|bit\.ly)\S*/i;

/** Letters and digits only; empty means emoji, punctuation or nothing. */
const hasWords = (s: string) => /[\p{L}\p{N}]/u.test(s);

function keywordHits(text: string): string[] {
  return KEYWORDS.filter(([re]) => re.test(text)).map(([, label]) => label);
}

export function scoreMessages(messages: ChatMessage[]): Scored[] {
  // Authors who post notice-ish messages often are likely to be posting notices (anyone can; it is not a role).
  const noticeCount = new Map<string, number>();
  for (const m of messages) {
    if (keywordHits(m.text).length || m.attachments.some((a) => DOC_EXT.test(a))) noticeCount.set(m.author, (noticeCount.get(m.author) ?? 0) + 1);
  }

  return messages.map((message, index) => {
    const reasons: string[] = [];
    let score = 0;
    const text = message.text.trim();
    const hits = keywordHits(text);
    const docs = message.attachments.filter((a) => DOC_EXT.test(a));

    if (hits.length) {
      score += Math.min(3 + (hits.length - 1) * 0.75, 4.5);
      reasons.push(...hits.slice(0, 3).map((h) => `mentions ${h}`));
    }
    if (docs.length) {
      score += 3;
      reasons.push(`has a document (${docs[0]})`);
    }
    if (hits.length || docs.length) {
      if (DATEISH.test(text)) {
        score += 1;
        reasons.push('names a date or day');
      }
      if (URL.test(text)) {
        score += 1;
        reasons.push('has a link');
      }
    }
    if (text.length > 220) {
      score += 1.5;
      reasons.push('long message');
    } else if (text.length > 90) {
      score += 0.75;
      reasons.push('fairly long');
    }
    if ((noticeCount.get(message.author) ?? 0) >= 3 && text.length > 90) {
      score += 1.5;
      reasons.push('from someone who posts many notices');
    }
    if (!hits.length && !docs.length && message.attachments.some((a) => !STICKERISH.test(a)) && /image|video|jpe?g|png|mp4|photo|media/i.test(message.attachments.join(' ')) && text.length < 60) {
      score += 1.5;
      reasons.push('a photo, could be a notice');
    }

    // Things that are plainly chatter.
    if (CHATTER.test(text)) {
      score -= 4;
      reasons.push('a short reply');
    } else if (!hasWords(text) && !message.attachments.length) {
      score -= 4;
      reasons.push('emoji only');
    } else if (!hasWords(text) && message.attachments.every((a) => STICKERISH.test(a))) {
      score -= 4;
      reasons.push('a sticker or voice note');
    } else if (text && text.length < 14 && !hits.length && !docs.length && !message.attachments.length) {
      score -= 1.5;
      reasons.push('very short');
    }
    if (/\?\s*$/.test(text) && text.length < 140) {
      score -= 1.5;
      reasons.push('asked as a question');
    }

    const verdict: NoticeVerdict = score >= LIKELY_AT ? 'likely' : score >= BORDERLINE_AT ? 'borderline' : 'chatter';
    return { index, message, score: Math.round(score * 100) / 100, reasons, verdict };
  });
}

/** Likely notices and borderline ones, in chat order. Chatter is left out. */
export function findNotices(messages: ChatMessage[]): Scored[] {
  return scoreMessages(messages).filter((s) => s.verdict !== 'chatter');
}

/**
 * Chat screening rules. Pure: no React, no network, no storage. The same file runs in the browser (instant
 * feedback before send) and in the `moderate-message` Edge Function. The database keeps its own copy of the
 * clear-cut rules (private.chat_screen in supabase/migrations/20261214000400_chat_moderation.sql) because the
 * server never trusts a client.
 *
 * Three answers:
 *   block  a clear hit. The message is not sent. The sender gets a gentle, specific reason.
 *   check  borderline, or a chat with a stranger. Goes to the AI check; the sender sees "Sending..." then
 *          delivered or "Held for review".
 *   allow  nothing found.
 *
 * Matching is Unicode-aware (see uniRe in ../ingest/lexicon.ts): \b only knows ASCII in JavaScript.
 * Nothing here assumes a country. Phone numbers are matched by shape (digits, spelled numbers, +CC prefixes),
 * in any script that has decimal digits.
 */
import { uniRe } from '../ingest/lexicon';

export type Verdict = 'allow' | 'check' | 'block';
export type Category = 'contact' | 'link' | 'abuse' | 'sexual' | 'romance' | 'spam' | 'borderline' | 'stranger';

export interface Screen {
  verdict: Verdict;
  category?: Category;
  /** Shown to the sender when blocked. Never names the rule that fired. */
  reason?: string;
}

export interface ScreenContext {
  /** Both people have already replied, so links may be sent (and go to the AI check). */
  mutualReply?: boolean;
  /** The other person is not in the sender's class: every message goes to the AI check. */
  stranger?: boolean;
  /** The sender's own last messages in this chat, newest last. Used to spot repeats. */
  recent?: string[];
}

export const MAX_MESSAGE = 4000;

export const REASON: Record<Exclude<Category, 'borderline' | 'stranger'>, string> = {
  contact: 'Peerhall chats stay academic. Contact details are not allowed.',
  link: 'Links are not allowed until you have both replied.',
  abuse: 'Peerhall chats stay respectful. This was not sent.',
  sexual: 'Peerhall chats stay academic. This was not sent.',
  romance: 'Peerhall chats stay academic. This was not sent.',
  spam: 'That looks like a repeat. Please wait a moment before sending it again.',
};
export const HELD_NOTE = 'Held for review. It will be delivered if it passes.';
export const CHECKING_NOTE = 'Sending...';

// ---------- Normalising ----------

/** Zero-width space, word joiner and BOM hide text from a matcher. ZWNJ and ZWJ stay: Malayalam needs them. */
const INVISIBLE = /[​⁠﻿­]/g;

/** First code point of each script's decimal digits, so Devanagari or Malayalam digits count as digits. */
const DIGIT_ZEROS = [0x30, 0x660, 0x6f0, 0x7c0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xde6, 0xe50, 0xed0, 0xf20, 0x1040, 0xff10];

/** The digits 0 to 9 in any script, as ASCII; everything else unchanged. */
export function asciiDigits(s: string): string {
  return s.replace(/\p{Nd}/gu, (c) => {
    const cp = c.codePointAt(0)!;
    const zero = DIGIT_ZEROS.find((z) => cp >= z && cp <= z + 9);
    return zero === undefined ? c : String(cp - zero);
  });
}

/** The text as the matchers see it: NFKC (fullwidth letters become plain), no invisible characters, lower case. */
export function normalise(body: string): string {
  return asciiDigits(body.normalize('NFKC').replace(INVISIBLE, '')).toLowerCase();
}

/** Undo common disguises for the word lists: f.u.c.k, f u c k, fuuuck, f*ck, l0ve. Only used on letters-only matching. */
export function unmask(s: string): string {
  return s
    .replace(/(?<![\p{L}\p{N}])(?:[\p{L}][\s.\-_*]){2,}[\p{L}](?![\p{L}\p{N}])/gu, (m) => m.replace(/[\s.\-_*]/g, ''))
    .replace(/(\p{L})\1{2,}/gu, '$1')
    .replace(/(?<=\p{L})[*@$!](?=\p{L})/gu, (c) => ({ '*': 'u', '@': 'a', $: 's', '!': 'i' })[c] ?? c)
    .replace(/(?<=\p{L})0(?=\p{L})/gu, 'o')
    .replace(/(?<=\p{L})1(?=\p{L})/gu, 'i')
    .replace(/(?<=\p{L})3(?=\p{L})/gu, 'e')
    .replace(/(?<=\p{L})4(?=\p{L})/gu, 'a')
    .replace(/(?<=\p{L})5(?=\p{L})/gu, 's');
}

// ---------- Contact details ----------

/** Words that stand for one digit. English, Hindi and Malayalam in Latin letters, and in script. */
const DIGIT_WORDS: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  shunya: 0, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, saat: 7, aath: 8, nau: 9,
  poojyam: 0, onnu: 1, randu: 2, moonnu: 3, moonu: 3, naalu: 4, anju: 5, aaru: 6, ezhu: 7, ettu: 8, onpathu: 9,
  शून्य: 0, एक: 1, दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5, छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9,
  പൂജ്യം: 0, ഒന്ന്: 1, രണ്ട്: 2, മൂന്ന്: 3, നാല്: 4, അഞ്ച്: 5, ആറ്: 6, ഏഴ്: 7, എട്ട്: 8, ഒമ്പത്: 9, ഒൻപത്: 9,
};
const MULTIPLIER = new Set(['double', 'triple', 'dabal', 'ഡബിൾ']);

/** The longest run of digits (as digits and spelled-out words) the text contains, and the longest run of words alone. */
export function digitRuns(text: string): { digits: number; words: number } {
  let digits = 0, words = 0, bestDigits = 0, bestWords = 0, mult = 1, lastWord = false;
  const token = /(\p{Nd}+)|([\p{L}\p{M}]+)|([ .()\-/_ \t]+)|(\+)|(.)/gsu;
  const flush = () => { bestDigits = Math.max(bestDigits, digits); bestWords = Math.max(bestWords, words); digits = 0; words = 0; mult = 1; lastWord = false; };
  for (const m of text.matchAll(token)) {
    if (m[1]) { digits += m[1].length * mult; mult = 1; lastWord = false; }
    else if (m[2]) {
      const w = m[2];
      if (MULTIPLIER.has(w)) mult = 2;
      else if (w in DIGIT_WORDS) { digits += mult; words += mult; mult = 1; lastWord = true; }
      else flush();
    } else if (m[3] || m[4]) { /* a separator or a leading + keeps the run going */ }
    else if (m[5] === ',' && lastWord) { /* "nine, eight, four": a comma between spelled digits is still one number */ }
    else flush();
  }
  flush();
  return { digits: bestDigits, words: bestWords };
}

const EMAIL = uniRe(
  String.raw`[\p{L}\p{N}._%+\-]+\s*(?:@|\(at\)|\[at\]|\{at\})\s*[\p{L}\p{N}\-]+\s*(?:\.|\(dot\)|\[dot\]|\bdot\b)\s*[\p{L}]{2,}`,
  'iu',
);
// "ana at gmail dot com", "at gmail", "at yahoo . in"
const EMAIL_SPOKEN = uniRe(String.raw`\bat\s+(?:gmail|yahoo|outlook|hotmail|icloud|proton\w*|rediff\w*)\b|\b[\p{L}\p{N}._\-]+\s+at\s+[\p{L}\p{N}\-]+\s+dot\s+(?:com|in|org|net|co|edu|ac|io|me)\b`, 'iu');
const HANDLE = uniRe(String.raw`(?<![\p{L}\p{N}])@[\p{L}\p{N}_.]{3,}`, 'iu');
const APPS = uniRe(
  String.raw`\b(?:insta|instagram|snap|snapchat|whats\s?app|whatsapp|watsapp|wa\.me|telegram|discord|signal\s+app|tinder|bumble|facebook|dm\s+me|text\s+me|call\s+me|my\s+(?:number|no|mobile|phone|contact|id)|ping\s+me\s+on|add\s+me\s+on|msg\s+me\s+on|inbox\s+me|വാട്സ്?ആപ്പ്?|വാട്സാപ്പ്|ഇൻസ്റ്റ\w*|ടെലഗ്രാം|व्हाट्सएप|व्हाट्सऐप|इंस्टा\w*|टेलीग्राम)\b`,
  'iu',
);
const LINK = uniRe(
  String.raw`(?:https?:\/\/|www\.|\b[\p{L}\p{N}\-]+\.(?:com|in|me|io|net|org|co|ly|gl|app|xyz|link|ai|dev|site|online|ee|gg|tv|to|ac\.in|edu)\b(?:\/\S*)?|\bt\.me\/|\bbit\.ly\b)`,
  'iu',
);

// ---------- Word lists (the clear ones) ----------
// Romanised Hindi and Malayalam sit beside English, then script. Short and deliberate: the AI check catches the rest.
const T = String.raw`[\p{L}\p{M}]*`;
const ABUSE = uniRe(
  String.raw`\b(?:fuck(?:ing|er|ed)?|shit(?:ty)?|bitch(?:es)?|bastards?|assholes?|dickheads?|sluts?|whores?|retard(?:ed)?|idiots?|morons?|kill\s+yourself|kys|stfu|madarchod|mc|bc|behenchod|bhenchod|bhosdi\w*|chutiya\w*|gandu|harami\w*|randi|kutta|kuttiyude|myre|myrru|poori\s?mone|thendi|patti\s?mone|oombi\w*|kundi|मादरचोद|भोसड़ी${T}|चूतिया${T}|रंडी|हरामी${T}|गांडू|തെണ്ടി${T}|പൂറി${T}|മയിര്${T}|പുണ്ട${T}|ഊമ്പ${T}|പരട്ട${T})\b`,
  'iu',
);
const SEXUAL = uniRe(
  String.raw`\b(?:sexy|nudes?|naked|boobs?|horny|porn\w*|xxx|blowjob|pussy|dick|cock|sext(?:ing)?|hook\s?up|nsfw|onlyfans|नंगी?|सेक्सी|സെക്സ്${T})\b`,
  'iu',
);
const ROMANCE = uniRe(
  String.raw`\b(?:i\s+love\s+you|love\s+you|luv\s+(?:u|you)|i\s+luv\s+u|be\s+my\s+(?:girlfriend|boyfriend|gf|bf|valentine|babe|wife|husband)|you(?:\s+are|'re|r)\s+(?:so\s+|very\s+|really\s+)?(?:hot|cute|beautiful|sexy|pretty|gorgeous|handsome)|miss\s+you|date\s+me|go\s+out\s+with\s+me|have\s+a\s+crush|crush\s+on\s+you|send\s+(?:me\s+)?(?:a\s+)?(?:pic|photo|selfie|pics|photos|selfies)|babe|baby\s*girl|sweetheart|jaan|pyaar|mujhse\s+shaadi|will\s+you\s+marry\s+me|നിന്നെ\s+ഇഷ്ടമാണ്|ഇഷ്ടമാണ്\s+നിന്നെ|तुमसे\s+प्यार|आई\s+लव\s+यू)\b`,
  'iu',
);
/** Words that are fine in a lecture and worrying in a first message: they send it to the AI check, not to the bin. */
const SOFT = uniRe(
  String.raw`\b(?:meet\s?up|sex|video\s+call|relationship|girlfriend|boyfriend|alone|hang\s?out|come\s+over|where\s+do\s+you\s+live|your\s+address|how\s+old\s+are\s+you|are\s+you\s+single)\b`,
  'iu',
);

// ---------- The one entry point ----------

/** Repeats: the same text three times in a row, or one character or word hammered. */
function isSpam(body: string, recent: string[] = []): boolean {
  const t = body.trim().toLowerCase();
  if (/(.)\1{14,}/su.test(t)) return true;
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length >= 8 && new Set(words).size <= Math.ceil(words.length / 6)) return true;
  const same = recent.slice(-2).filter((r) => r.trim().toLowerCase() === t);
  return t.length >= 3 && same.length >= 2;
}

export function screenMessage(body: string, ctx: ScreenContext = {}): Screen {
  const raw = body ?? '';
  const text = normalise(raw);
  const block = (category: keyof typeof REASON): Screen => ({ verdict: 'block', category, reason: REASON[category] });

  const runs = digitRuns(text);
  if (runs.digits >= 10 || runs.words >= 7) return block('contact');
  if (EMAIL.test(text) || EMAIL_SPOKEN.test(text) || HANDLE.test(text) || APPS.test(text)) return block('contact');

  const masked = unmask(text);
  for (const [cat, re] of [['sexual', SEXUAL], ['romance', ROMANCE], ['abuse', ABUSE]] as const) {
    if (re.test(text) || re.test(masked)) return block(cat);
  }
  if (isSpam(raw, ctx.recent)) return block('spam');

  if (LINK.test(text)) return ctx.mutualReply ? { verdict: 'check', category: 'link' } : block('link');
  if (SOFT.test(text) || SOFT.test(masked)) return { verdict: 'check', category: 'borderline' };
  if (ctx.stranger) return { verdict: 'check', category: 'stranger' };
  return { verdict: 'allow' };
}

/** Whether pictures and files may be sent: each person has a delivered message in the chat. */
export const mediaAllowed = (deliveredAuthors: Iterable<string>) => new Set(deliveredAuthors).size >= 2;

/** The reasons a person can give when reporting a message. `id` matches chat_reports.reason. */
export const REPORT_REASONS = [
  { id: 'harassment', label: 'Rude or harassing' },
  { id: 'sexual', label: 'Sexual or flirty' },
  { id: 'contact_details', label: 'Asks for or shares contact details' },
  { id: 'spam', label: 'Spam or repeated' },
  { id: 'hate', label: 'Hateful' },
  { id: 'off_topic', label: 'Not about studies' },
  { id: 'other', label: 'Something else' },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]['id'];

import { normalise, screenMessage } from '../../chat/moderation-rules';

/** What the author is told when a question or an answer is not posted. Same rules as chat, in words that fit a question. */
const REASONS: Record<string, string> = {
  contact: 'Questions stay academic. Contact details are not allowed.',
  link: 'Links are not allowed in questions and answers.',
  abuse: 'Questions stay respectful. This was not posted.',
  sexual: 'Questions stay academic. This was not posted.',
  romance: 'Questions stay academic. This was not posted.',
  spam: 'That looks like the same thing over and over. Say it once and post again.',
};
export const reasonFor = (category: string | undefined): string => REASONS[category ?? ''] ?? REASONS.sexual;

/*
 * Coursework that the chat rules take for a phone number or a link. The same patterns are in private.question_plain
 * (supabase/migrations/20261230000100_class_questions.sql); supabase/tests/question-screen-cases.json is run on both.
 */
const OCTET = '(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])';
const ADDRESS = new RegExp(`(?<![0-9])(?<![0-9][.])${OCTET}(?:[.]${OCTET}){3}(?:/(?:3[0-2]|[12]?[0-9])(?![0-9]))?(?![0-9])(?![.][0-9])`, 'g');
const BINARY = /(?<![0-9a-z])(?:0b)?[01]{4,}(?![0-9a-z])/g;
const HEX_0X = /(?<![0-9a-z])0x[0-9a-f]+(?![0-9a-z])/g;
const HEX_GROUPS = /(?<![0-9a-z])(?:[0-9a-f]{4}(?: [0-9a-f]{4})+|[0-9a-f]{2}(?: [0-9a-f]{2})+)(?![0-9a-z])/g;
/** The phone shape private.chat_screen looks for, with any letters stuck to its ends. */
const RUN = /([a-z]*)((?:[+]?[0-9][ .()-]{0,3}){10,})([a-z]*)/g;
const PAIRS = /^[ .()-]*[0-9]{1,2}(?: +[0-9]{1,2})+[ .()-]*$/;
const NAMES = /(?<![a-z0-9.@/_-])(?:socket[.]io|(?:asp|vb|ado|ml)[.]net|system[.]in|javax?[.](?:io|net))(?![a-z0-9/:?@_-])/g;
const SLASHED = /(?<![0-9])(?:[0-9]{5}[/_][0-9]{5}|[0-9]{3}[/_][0-9]{3}[/_][0-9]{4})(?![0-9])/g;
/** Endings the chat list in the browser has and the server's does not: `tensor.to` is code as often as a site. */
const RARE_SITE = /(?<![a-z0-9])[a-z0-9-]+[.](?:dev|site|online|ee|gg|tv|to|edu)(?![a-z0-9])/g;
const DIGITS = /[^0-9]/g;

/** The text (lower case) with that coursework taken out. Anything doubtful is left to the server, which holds it. */
function plain(text: string): string {
  let n = 0;
  // Numbered, so eight addresses in one question are not "the same word over and over".
  const word = () => ` item${n++} `;
  let t = text.replace(HEX_0X, word).replace(HEX_GROUPS, (m) => {
    const groups = m.split(' ');
    return groups.filter((g) => /[a-f]/.test(g)).length >= 2 && groups.some((g) => /[a-f]/.test(g) && /[0-9]/.test(g)) ? word() : m;
  });
  t = t.replace(RUN, (m, before: string, run: string, after: string) => {
    const rest = run.replace(ADDRESS, ' ').replace(BINARY, ' ');
    const left = rest.replace(DIGITS, '');
    const phone = left.length >= 10 && /[2-9]/.test(left);
    const hex = (/[0-9]$/.test(run) && /^[a-f]+$/.test(after)) || /^[a-f]+$/.test(before);
    // Groups of one or two digits: numbers to sort, or a phone number in pairs. The server says which, and holds the second.
    if (phone && PAIRS.test(rest)) return `${before}${word()}${after}`;
    // A phone number stays in the text for the chat rules to find. The rest is excused, or held by the server.
    return phone && !hex ? m : /[2-9]/.test(left) && left.length >= 5 ? `${before}${word()}${after}` : m;
  });
  return t.replace(ADDRESS, word).replace(BINARY, word).replace(SLASHED, word).replace(/(?<=[0-9])[/_](?=[0-9])/g, ' , ')
    .replace(NAMES, word).replace(RARE_SITE, word)
    // Left over once the addresses are out: a run of nothing but 0 and 1, in groups too short for BINARY.
    .replace(RUN, (m, before: string, run: string, after: string) => (/[2-9]/.test(run) ? m : `${before}${word()}${after}`));
}

const CODE = /^(?=.*[a-z])[a-z0-9]{2,8}$/i;
/** Words the browser's list has as abuse and the server's does not: a subject code or "because" far more often. */
const SHORT = ['mc', 'bc'];

/**
 * The reason a text would be refused, or undefined. The browser asks first, so a clear hit never leaves it and is not
 * counted as a strike; the server asks again and is the one that decides. The class's own subject codes never count as a
 * rude word, and never hide a contact detail or a link.
 */
export function refusal(text: string, subjectCodes: readonly string[] = []): string | undefined {
  const t = plain(normalise(text));
  let v = screenMessage(t);
  if (v.verdict === 'block' && ['abuse', 'sexual', 'romance'].includes(v.category ?? '')) {
    const codes = [...SHORT, ...subjectCodes.filter((c) => CODE.test(c)).map((c) => c.toLowerCase())];
    v = screenMessage(t.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:${codes.join('|')})(?![\\p{L}\\p{N}])`, 'gu'), 'subject'));
  }
  return v.verdict === 'block' ? reasonFor(v.category) : undefined;
}

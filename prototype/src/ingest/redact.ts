/**
 * What a chat export may keep once it leaves the importer's own preview (who-sees-what audit, 2026-12-14).
 * A WhatsApp group holds people who never joined Peerhall: their numbers and names must not land in the class stream
 * or on the server. Pure: text and a list of member names in, text out.
 *
 *   - phone numbers (10 to 15 digits, spaces, dashes, dots and brackets allowed between) -> "[number removed]".
 *     Dates like 12-01-2025 (8 digits) and times are left alone.
 *   - @mentions of anyone who is not a member -> "@someone". WhatsApp writes a mention as @Name, @<number>, or the
 *     name wrapped in Unicode isolates (U+2068 ... U+2069).
 *   - the author of a message -> their name when it is a member's name, otherwise "Someone in the chat".
 *
 * What it cannot do: find a non-member's name written as plain text ("ask Anil sir"). Telling names from words needs
 * more than rules; the importer still ticks each notice before it is added.
 */

export const NUMBER_REMOVED = '[number removed]';
export const SOMEONE = 'Someone in the chat';

const norm = (s: string) => s.replace(/[⁨⁩‎‏~]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const digits = (s: string) => s.replace(/\D/g, '').length;

/** A run that starts and ends with a digit and may hold + ( ) - . and spaces; kept only when it is 10 to 15 digits. */
const PHONE_RUN = /(?<![\w@])\+?\(?\d[\d\s().-]{6,22}\d(?![\w])/g;

export function stripPhones(text: string): string {
  return text.replace(PHONE_RUN, (m) => {
    const n = digits(m);
    return n >= 10 && n <= 15 ? NUMBER_REMOVED : m;
  });
}

/** Members' names, ready to compare. */
export function memberSet(names: readonly string[]): Set<string> {
  return new Set(names.map(norm).filter(Boolean));
}

/** A whole name, or a first name (or first two words) that starts some member's full name. */
function isMember(name: string, members: Set<string>): boolean {
  const n = norm(name);
  if (!n) return false;
  if (members.has(n)) return true;
  for (const m of members) if (m.startsWith(`${n} `)) return true;
  return false;
}

/** The author line for a stored message: a member's own name, or "Someone in the chat". Numbers are never kept. */
export function authorLabel(author: string, members: Set<string>): string {
  const n = norm(author);
  for (const m of members) if (m === n) return author.replace(/[⁨⁩‎‏~]/g, '').trim();
  return SOMEONE;
}

const MENTION_ISOLATED = /@⁨([^⁩\n]{1,60})⁩/g;
const MENTION_NUMBER = /@\+?\d[\d\s-]{6,20}\d/g;
const MENTION_NAME = /@([A-Z][\w.'-]*(?: [A-Z][\w.'-]*)?)/g;

export function stripMentions(text: string, members: Set<string>): string {
  return text
    .replace(MENTION_ISOLATED, (_m, name: string) => (isMember(name, members) ? `@${name}` : '@someone'))
    .replace(MENTION_NUMBER, '@someone')
    .replace(MENTION_NAME, (all, name: string) => {
      if (isMember(name, members)) return all;
      // "@Rahul Menon" may be one member, or "@Rahul" followed by a capitalised word: try the first word alone.
      const first = name.split(' ')[0];
      if (first !== name && isMember(first, members)) return `@${first}${name.slice(first.length)}`;
      // Not a member: both words go, since the second may be their surname.
      return '@someone';
    });
}

/** Mentions first (a numbered mention becomes "@someone", not "@[number removed]"), then any number left. */
export function redactText(text: string, members: Set<string>): string {
  return stripPhones(stripMentions(text, members));
}

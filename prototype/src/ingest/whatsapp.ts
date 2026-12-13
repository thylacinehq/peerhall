/**
 * WhatsApp chat-export parser. Pure: text in, messages out. Runs in the browser; nothing is sent anywhere.
 *
 * Handles the Android layout ("12/11/26, 9:41 pm - Rahul: text"), the iOS layout
 * ("[12/11/26, 9:41:05 PM] Rahul: text"), 12h and 24h clocks, multi-line messages, system lines,
 * media placeholders and deleted messages.
 */

import { browserDateCtx, offsetAt, type DateCtx } from './dates.ts';

export interface ChatMessage {
  /** ISO timestamp with the class zone's explicit offset, e.g. 2026-11-12T21:41:00+05:30. */
  at: string;
  author: string;
  text: string;
  /** File names (or "image omitted" style placeholders) that came with the message. */
  attachments: string[];
}

/** `-assumed`: nothing in the chat settled it, so the class's order was used. */
export type DateOrder = 'dmy' | 'mdy' | 'dmy-assumed' | 'mdy-assumed';

export interface ParsedChat {
  messages: ChatMessage[];
  dateOrder: DateOrder;
  /** System lines dropped (encryption notice, joins, leaves). */
  systemDropped: number;
  /** Deleted messages dropped. */
  deletedDropped: number;
}

// Invisible marks WhatsApp sprinkles in: LRM/RLM, Arabic letter mark, embedded direction marks and isolates
// (U+2066-2069), zero-width space, word joiner, BOM. U+200C/U+200D (ZWNJ/ZWJ) are deliberately NOT here:
// Malayalam needs them inside words. Narrow/no-break spaces are turned into plain spaces.
const INVISIBLE = /[​‎‏؜‪-‮⁠⁦-⁩﻿]/g;
const SPACES = /[   ]/g;

/** Zero code points of the Unicode decimal-digit blocks WhatsApp can print dates in (all BMP, one unit each). */
const DIGIT_ZEROS = [0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xed0, 0xf20, 0x1040, 0xff10];
/** Native digits to ASCII, one character for one character, so offsets stay the same. */
function asciiDigits(s: string): string {
  return s.replace(/[٠-٩۰-۹०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯๐-๙໐-໙༠-༩၀-၉０-９]/g, (ch) => {
    const c = ch.charCodeAt(0);
    const zero = DIGIT_ZEROS.filter((z) => z <= c).pop() as number;
    return String(c - zero);
  });
}

const DATE_DMY = String.raw`(?<a>\d{1,2})[/.\-](?<b>\d{1,2})[/.\-](?<y>\d{2,4})`;
/** Year first, as some locales print it: 2026-12-16 or 2026/12/16. Read as year, month, day. */
const DATE_YMD = String.raw`(?<y>\d{4})[/.\-](?<a>\d{1,2})[/.\-](?<b>\d{1,2})`;
/** am/pm as English, Arabic (ص and م) or Chinese (上午, 下午), before or after the time. */
const MERIDIEM = String.raw`(?:[ap]\.?\s?m\.?|ص|م|上午|下午)`;
const TIME = String.raw`(?:(?<pre>上午|下午)\s?)?(?<h>\d{1,2})[:.](?<mi>\d{2})(?:[:.](?<s>\d{2}))?\s*(?<post>${MERIDIEM})?`;
const mk = (date: string, bracket: boolean) =>
  new RegExp(bracket ? String.raw`^\[${date},?\s+${TIME}\]\s*(?<rest>.*)$` : String.raw`^${date},?\s+${TIME}\s+-\s+(?<rest>.*)$`, 'iu');
const HEADERS: { re: RegExp; ymd: boolean }[] = [
  { re: mk(DATE_YMD, true), ymd: true },
  { re: mk(DATE_YMD, false), ymd: true },
  { re: mk(DATE_DMY, true), ymd: false },
  { re: mk(DATE_DMY, false), ymd: false },
];

interface RawEntry {
  /** First and second number as written; for a year-first header, month then day. */
  a: number;
  b: number;
  y: number;
  /** Year-first headers say which is the month, so they do not take part in day/month guessing. */
  ymd: boolean;
  h: number;
  mi: number;
  s: number;
  rest: string;
  lines: string[];
}

/** 1 for an a.m. marker, 2 for p.m., 0 for none. */
function meridiem(tok: string | undefined): 0 | 1 | 2 {
  if (!tok) return 0;
  return /^(a|ص|上午)/i.test(tok) ? 1 : 2;
}

function tryHeader(raw: string): RawEntry | null {
  // Match on a copy with native digits as ASCII; keep the message body from the original line.
  const line = asciiDigits(raw);
  for (const { re, ymd } of HEADERS) {
    const m = re.exec(line);
    if (!m?.groups) continue;
    const g = m.groups;
    let y = Number(g.y);
    if (g.y.length <= 2) y += 2000;
    let h = Number(g.h);
    const ap = meridiem(g.post ?? g.pre);
    if (ap === 2 && h < 12) h += 12;
    if (ap === 1 && h === 12) h = 0;
    const mi = Number(g.mi);
    if (h > 23 || mi > 59) return null;
    return { a: Number(g.a), b: Number(g.b), y, ymd, h, mi, s: g.s ? Number(g.s) : 0, rest: raw.slice(raw.length - g.rest.length), lines: [] };
  }
  return null;
}

// iOS puts the group name where an author would be, so these are caught even after a "Name: " prefix.
const SYSTEM_BODY =
  /^(messages and calls are end-to-end encrypted|messages to this (group|chat) are now secured|your security code with|.* security code changed|this chat is with a business account|.* turned on disappearing messages)/i;
// Second-person lines are only system lines when nobody is named as the sender. After "Rahul: " they are a
// classmate writing "you joined late?" and must be kept.
const SYSTEM_SELF = /^(you were added|you joined|you created group|you're now an admin)/i;
const SYSTEM_EVENT =
  /\b(added|removed|left|joined using|joined from|changed (the )?(this )?(group )?(subject|description|icon|settings|their phone number)|created group|pinned a message|is now an admin|were added|changed the group|deleted the group icon|changed to)\b/i;
const SYSTEM_AUTHOR = /(changed (the )?(this )?group|changed the subject|created group|deleted this group)/i;

const DELETED = /^(this message was deleted|you deleted this message|‎?this message was deleted\.?)$/i;
const OMITTED = /^<?\s*(media|image|video|audio|sticker|gif|document|contact card|voice message|video note|ptt)\s+omitted\s*>?$/i;
const ATTACHED_IOS = /^<attached:\s*(.+?)\s*>$/i;
const ATTACHED_ANDROID = /^(.+?)\s+\(file attached\)$/i;
const EDITED = /\s*<This message was edited>\s*$/i;

function splitAuthor(rest: string): { author: string; text: string } | null {
  const i = rest.indexOf(': ');
  const j = rest.endsWith(':') ? rest.length - 1 : -1;
  const at = i >= 0 ? i : j;
  if (at <= 0) return null;
  const author = rest.slice(0, at).trim();
  if (!author || SYSTEM_AUTHOR.test(author)) return null;
  return { author, text: rest.slice(at + 1).trim() };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** `ctx` says which zone the chat's clock is in and which order to assume when the chat does not settle it. */
export function parseWhatsApp(raw: string, ctx: DateCtx = browserDateCtx()): ParsedChat {
  const lines = raw.replace(INVISIBLE, '').replace(SPACES, ' ').split(/\r\n|\r|\n/);
  const entries: RawEntry[] = [];
  let cur: RawEntry | null = null;
  for (const line of lines) {
    const h = tryHeader(line);
    if (h) {
      cur = h;
      entries.push(h);
    } else if (cur) {
      cur.lines.push(line);
    }
  }

  // Which way round are day and month? A value above 12 settles it.
  let aOver = 0;
  let bOver = 0;
  for (const e of entries) {
    if (e.ymd) continue;
    if (e.a > 12) aOver++;
    if (e.b > 12) bOver++;
  }
  const dateOrder: DateOrder = aOver === 0 && bOver === 0 ? (ctx.dayFirst ? 'dmy-assumed' : 'mdy-assumed') : bOver > aOver ? 'mdy' : 'dmy';
  const monthFirst = dateOrder === 'mdy' || dateOrder === 'mdy-assumed';

  const messages: ChatMessage[] = [];
  let systemDropped = 0;
  let deletedDropped = 0;

  for (const e of entries) {
    const first = e.rest.trim();
    const sp = splitAuthor(first);
    if (!sp || (!first.includes(': ') && SYSTEM_EVENT.test(first)) || SYSTEM_BODY.test(first) || SYSTEM_SELF.test(first) || SYSTEM_BODY.test(sp.text)) {
      systemDropped++;
      continue;
    }
    const day = e.ymd ? e.b : monthFirst ? e.b : e.a;
    const month = e.ymd ? e.a : monthFirst ? e.a : e.b;
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      systemDropped++;
      continue;
    }
    const at = `${e.y}-${pad(month)}-${pad(day)}T${pad(e.h)}:${pad(e.mi)}:${pad(e.s)}${offsetAt(ctx.timeZone, { y: e.y, m: month, d: day }, e.h * 60 + e.mi)}`;

    const attachments: string[] = [];
    const kept: string[] = [];
    let deleted = false;
    for (const l of [sp.text, ...e.lines]) {
      const t = l.trim().replace(EDITED, '');
      if (!t) {
        kept.push('');
        continue;
      }
      if (DELETED.test(t)) {
        deleted = true;
        continue;
      }
      if (OMITTED.test(t)) {
        attachments.push(t.replace(/[<>]/g, '').trim().toLowerCase());
        continue;
      }
      const ios = ATTACHED_IOS.exec(t);
      if (ios) {
        attachments.push(ios[1]);
        continue;
      }
      const and = ATTACHED_ANDROID.exec(t);
      if (and) {
        attachments.push(and[1]);
        continue;
      }
      kept.push(l.replace(EDITED, '').trimEnd());
    }
    if (deleted && !kept.some(Boolean) && !attachments.length) {
      deletedDropped++;
      continue;
    }
    const text = kept.join('\n').replace(/^\n+|\n+$/g, '').replace(/\n{3,}/g, '\n\n');
    if (!text && !attachments.length) continue;
    messages.push({ at, author: sp.author, text, attachments });
  }
  return { messages, dateOrder, systemDropped, deletedDropped };
}

/** An unsaved contact shows as a phone number. */
export const isPhoneLike = (name: string) => /^[~\s]*\+?[\d\s\-()]{7,}$/.test(name);

/** Mask a phone-number author to its last four digits; leave names alone. */
export function maskAuthor(name: string): string {
  if (!isPhoneLike(name)) return name;
  const digits = name.replace(/\D/g, '');
  return `Number ending ${digits.slice(-4)}`;
}

export interface ChatSummary {
  messages: number;
  people: number;
  from: string;
  to: string;
}

export function summarise(messages: ChatMessage[]): ChatSummary {
  const times = messages.map((m) => m.at).sort();
  return {
    messages: messages.length,
    people: new Set(messages.map((m) => m.author)).size,
    from: times[0] ?? '',
    to: times[times.length - 1] ?? '',
  };
}

/**
 * WhatsApp chat-export parser. Pure: text in, messages out. Runs in the browser; nothing is sent anywhere.
 *
 * Handles the Android layout ("12/11/26, 9:41 pm - Rahul: text"), the iOS layout
 * ("[12/11/26, 9:41:05 PM] Rahul: text"), 12h and 24h clocks, multi-line messages, system lines,
 * media placeholders and deleted messages.
 */

export interface ChatMessage {
  /** ISO timestamp with an explicit IST offset, e.g. 2026-11-12T21:41:00+05:30. */
  at: string;
  author: string;
  text: string;
  /** File names (or "image omitted" style placeholders) that came with the message. */
  attachments: string[];
}

export type DateOrder = 'dmy' | 'mdy' | 'dmy-assumed';

export interface ParsedChat {
  messages: ChatMessage[];
  dateOrder: DateOrder;
  /** System lines dropped (encryption notice, joins, leaves). */
  systemDropped: number;
  /** Deleted messages dropped. */
  deletedDropped: number;
}

// Invisible marks WhatsApp sprinkles in: LRM/RLM, embedded direction marks, BOM, narrow/no-break spaces.
const INVISIBLE = /[‎‏‪-‮﻿]/g;
const SPACES = /[   ]/g;

const DATE = String.raw`(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})`;
const TIME = String.raw`(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*(?:([ap])\.?\s?m\.?)?`;
const ANDROID = new RegExp(String.raw`^${DATE},?\s+${TIME}\s+-\s+(.*)$`, 'i');
const IOS = new RegExp(String.raw`^\[${DATE},?\s+${TIME}\]\s*(.*)$`, 'i');

interface RawEntry {
  a: number;
  b: number;
  y: number;
  h: number;
  mi: number;
  s: number;
  rest: string;
  lines: string[];
}

function tryHeader(line: string): RawEntry | null {
  const m = IOS.exec(line) ?? ANDROID.exec(line);
  if (!m) return null;
  let y = Number(m[3]);
  if (m[3].length <= 2) y += 2000;
  let h = Number(m[4]);
  const ap = m[7]?.toLowerCase();
  if (ap === 'p' && h < 12) h += 12;
  if (ap === 'a' && h === 12) h = 0;
  const mi = Number(m[5]);
  if (h > 23 || mi > 59) return null;
  return { a: Number(m[1]), b: Number(m[2]), y, h, mi, s: m[6] ? Number(m[6]) : 0, rest: m[8], lines: [] };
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

export function parseWhatsApp(raw: string): ParsedChat {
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
    if (e.a > 12) aOver++;
    if (e.b > 12) bOver++;
  }
  const dateOrder: DateOrder = aOver === 0 && bOver === 0 ? 'dmy-assumed' : bOver > aOver ? 'mdy' : 'dmy';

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
    const day = dateOrder === 'mdy' ? e.b : e.a;
    const month = dateOrder === 'mdy' ? e.a : e.b;
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      systemDropped++;
      continue;
    }
    const at = `${e.y}-${pad(month)}-${pad(day)}T${pad(e.h)}:${pad(e.mi)}:${pad(e.s)}+05:30`;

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

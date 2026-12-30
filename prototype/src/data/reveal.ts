/**
 * What a new student sees, and when. Pure: no React, no storage. The screens pass in the account's
 * record, what the class has put in, and the time; this says which tabs and Home tiles show.
 *
 * The idea: on day one show only what already has something in it. A tab or tile appears when it has
 * content (or the student has done the thing it is for), with a one-time "New" note. Every route stays
 * reachable by URL, and "Show everything" or an older account sees the whole app as before.
 */

export type TabId = 'today' | 'notes' | 'search' | 'classroom' | 'me';
export type TileId =
  | 'subjects'
  | 'comingUp'
  | 'today'
  | 'statExam'
  | 'statDue'
  | 'statReady'
  | 'statStudied'
  | 'ready'
  | 'guide'
  | 'focus'
  | 'goal'
  | 'circle'
  | 'asked'
  | 'shelf';
export type ItemId = `tab:${TabId}` | `tile:${TileId}`;

/** Things a student can do that unlock or settle something. */
export type Did = 'practiced' | 'openedNotes' | 'searched' | 'openedClassroom' | 'openedTimetable' | 'asked' | 'openedNotebook';

export interface RevealRecord {
  v: 1;
  /** ISO time the account was first seen on this device (or its consent time, for an older account). */
  firstSeen: string;
  /** An account that existed before the calm start: keeps the full app. */
  legacy: boolean;
  showAll: boolean;
  did: Partial<Record<Did, string>>;
  /** Everything that has ever been visible. Once known, an item never needs a "New" note again. */
  known: Partial<Record<ItemId, true>>;
  /** Items whose "New" note the student has dismissed or visited. */
  seen: Partial<Record<ItemId, true>>;
  /** The suggestion picked for a given day, so it holds still for the day. */
  daily?: { day: number; id: SuggestionId };
}

/** What the class and this account already hold. */
export interface Content {
  files: number;
  notices: number;
  deadlines: number;
  /** An exam with a date is known. */
  exam: boolean;
  /** Someone in the class has set the timetable. */
  timetable: boolean;
  askedYou: number;
  circleLive: number;
  /** A module with notes to open, and its short name, e.g. "DAA Module 3". */
  noteModule?: { id: string; label: string };
  /** Asking has nowhere to go yet (questions stay on the device), so the production build does not suggest it. */
  noAsk?: boolean;
  /** A module worth practising. */
  practiceModule?: { id: string; label: string };
  /** How many picks the shelf has (data/shelf.ts). The shelf tile shows when there is at least one. */
  shelf?: number;
  /** The shelf's top pick. When present, "open notes" names the pages and the reason, not just a module. */
  shelfTop?: { fileId: string; label: string; from: number; to: number; reason: string };
}

/**
 * The modules the daily suggestion names. The demo has a seeded portion and practice cards. Signed in there is no
 * practice (#37), so only the notes suggestion gets a module: the first of the next exam's portion, read from the
 * class's notices. No portion, no module.
 */
export function suggestionModules(real: boolean, portion: readonly string[], label: (id: string) => string): Pick<Content, 'noteModule' | 'practiceModule'> {
  const first = portion[0];
  if (!first) return {};
  const m = { id: first, label: label(first) };
  return real ? { noteModule: m } : { noteModule: m, practiceModule: m };
}

export const DAY_MS = 24 * 60 * 60 * 1000;
/** An account whose consent is older than this when the record is first made is not new. */
export const NEW_ACCOUNT_WINDOW_MS = 6 * 60 * 60 * 1000;
export const FIRST_WEEK = 7;

export function freshRecord(now: Date, consentAt?: string | null): RevealRecord {
  const t = consentAt ? Date.parse(consentAt) : NaN;
  const old = Number.isFinite(t) && now.getTime() - t > NEW_ACCOUNT_WINDOW_MS;
  return { v: 1, firstSeen: (Number.isFinite(t) ? new Date(t) : now).toISOString(), legacy: old, showAll: false, did: {}, known: {}, seen: {} };
}

/** Whole days since first seen. 0 on the first day. */
export function ageDays(rec: RevealRecord, now: Date): number {
  const t = Date.parse(rec.firstSeen);
  return Number.isFinite(t) ? Math.max(0, Math.floor((now.getTime() - t) / DAY_MS)) : 0;
}

/** Day 1 to 7 is the first week; anything later returns 8 and up. */
export const dayNumber = (rec: RevealRecord, now: Date) => ageDays(rec, now) + 1;

/** True when the calm start applies: not an older account, and not switched off. */
export const isCalm = (rec: RevealRecord) => !rec.legacy && !rec.showAll;

export interface Visible {
  calm: boolean;
  day: number;
  tabs: Record<TabId, boolean>;
  tiles: Record<TileId, boolean>;
}

const TABS: TabId[] = ['today', 'notes', 'search', 'classroom', 'me'];
const TILES: TileId[] = ['subjects', 'comingUp', 'today', 'statExam', 'statDue', 'statReady', 'statStudied', 'ready', 'guide', 'focus', 'goal', 'circle', 'asked', 'shelf'];

/**
 * @param current the tab the student is on; it never hides under them.
 */
export function visible(rec: RevealRecord, c: Content, now: Date, current?: TabId): Visible {
  const day = dayNumber(rec, now);
  if (!isCalm(rec)) {
    return {
      calm: false,
      day,
      tabs: Object.fromEntries(TABS.map((t) => [t, true])) as Record<TabId, boolean>,
      // The subjects list is a calm-start tile; the full Home already has its own way into each subject.
      tiles: Object.fromEntries(TILES.map((t) => [t, t !== 'subjects'])) as Record<TileId, boolean>,
    };
  }
  const age = day - 1;
  const practiced = !!rec.did.practiced;
  const tabs: Record<TabId, boolean> = {
    today: true,
    notes: c.files > 0 || !!rec.did.openedNotes,
    search: c.files > 0 && (!!rec.did.openedNotes || !!rec.did.searched || age >= 2),
    // Always: Home no longer lists the subjects, so this is the way to them from the first day.
    classroom: true,
    // Reachable from Home's links before day 3; once visited, the tab stays so there is always a way back.
    me: practiced || age >= 3 || !!rec.did.openedNotebook,
  };
  if (current) tabs[current] = true;
  const ready = practiced;
  const tiles: Record<TileId, boolean> = {
    subjects: !ready,
    comingUp: c.deadlines > 0,
    today: c.timetable,
    statExam: c.exam,
    statDue: c.deadlines > 0 && age >= 1,
    statReady: practiced,
    statStudied: practiced,
    ready,
    guide: practiced || day > FIRST_WEEK,
    focus: practiced,
    goal: practiced,
    circle: c.circleLive > 0,
    asked: c.askedYou > 0,
    // Picked for the student from the second day on, or once they have practised: it needs something to pick from.
    shelf: (c.shelf ?? 0) > 0 && (practiced || age >= 2),
  };
  return { calm: true, day, tabs, tiles };
}

export function visibleIds(v: Visible): ItemId[] {
  return [
    ...TABS.filter((t) => v.tabs[t]).map((t) => `tab:${t}` as const),
    ...TILES.filter((t) => v.tiles[t]).map((t) => `tile:${t}` as const),
  ];
}

/**
 * Records what is visible. The very first call marks everything visible as already known and seen
 * (day one gets no "New" notes: it is simply the start). Later calls mark anything newly visible as
 * known but not seen, so its note shows once.
 */
export function reconcile(rec: RevealRecord, ids: ItemId[]): RevealRecord {
  const first = Object.keys(rec.known).length === 0;
  let changed = false;
  const known = { ...rec.known };
  const seen = { ...rec.seen };
  for (const id of ids) {
    if (known[id]) continue;
    known[id] = true;
    if (first) seen[id] = true;
    changed = true;
  }
  return changed ? { ...rec, known, seen } : rec;
}

/** Visible items whose "New" note has not been dismissed. Never any when the calm start is off. */
export function unseen(rec: RevealRecord, ids: ItemId[]): ItemId[] {
  return isCalm(rec) ? ids.filter((id) => rec.known[id] && !rec.seen[id]) : [];
}

export const markSeen = (rec: RevealRecord, id: ItemId): RevealRecord => (rec.seen[id] ? rec : { ...rec, seen: { ...rec.seen, [id]: true } });
export const markDid = (rec: RevealRecord, what: Did, now: Date): RevealRecord => (rec.did[what] ? rec : { ...rec, did: { ...rec.did, [what]: now.toISOString() } });
export const setShowAll = (rec: RevealRecord, on: boolean): RevealRecord => ({ ...rec, showAll: on });
/** Back to a first day: forgets what was done, seen and known. */
export const restart = (now: Date): RevealRecord => ({ ...freshRecord(now), legacy: false });

/** The sentence shown once beside each thing that appears. Plain, says what it is for. */
export const NEW_NOTE: Record<ItemId, string> = {
  'tab:today': 'This is Home.',
  'tab:notes': 'New: Notes. Your class\'s PDFs, by subject and module.',
  'tab:search': 'New: Search. It looks inside your notes, not just their names.',
  'tab:classroom': 'New: Classroom. Notices and every subject, in one place.',
  'tab:me': 'New: Notebook. Your marks, your guide and your data. Only you see it.',
  'tile:subjects': 'New: Your subjects.',
  'tile:comingUp': 'New: Coming up. Deadlines and notices from your class.',
  'tile:today': 'New: Today. Your class has set the timetable, so your classes show here.',
  'tile:statExam': 'New: Your class posted an exam date.',
  'tile:statDue': 'New: What is due this week.',
  'tile:statReady': 'New: How ready you are. It starts from your first practice.',
  'tile:statStudied': 'New: Time studied this week.',
  'tile:ready': 'New: How ready you are, module by module. It grows as you practise.',
  'tile:guide': 'New: Your guide. One module to work on next.',
  'tile:focus': 'New: The module to focus on.',
  'tile:goal': 'New: Today\'s goal. Fifteen minutes of practice.',
  'tile:circle': 'New: Your circle. See who is studying right now.',
  'tile:asked': 'New: Someone in your class asked you something.',
  'tile:shelf': 'New: Read next. Up to three page ranges for your next exam, with the reason for each.',
};

// ---------- one suggested next action a day, for the first week ----------

export type SuggestionId = 'openNotes' | 'exam' | 'practice' | 'timetable' | 'ask' | 'search';
export interface Suggestion {
  id: SuggestionId;
  title: string;
  body: string;
  /** Where the button goes; 'ask' opens the ask sheet instead. */
  to?: string;
  action?: 'ask';
  cta: string;
}

const ORDER: SuggestionId[] = ['openNotes', 'exam', 'practice', 'timetable', 'ask', 'search'];

function candidate(id: SuggestionId, c: Content): Suggestion | null {
  switch (id) {
    case 'openNotes':
      if (c.shelfTop && c.files > 0) {
        const t = c.shelfTop;
        return { id, title: `Read ${t.label}, ${t.from === t.to ? `page ${t.from}` : `pages ${t.from}-${t.to}`}`, body: t.reason || 'Picked from the notes your class already added.', to: `/notes/${t.fileId}?page=${t.from}`, cta: 'Open notes' };
      }
      return c.noteModule && c.files > 0
        ? { id, title: `Open ${c.noteModule.label} notes`, body: 'Start with the notes your class already added.', to: `/notes?node=${c.noteModule.id}`, cta: 'Open notes' }
        : null;
    case 'exam':
      return c.exam ? { id, title: 'Your class posted an exam date: check it', body: 'It is in the class notices, with what the exam covers.', to: '/classroom', cta: 'Check it' } : null;
    case 'practice':
      return c.practiceModule
        ? { id, title: `Try a few questions on ${c.practiceModule.label}`, body: 'Five minutes. It shows what you know and sets up your guide.', to: `/practice/${c.practiceModule.id}`, cta: 'Start' }
        : null;
    case 'timetable':
      return c.timetable ? { id, title: 'Look over your week', body: 'Your class timetable is set. Plan study in the free periods.', to: '/classroom/timetable', cta: 'See the week' } : null;
    case 'ask':
      return c.noAsk ? null : { id, title: 'Ask your class one thing you are stuck on', body: 'Pick a module. Classmates who know it can answer.', action: 'ask', cta: 'Ask' };
    case 'search':
      return c.files > 0 ? { id, title: 'Search for a word in your notes', body: 'Try a term from your last class.', to: '/search', cta: 'Search' } : null;
  }
}

/** Marks that settle each suggestion. 'exam' is settled by opening Classroom. */
export const SETTLED_BY: Record<SuggestionId, Did> = {
  openNotes: 'openedNotes',
  exam: 'openedClassroom',
  practice: 'practiced',
  timetable: 'openedTimetable',
  ask: 'asked',
  search: 'searched',
};
export const isSettled = (rec: RevealRecord, id: SuggestionId) => !!rec.did[SETTLED_BY[id]];

/**
 * Today's one suggestion, only in the first week of the calm start. It holds still for the day once
 * picked (so finishing it shows "done" instead of swapping). Returns the record to store, and null
 * when there is nothing to suggest.
 */
export function dailySuggestion(rec: RevealRecord, c: Content, now: Date): { rec: RevealRecord; suggestion: Suggestion | null; done: boolean } {
  const day = dayNumber(rec, now);
  if (!isCalm(rec) || day > FIRST_WEEK) return { rec, suggestion: null, done: false };
  if (rec.daily?.day === day) {
    const s = candidate(rec.daily.id, c);
    return { rec, suggestion: s, done: !!s && isSettled(rec, s.id) };
  }
  for (let i = 0; i < ORDER.length; i++) {
    const id = ORDER[(day - 1 + i) % ORDER.length];
    if (isSettled(rec, id)) continue;
    const s = candidate(id, c);
    if (s) return { rec: { ...rec, daily: { day, id } }, suggestion: s, done: false };
  }
  return { rec, suggestion: null, done: false };
}

// ---------- storage ----------

export interface StoreLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}
/** `peerhall-` prefixed so "delete my account" clears it. One key per account. */
export const revealKey = (userId: string) => `peerhall-reveal-${userId}`;

/** Whatever was in storage, reduced to a record or null. A hand-edited value cannot break the app. */
export function parseRecord(raw: string | null): RevealRecord | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Partial<RevealRecord> | null;
    if (!o || o.v !== 1 || typeof o.firstSeen !== 'string' || !Number.isFinite(Date.parse(o.firstSeen))) return null;
    const obj = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, never>) : {});
    return {
      v: 1,
      firstSeen: o.firstSeen,
      legacy: o.legacy === true,
      showAll: o.showAll === true,
      did: obj(o.did),
      known: obj(o.known),
      seen: obj(o.seen),
      daily: o.daily && typeof o.daily.day === 'number' && ORDER.includes(o.daily.id) ? o.daily : undefined,
    };
  } catch {
    return null;
  }
}

export function loadRecord(st: StoreLike | null, userId: string, now: Date, consentAt?: string | null): RevealRecord {
  let raw: string | null = null;
  try {
    raw = st?.getItem(revealKey(userId)) ?? null;
  } catch {
    /* private mode */
  }
  return parseRecord(raw) ?? freshRecord(now, consentAt);
}

export function saveRecord(st: StoreLike | null, userId: string, rec: RevealRecord) {
  try {
    st?.setItem(revealKey(userId), JSON.stringify(rec));
  } catch {
    /* full or private: the calm start still works for this visit */
  }
}

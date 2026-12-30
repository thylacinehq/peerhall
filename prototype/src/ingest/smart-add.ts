/**
 * The one "add" box: what did the person give us, where should it go, and who should see it. Pure rules over plain
 * data, no model and no network (reading photos needs a model, which comes later; until then a photo is said to be one).
 *
 *   typed or pasted text           -> a notice card (the existing parse), or a calendar when it is many dated lines
 *   a PDF with a text layer        -> a calendar / timetable when its lines are dated rows (dates-extract.ts),
 *                                     a notice when the classifier says notice and it is short, else the notes upload
 *   a photo, or a PDF with no text -> said plainly; offered as notes, or the dates typed by hand
 *
 * The layer is only ever a suggestion: the person can change it, and nothing is added until they say so.
 */
import { classifyRole, type ClassifyPage } from './classify';
import { extractDatedRows, looksLikeCalendar, ymdText, type DatedRow, type Extracted, type Ymd } from './dates-extract';
import { CALENDAR_ROW, hashText, type NoticeCard, type NoticeLayer } from './notice';
import { formatWhen, offsetAt, type DateCtx, type ResolvedDate } from './dates';
import { ROLE_LABEL, type Role } from '../data/tags';

export type Route = 'notice' | 'calendar' | 'notes' | 'photo';

export type AddInput =
  | { kind: 'text'; text: string }
  | { kind: 'pdf'; name: string; pages: ClassifyPage[] }
  | { kind: 'image'; name: string };

export interface LayerSuggestion {
  layer: NoticeLayer;
  /** Why, in a few words: "It says all departments". */
  why: string;
}

export interface Guess {
  route: Route;
  /** What it looks like, for "Looks like: academic calendar. Right?" */
  looksLike: string;
  role?: Role;
  /** The text that was read (empty for a photo). */
  text: string;
  extracted?: Extracted;
  layer: LayerSuggestion | null;
  /** What one tap can switch it to. */
  alternatives: Route[];
}

export interface RouteOpts {
  dayFirst: boolean;
  refYear: number;
  /** Today, for a text that names no year. */
  today?: Ymd;
  /** The board's short name from the syllabus data ("All {board}"); null when the data has none. */
  board: string | null;
}

/** Share of pages without text that makes a PDF a scan. Same bar the classifier uses for "mostly". */
const SCANNED = 0.7;
/** A notice is a page or two; a longer file the classifier calls a notice goes to the upload, where it is kept whole. */
const NOTICE_PAGES = 3;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ALL_COLLEGES = /\b(?:all\s+(?:the\s+)?(?:affiliated\s+)?(?:colleges|institutions|institutes)|affiliated\s+(?:colleges|institutions|institutes))\b/i;
const ALL_OF_COLLEGE = /\ball\s+(?:the\s+)?(?:departments|branches|programmes|programs|streams|students|semesters|classes|batches)\b/i;
const CALENDARISH = /\b(?:academic\s+calendar|calendar\s+of\s+events|academic\s+schedule|exam(?:ination)?\s+(?:schedule|time\s*-?\s*table))\b/i;

/**
 * The widest layer the text itself asks for, or null (it stays with the class). Wider only on words that say so: a
 * calendar that names the university, "all affiliated colleges", "all departments". A class notice that mentions a
 * university exam stays a class notice.
 */
export function suggestLayer(text: string, board: string | null): LayerSuggestion | null {
  if (ALL_COLLEGES.test(text)) return { layer: 'ktu', why: 'It is for all affiliated colleges' };
  const names = board ? new RegExp(`\\b${esc(board)}\\b`, 'i').exec(text) : null;
  const uni = /\buniversity\b/i.test(text);
  if (CALENDARISH.test(text) && (names || uni)) return { layer: 'ktu', why: names ? `It names ${board}` : 'It names the university' };
  const all = ALL_OF_COLLEGE.exec(text);
  if (all) return { layer: 'college', why: `It says "${all[0].replace(/\s+/g, ' ').toLowerCase()}"` };
  if (/\bacademic\s+calendar\b/i.test(text)) return { layer: 'college', why: 'An academic calendar is for the whole college' };
  // The person, not "principal component analysis".
  if (/\bprincipal\b(?!\s+(?:component|ax[ei]s|stress|strain|value|ideal|quantum|plane|amount|diagonal|minor))/i.test(text)) return { layer: 'college', why: 'It is from the principal' };
  return null;
}

const calendarName = (text: string) => (/\btime\s*-?\s*table\b|\bschedule\b/i.test(text) && !/\bcalendar\b/i.test(text) ? 'Timetable' : 'Academic calendar');

const others = (r: Route, all: Route[]) => all.filter((x) => x !== r);

/** Decide where a thing goes. The person sees the guess and can change it with one tap. */
export function routeInput(input: AddInput, opts: RouteOpts): Guess {
  if (input.kind === 'image') return { route: 'photo', looksLike: 'Photo', text: '', layer: null, alternatives: [] };

  if (input.kind === 'text') {
    const text = input.text;
    const extracted = extractDatedRows(text, opts);
    const layer = suggestLayer(text, opts.board);
    if (looksLikeCalendar(text, extracted.rows)) return { route: 'calendar', looksLike: calendarName(text), text, extracted, layer, alternatives: ['notice'] };
    return { route: 'notice', looksLike: 'Notice', text, extracted, layer, alternatives: extracted.rows.length ? ['calendar'] : [] };
  }

  const pages = input.pages;
  const readable = pages.filter((p) => !p.needsVision && !p.unreadable && p.text.trim());
  const noText = pages.length ? pages.filter((p) => p.needsVision).length / pages.length : 1;
  if (!readable.length || noText >= SCANNED) return { route: 'photo', looksLike: 'Scanned PDF', text: '', layer: null, alternatives: [] };

  const text = readable.map((p) => p.text).join('\n');
  const extracted = extractDatedRows(text, opts);
  const layer = suggestLayer(text, opts.board);
  const all: Route[] = ['calendar', 'notes', 'notice'];
  if (looksLikeCalendar(text, extracted.rows)) return { route: 'calendar', looksLike: calendarName(text), text, extracted, layer, alternatives: others('calendar', all) };
  const role = classifyRole({ pages }).value ?? 'notes';
  if (role === 'notice' && pages.length <= NOTICE_PAGES) return { route: 'notice', looksLike: 'Notice', role, text, extracted, layer, alternatives: others('notice', all) };
  const looks = ROLE_LABEL[role];
  return { route: 'notes', looksLike: looks[0].toUpperCase() + looks.slice(1), role, text, extracted, layer: null, alternatives: others('notes', all) };
}

/** The words for a route in the "Right?" switcher. */
export const ROUTE_LABEL: Record<Route, string> = {
  calendar: 'A calendar of dates',
  notes: 'Notes or a paper',
  notice: 'One notice',
  photo: 'A photo',
};

/** Midnight of that day in the class's zone, as the dated cards already store an all-day date. */
export function dayStart(x: Ymd, timeZone: string): string {
  return `${ymdText(x)}T00:00:00${offsetAt(timeZone, x, 0)}`;
}

export function rowDate(row: DatedRow, dates: DateCtx): ResolvedDate {
  return {
    start: dayStart(row.start, dates.timeZone),
    ...(row.end ? { end: dayStart(row.end, dates.timeZone) } : {}),
    allDay: true,
    phrase: row.line,
    ambiguous: null,
    basis: 'explicit',
    pos: 0,
  };
}

/**
 * A ticked calendar row as a dated card. The person ticked it after seeing the date, so the date counts as checked.
 * A row for a wider layer waits for a second person before anyone else sees it.
 */
export function rowToCard(row: DatedRow, dates: DateCtx, receivedAt: string, layer: NoticeLayer): NoticeCard {
  const due = rowDate(row, dates);
  // Only the first day is stored with a notice, so a range says its last day in the title everyone reads.
  const until = due.end ? `, to ${formatWhen({ start: due.end, allDay: true }, row.start.y)}` : '';
  return {
    id: hashText(`${row.label} ${ymdText(row.start)}${layer === 'class' ? '' : ` ${layer}`}`),
    kind: row.kind,
    title: row.label.slice(0, 200 - until.length) + until,
    subjectIds: [],
    due,
    dateCandidates: [due],
    confidence: 'sure',
    reasons: [CALENDAR_ROW],
    doubts: [],
    sourceText: row.line,
    receivedAt,
    seenVia: 1,
    manyDates: false,
    dueConfirmed: true,
    ...(layer !== 'class' ? { layer, waiting: true } : {}),
  };
}

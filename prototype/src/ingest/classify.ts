/**
 * What kind of file is this? Free signals only, no model and no network: the PDF's producer string, the
 * page shape, how much text the pages carry, the Unicode script, a few phrases that belong to one kind of
 * document, and the junk check that already exists. Each tag comes with a confidence from how many
 * independent cues agree (never a model score), and a tag below its bar is marked `ask`: the uploader
 * is asked, not guessed at. Pure functions over plain data.
 *
 * Start values below are priors from the 2026-12-14 research, to be tuned on the 30 real PDFs.
 */
import type { PdfMeta } from './pdf-text';
import type { FileTags, Form, Language, Role, TagValue } from '../data/tags';

export interface ClassifyPage {
  /** Cleaned page text; '' for a scan or unreadable page. */
  text: string;
  needsVision: boolean;
  unreadable: boolean;
  /** Page width over height, as drawn (a rotated page is already swapped). */
  aspect?: number;
  /** "M1".."M4" when placed, with how sure. */
  module?: string | null;
  confidence?: 'high' | 'medium' | 'low';
  checked?: boolean;
}

export interface ClassifyInput {
  pages: ClassifyPage[];
  meta?: Pick<PdfMeta, 'producer' | 'creator'>;
  /** The scheme of the syllabus the file is placed on (issue #12). When given, it decides; the text only hints without it. */
  scheme?: string;
}

/** A tag below this is asked about. Calling notes a question paper hides them, so the claim roles need more. */
export const ASK_BELOW = 0.7;
export const ASK_BELOW_CLAIM = 0.8;
/** Pages this wide (width over height) are slides. */
export const SLIDE_ASPECT = 1.5;
/** Share of pages that decides "mostly this". */
export const MOSTLY = 0.7;
/** Average characters per readable page that says "typed, full pages". */
export const DENSE_CHARS = 400;
/** Fewer letters than this and the script ratio says little. */
export const MIN_LETTERS = 100;
/** A role needs at least this much cue weight to be a candidate. */
export const MIN_CUE = 0.5;
/** Two roles closer than this on cue weight cost the winner some confidence. */
export const CLOSE_CALL = 0.15;

const tv = <T,>(value: T | null, confidence: number, ask: boolean): TagValue<T> => ({ value, confidence: Math.round(confidence * 100) / 100, ask, by: 'rule' });
const none = <T,>(): TagValue<T> => tv<T>(null, 0, true);

const SLIDE_MAKERS = /powerpoint|keynote|google slides|impress|canva|prezi/i;
const TYPED_MAKERS = /microsoft.{0,3}word|libreoffice writer|pdftex|xetex|luatex|latex|google docs|wps writer/i;
const SCANNERS = /camscanner|adobe scan|scanner|microsoft lens|office lens|genius scan|clear scan|tiny scan|notescanner|scanbot|simple scan/i;

const share = (n: number, of: number) => (of ? n / of : 0);

export function classifyForm(input: ClassifyInput): TagValue<Form> {
  const { pages } = input;
  if (pages.length === 0) return none();
  const maker = `${input.meta?.producer ?? ''} ${input.meta?.creator ?? ''}`;
  const wide = share(pages.filter((p) => (p.aspect ?? 0) >= SLIDE_ASPECT).length, pages.length);
  const noText = share(pages.filter((p) => p.needsVision).length, pages.length);
  const texty = pages.filter((p) => !p.needsVision && !p.unreadable);
  const avg = texty.length ? texty.reduce((n, p) => n + p.text.length, 0) / texty.length : 0;

  if (wide >= MOSTLY) return tv<Form>('slides', SLIDE_MAKERS.test(maker) ? 0.95 : 0.85, false);
  if (SLIDE_MAKERS.test(maker) && wide < MOSTLY && noText < 0.5) return tv<Form>('slides', 0.7, false);

  if (noText >= MOSTLY) {
    // A text-less file is a photo or a scan. These cues cannot tell handwriting from a scanned printed page, so say so.
    if (SCANNERS.test(maker)) return tv<Form>('handwritten', 0.5, true);
    return tv<Form>('handwritten', 0.45, true);
  }
  if (noText >= 0.3 && share(texty.length, pages.length) >= 0.3) return tv<Form>('mixed', 0.6, true);
  if (texty.length === 0) return none();

  if (TYPED_MAKERS.test(maker)) return tv<Form>('typed', avg >= DENSE_CHARS / 2 ? 0.95 : 0.8, false);
  if (avg >= DENSE_CHARS) return tv<Form>('typed', 0.9, false);
  return tv<Form>('typed', 0.7, false);
}

interface Cue {
  re: RegExp;
  w: number;
}
const CUES: Record<Exclude<Role, 'notes'>, Cue[]> = {
  paper: [
    { re: /max(imum)?\.?\s*marks/i, w: 0.3 },
    { re: /time\s*:?\s*(3|three|2|two)\s*hours?/i, w: 0.3 },
    { re: /\bpart\s*[ab]\b/i, w: 0.25 },
    { re: /answer\s+(all|any)\s+(the\s+)?(questions?|\w+\s+questions?)/i, w: 0.3 },
    { re: /\breg(istration)?\.?\s*(no|number)\b/i, w: 0.25 },
    { re: /(university|series|model)\s+(examination|exam|test)/i, w: 0.3 },
  ],
  solutions: [
    { re: /scheme\s+of\s+(valuation|evaluation)|marking\s+scheme|answer\s+key/i, w: 0.5 },
    { re: /^\s*(solution|ans(wer)?)\s*[:.\-]/im, w: 0.3 },
    { re: /\bsolutions?\b/i, w: 0.2 },
  ],
  lab: [
    { re: /experiment\s*(no|number|#)/i, w: 0.35 },
    { re: /^\s*aim\s*[:.\-]/im, w: 0.3 },
    { re: /^\s*procedure\s*[:.\-]?\s*$/im, w: 0.25 },
    { re: /\bviva\b/i, w: 0.2 },
    { re: /^\s*result\s*[:.\-]/im, w: 0.25 },
  ],
  syllabus: [
    { re: /\bL\s*-\s*T\s*-\s*P\b/i, w: 0.4 },
    { re: /course\s+outcomes?/i, w: 0.3 },
    { re: /\btext\s*books?\b/i, w: 0.2 },
    { re: /\bcredits?\b.*\bhours?\b|\bcourse\s+code\b/i, w: 0.25 },
  ],
  assignment: [
    { re: /\bassignment\b/i, w: 0.4 },
    { re: /\bsubmi(t|ssion)\b/i, w: 0.2 },
    { re: /\bdue\s*(date|on|by)?\s*[:\-]/i, w: 0.25 },
  ],
  textbook: [
    { re: /\bISBN\b/i, w: 0.4 },
    { re: /all\s+rights\s+reserved|copyright\s*(©|\(c\))/i, w: 0.35 },
    { re: /^\s*chapter\s+\d+/im, w: 0.2 },
  ],
  notice: [
    { re: /\b(circular|notice)\b/i, w: 0.35 },
    { re: /\b(principal|head\s+of\s+(the\s+)?department|HoD)\b/i, w: 0.25 },
    { re: /\b(hereby|all\s+students\s+(are|may)|is\s+informed)\b/i, w: 0.25 },
  ],
};
const CLAIM: Role[] = ['paper', 'solutions', 'syllabus', 'notice'];

/** Roles are read from the first pages and a sample of the rest: a merged PDF still says what it mostly is. */
function sampleText(pages: ClassifyPage[]): string {
  const readable = pages.filter((p) => !p.needsVision && !p.unreadable && p.text);
  const head = readable.slice(0, 4);
  const rest = readable.slice(4).filter((_, i) => i % 3 === 0).slice(0, 6);
  return [...head, ...rest].map((p) => p.text).join('\n');
}

export function classifyRole(input: ClassifyInput): TagValue<Role> {
  const text = sampleText(input.pages);
  if (text.replace(/\s/g, '').length < 40) return none();
  const scores = (Object.keys(CUES) as (keyof typeof CUES)[]).map((role) => {
    const hits = CUES[role].filter((c) => c.re.test(text));
    let raw = Math.min(1, hits.reduce((n, c) => n + c.w, 0));
    // A notice is a page or two; a long file that says "notice" once is something else.
    if (role === 'notice' && input.pages.length > 3) raw *= 0.3;
    return { role: role as Role, raw, hits: hits.length };
  });
  scores.sort((a, b) => b.raw - a.raw);
  const best = scores[0];
  const second = scores[1];
  if (!best || best.raw < MIN_CUE) {
    // Text that says nothing in particular is most likely notes, but only likely.
    const readable = input.pages.filter((p) => !p.needsVision && !p.unreadable);
    return tv<Role>('notes', share(readable.length, input.pages.length) >= 0.8 ? 0.65 : 0.5, true);
  }
  let conf = Math.min(0.95, 0.35 + 0.6 * best.raw);
  // Paper cues next to a "solution" cue: the paper has its answers, which is the solutions file.
  if (best.role === 'paper' && second.role === 'solutions' && second.raw >= MIN_CUE) {
    return tv<Role>('solutions', Math.min(0.9, 0.35 + 0.6 * second.raw) - 0.1, true);
  }
  if (second && best.raw - second.raw < CLOSE_CALL && second.raw >= MIN_CUE) conf -= 0.2;
  const bar = CLAIM.includes(best.role) ? ASK_BELOW_CLAIM : ASK_BELOW;
  return tv<Role>(best.role, conf, conf < bar);
}

const LETTER = /\p{L}/u;

/** Share of letters in each script, over readable pages only (junk text would look like another language). */
export function scriptShares(pages: ClassifyPage[]): { ml: number; hi: number; latin: number; letters: number } {
  let ml = 0;
  let hi = 0;
  let latin = 0;
  let letters = 0;
  for (const p of pages) {
    if (p.needsVision || p.unreadable) continue;
    for (const ch of p.text) {
      if (!LETTER.test(ch)) continue;
      const c = ch.codePointAt(0) as number;
      letters++;
      if (c >= 0x0d00 && c <= 0x0d7f) ml++;
      else if (c >= 0x0900 && c <= 0x097f) hi++;
      else if (c < 0x250) latin++;
    }
  }
  return letters ? { ml: ml / letters, hi: hi / letters, latin: latin / letters, letters } : { ml: 0, hi: 0, latin: 0, letters: 0 };
}

export function classifyLanguage(input: ClassifyInput): TagValue<Language> {
  const s = scriptShares(input.pages);
  if (s.letters === 0) return none();
  const thin = s.letters < MIN_LETTERS;
  const c = (x: number) => (thin ? Math.min(x, 0.55) : x);
  if (s.ml >= 0.6) return tv<Language>('ml', c(0.95), thin);
  if (s.hi >= 0.6) return tv<Language>('hi', c(0.95), thin);
  if (s.ml + s.hi >= 0.1) return tv<Language>('mixed', c(0.8), thin);
  // Latin script: English, or Malayalam typed in English letters, which a script count cannot see.
  if (s.latin >= 0.9) return tv<Language>('en', c(0.85), thin);
  return tv<Language>('mixed', c(0.6), true);
}

/** "<year> scheme" (or regulations, syllabus) written near the top. Any year: which schemes exist is the syllabus's business. */
const SAYS_SCHEME = /\b((?:19|20)\d{2})\s*(?:scheme|regulations?|syllabus)\b/i;

/**
 * The curriculum version. The syllabus the file is placed on decides it (the uploader chose that class); a scheme
 * written on the first two pages is only a hint: it is the value when there is no syllabus, and when it names another
 * scheme than the syllabus the file keeps the syllabus's and the uploader is asked.
 */
export function classifyScheme(input: ClassifyInput): TagValue<string> {
  const head = input.pages
    .filter((p) => !p.needsVision && !p.unreadable)
    .slice(0, 2)
    .map((p) => p.text)
    .join('\n');
  const said = SAYS_SCHEME.exec(head)?.[1];
  if (input.scheme) return !said || input.scheme.includes(said) ? tv<string>(input.scheme, 0.95, false) : { ...tv<string>(input.scheme, 0.6, true), said };
  return said ? tv<string>(said, 0.6, true) : none();
}

/** How much of the file can be read: text pages count 1, photo pages 0.7 (probably fine, not measured), junk text 0. */
export function legibility(pages: ClassifyPage[]): number {
  if (pages.length === 0) return 0;
  const n = pages.reduce((s, p) => s + (p.unreadable ? 0 : p.needsVision ? 0.7 : 1), 0);
  return Math.round((n / pages.length) * 100) / 100;
}

/** Modules with at least one page that is confidently placed or checked, in order. */
export function coverage(pages: ClassifyPage[]): string[] {
  const set = new Set<string>();
  for (const p of pages) if (p.module && (p.checked || p.confidence === 'high')) set.add(p.module);
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export function classify(input: ClassifyInput): FileTags {
  return {
    form: classifyForm(input),
    role: classifyRole(input),
    language: classifyLanguage(input),
    scheme: classifyScheme(input),
    modules: coverage(input.pages),
    legibility: legibility(input.pages),
  };
}

/**
 * The name a class notice gives its exam ("Internal 1", "Mid-term exam", "CIA 2"), read by rules from the text.
 * Colleges name their tests differently, so the app never assumes one board's word: it shows whatever the notice said,
 * and says "your next exam" when the notice names none.
 */

const ORDINAL: Record<string, string> = { first: '1', second: '2', third: '3', fourth: '4', '1st': '1', '2nd': '2', '3rd': '3', '4th': '4' };
const ROMAN: Record<string, string> = { I: '1', II: '2', III: '3', IV: '4' };

/** Words that name a test on their own when a number or a test word follows ("Internal 2", "Sessional exam"). */
const STRONG = String.raw`internal|series|sessional|mid[- ]?term|periodical|terminal|pre[- ]?board`;
/** Words that also mean other things ("unit 1" is a syllabus unit), so they need a test word ("Unit test 1"). */
const WEAK = String.raw`unit|class|cycle|model|monthly|weekly`;
const WORD = String.raw`test|exam(?:ination)?s?|assessment`;
// A number right after the name, but not the start of a date ("Series test 20/12").
const NUM = String.raw`(?:\s*(?:no\.?|#)?\s*-?\s*(\d{1,2}(?![/.:-]\d)|IV|I{1,3})\b)?`;

const NAMED = new RegExp(
  String.raw`\b(?:(first|second|third|fourth|1st|2nd|3rd|4th)\s+)?(?:(${STRONG})(?:\s+(${WORD}))?|(${WEAK})\s+(${WORD}))\b${NUM}`,
  'gi',
);
/** Short forms some colleges use, upper case only so ordinary words never match: "CIA 1", "CAT-2", "IA 1". */
const SHORT = /\b(CIA|CAT|IA)\s*-?\s*(\d|IV|I{1,3})\b/;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function base(word: string): string {
  const w = word.toLowerCase().replace(/\s+/g, ' ');
  if (/^mid[- ]?term$/.test(w)) return 'Mid-term';
  if (/^pre[- ]?board$/.test(w)) return 'Pre-board';
  return cap(w);
}

function testWord(word: string | undefined): string {
  if (!word) return '';
  const w = word.toLowerCase();
  return w.startsWith('exam') ? 'exam' : w;
}

/** A trailing number in digits; a roman numeral counts only in capitals ("Internal II", not "internal i think"). */
function number(raw: string | undefined): string {
  if (!raw) return '';
  if (/^\d+$/.test(raw)) return String(Number(raw));
  return ROMAN[raw] ?? '';
}

/** The exam's own name from a notice's text, or undefined when it names none. */
export function examNameOf(text: string): string | undefined {
  if (!text) return undefined;
  const short = SHORT.exec(text);
  for (const m of text.matchAll(NAMED)) {
    const [, ord, strong, strongWord, weak, weakWord, numRaw] = m;
    const n = number(numRaw) || (ord ? ORDINAL[ord.toLowerCase()] : '');
    const word = testWord(strong ? strongWord : weakWord);
    // "Internal" alone is an adjective ("internal marks"); it names a test only with a number or a test word.
    if (!n && !word) continue;
    if (short && short.index < (m.index ?? 0)) break;
    return [base(strong ?? weak), word, n].filter(Boolean).join(' ');
  }
  return short ? `${short[1]} ${number(short[2])}` : undefined;
}

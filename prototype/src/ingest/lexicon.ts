/**
 * The one list of notice words, shared by the chat filter (is this a notice?) and classifyKind (what
 * kind?). Before this, each kept its own list and they disagreed ("pareeksha maatti vechu" was chatter
 * to one and an exam to the other).
 *
 * Three layers per concept: English, Manglish (Malayalam in Latin letters, spelled however people
 * type it), and Malayalam script. A script term ends in a tail class because Malayalam glues suffixes
 * on ("പരീക്ഷയുടെ" is "of the exam").
 *
 * Matching is Unicode-aware. JavaScript's \b and \w only know ASCII, so /\bപരീക്ഷ\b/u is false even on
 * the exact word. `uniRe` rewrites \b into lookarounds over letters, marks and digits. Marks matter:
 * Malayalam vowel signs and the virama are \p{M}, not \p{L}.
 * Do not strip U+200C/U+200D anywhere: Malayalam needs them.
 */

// ZWNJ and ZWJ sit inside Malayalam words (chillu letters, conjuncts), so they are word characters too.
const W = String.raw`\p{L}\p{M}\p{N}_\u200c\u200d`;
const BOUNDARY = String.raw`(?:(?<![${W}])(?=[${W}])|(?<=[${W}])(?![${W}]))`;

/** A RegExp whose \b is Unicode-aware. Always compiled with the u flag. */
export function uniRe(source: string, flags = ''): RegExp {
  return new RegExp(source.replace(/\\b/g, BOUNDARY), flags.includes('u') ? flags : flags + 'u');
}

/** Letters and marks that may follow a Malayalam stem (case endings, plural). */
const T = String.raw`[\p{L}\p{M}]*`;
/**
 * Alternation sources, one per concept. Words in here are strong enough that BOTH the filter and the
 * kind rules may rely on them. Looser words live in LOOSE_FOR_FILTER or LOOSE_FOR_KIND below.
 */
export const TERMS = {
  exam: String.raw`exams?|examinations?|end\s?sem\w*|university\s+exam\w*|semester\s+exam\w*|ese|pareeksh?a|pariksha|പരീക്ഷ${T}|എക്സാം${T}`,
  series: String.raw`series\s*(?:test|exam|examination|1|2|i|ii)?|cat\s?\d|internals?|model\s+exam|class\s+test|unit\s+test|സീരീസ്${T}`,
  assignment: String.raw`assignments?|assgn|homework|hw|mini[\s-]?project|seminar\s+report|project\s+report|worksheet|tutorials?|case\s+study|അസൈൻമെന്റ്${T}|അസൈന്മെന്റ്${T}|ഹോംവർക്ക്${T}`,
  submit: String.raw`submi(?:t|ssion|tted)|hand\s?in|samarppi\w*|സമർപ്പി${T}`,
  deadline: String.raw`deadline|last\s+date|due\s+(?:date|on|by|tomorrow)|അവസാന\s+തീയതി|അവസാന\s+തിയതി|ഡെഡ്ലൈൻ`,
  lab: String.raw`labs?|laboratory|experiment|ലാബ്${T}`,
  record: String.raw`observation\s+book|റെക്കോർഡ്${T}|റെക്കോഡ്${T}`,
  viva: String.raw`viva(?:\s+voce)?|oral\s+exam\w*|വൈവ${T}`,
  holiday: String.raw`holidays?|avadhi|no\s+(?:classes?|class)|off\s+day|classes?\s+(?:are\s+)?(?:suspended|off)|leave\s+(?:is\s+)?declared|അവധി${T}`,
  change: String.raw`cancell?ed|postponed|rescheduled|preponed?|maatti\w*|mattiv\w*|nirthi\w*|മാറ്റി${T}|റദ്ദ്${T}|റദ്ദാക്കി${T}|നീട്ടി${T}`,
  timetable: String.raw`(?<!exam\s)time\s?table|(?<!പരീക്ഷ[\p{L}\p{M}]*\s)ടൈം\s?ടേബി(?:ൾ|ള്‍)|(?<!പരീക്ഷ[\p{L}\p{M}]*\s)ടൈംടേബിൾ|extra\s+class|adjustment|class\s+timings?`,
  fee: String.raw`fees?|payment|challan|scholarship|dues|ഫീസ്${T}`,
  registration: String.raw`regist\w*|enrol\w*|hall\s+tickets?|form\s+(?:fill|submission)|reg\.?\s+open|രജിസ്റ്റർ${T}|രജിസ്ട്രേഷൻ${T}|ഹാൾ\s?ടിക്കറ്റ്${T}`,
  notice: String.raw`notice|circular|announcement|important|urgent|attention|compulsory|mandatory|must\s+(?:attend|bring|submit)|അറിയിപ്പ്${T}|നിർബന്ധം${T}`,
  results: String.raw`results?|re-?valuation|marks|attendance|syllabus|portion|module\s+\d|question\s+paper|qp|ഫലം${T}|മാർക്ക്${T}|സിലബസ്${T}`,
  logistics: String.raw`venue|reporting\s+time|bring|dress\s+code|id\s+card|reach\s+by`,
  event: String.raw`workshop|webinar|guest\s+lecture|fest|hackathon|placement\s+drive|orientation|pta|competition|contest|induction|symposium|cultural|sports\s+day|celebration|വർക്ക്ഷോപ്പ്${T}`,
} as const;
export type Term = keyof typeof TERMS;

/** Words that are a hint in a chat but too common to name a kind on their own. */
export const LOOSE_FOR_FILTER: Partial<Record<Term, string>> = {
  deadline: String.raw`before\s\d`,
  record: String.raw`records?|manuals?`,
  viva: String.raw`seminar|presentation|project\s+review|സെമിനാർ${T}`,
  timetable: String.raw`schedule|period|substitut\w*`,
  fee: String.raw`fine|pay\s+before|due\s+amount`,
};

/** Words that pick a kind once a card is being made, but would over-trigger the chat filter. */
export const LOOSE_FOR_KIND: Partial<Record<Term, string>> = {
  series: String.raw`tests?|ടെസ്റ്റ്${T}`,
  change: String.raw`shifted|swapped`,
  fee: String.raw`pay(?:ing|able)?`,
  registration: String.raw`applications?|apply`,
  timetable: String.raw`substitute`,
  event: String.raw`seminar|talk|meeting|മീറ്റിംഗ്${T}|സെമിനാർ${T}`,
};

const join = (names: Term[], loose: Partial<Record<Term, string>>) =>
  names.flatMap((n) => [TERMS[n], loose[n]]).filter(Boolean).join('|');

/** Matcher for the chat filter: shared words plus the filter's looser ones. */
export const filterRe = (...names: Term[]) => uniRe(String.raw`\b(?:${join(names, LOOSE_FOR_FILTER)})\b`, 'i');
/** Matcher for the kind rules: shared words plus the kind's looser ones. */
export const kindRe = (...names: Term[]) => uniRe(String.raw`\b(?:${join(names, LOOSE_FOR_KIND)})\b`, 'i');

/** What the filter reports for each hit, and which concepts count toward it. */
export const FILTER_LABELS: [string, Term[]][] = [
  ['exam', ['exam']],
  ['internal or series test', ['series']],
  ['assignment', ['assignment']],
  ['submission', ['submit']],
  ['deadline', ['deadline']],
  ['lab', ['lab']],
  ['record', ['record']],
  ['viva or review', ['viva']],
  ['holiday or change', ['holiday', 'change']],
  ['timetable', ['timetable']],
  ['fee', ['fee']],
  ['registration', ['registration']],
  ['notice wording', ['notice']],
  ['results or syllabus', ['results']],
  ['logistics', ['logistics']],
  ['event', ['event']],
];

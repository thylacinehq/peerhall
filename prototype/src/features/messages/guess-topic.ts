/** One module a request can be about, with the words that point at it. */
export interface TopicOption {
  id: string;
  /** Subject code, "DAA". */
  code: string;
  /** "Module 3", or the module's own name when it has no number. */
  module: string;
  name: string;
  topics: string[];
}
export interface TopicGuess {
  id: string;
  /** The syllabus topic the message names, when one fits. */
  topic?: string;
  score: number;
}

// Words students use in any question. They sit in topic names too ("worked examples", "method"), so they prove nothing.
const COMMON = new Set('an as at be by do he hi if in is it me my no of ok on or so to up us we about after also and answer any are ask because between both can case could difference does doubt each example examples exam explain find first for from get give have help here how into its just know like main make method methods module more most need next not notes one only other please problem problems question questions same should show some step steps stuck than that the their them then there these they this time topic two type types understand use used using very was what when where which while who why will with work works would you your'.split(' '));

export const topicWords = (s: string): string[] => [
  ...new Set(s.normalize('NFC').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length >= 2 && !COMMON.has(w))),
];
/** "heaps" fits "heap"; short words have to match exactly. */
const fits = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && Math.abs(a.length - b.length) <= 3 && (a.startsWith(b) || b.startsWith(a)));

/**
 * What a message is about, read from the syllabus's own topic names. No AI and nothing leaves the device. A word found
 * in few modules counts for more than one found in many. Best first, at most `max`; empty when nothing fits.
 */
export function guessTopics(text: string, options: TopicOption[], max = 3): TopicGuess[] {
  const said = topicWords(text);
  if (said.length === 0) return [];
  const docs = options.map((o) => ({ o, words: topicWords([o.code, o.name, ...o.topics].join(' ')) }));
  const weight = new Map(said.map((w) => {
    const n = docs.filter((d) => d.words.some((x) => fits(w, x))).length;
    return [w, n ? Math.log(1 + docs.length / n) : 0] as const;
  }));
  const score = (words: string[]) => said.reduce((sum, w) => sum + (words.some((x) => fits(w, x)) ? weight.get(w)! : 0), 0);
  return docs
    .map(({ o, words }) => {
      const best = o.topics
        .map((t) => {
          const w = topicWords(t);
          const whole = w.length > 0 && w.every((x) => said.some((y) => fits(y, x)));
          return { t, s: score(w) * (whole ? 2 : 1), whole };
        })
        .sort((a, b) => b.s - a.s)[0];
      // A topic named in full beats stray words shared with another module.
      return { id: o.id, topic: best && best.s > 0 ? best.t : undefined, score: score(words) + (best?.whole ? best.s / 2 : 0) };
    })
    .filter((g) => g.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max);
}

/** Sure enough to fill in for the student: clearly ahead of the next one. Otherwise they choose between them. */
export const clearGuess = (g: TopicGuess[]): TopicGuess | undefined => (g[0] && (!g[1] || g[0].score >= g[1].score * 1.25) ? g[0] : undefined);

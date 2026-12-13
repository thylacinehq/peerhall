/**
 * Is this page's text layer readable? Legacy-font Malayalam PDFs (ML-TT, Revathi and friends) carry plenty of
 * text, but it is the font's private mapping: Latin-1 symbols, private-use code points, replacement glyphs.
 * A length check alone calls those pages "has text". The ratio below is the share of non-space characters that
 * look like that kind of junk, plus characters inside implausibly long "words".
 *
 * Start values (GARBAGE_AT, MIN_JUDGED, LONG_WORD) are guesses pending the founder's 30 real PDFs.
 */

/** A page whose junk share is at least this is "text unreadable". */
export const GARBAGE_AT = 0.25;
/** Fewer non-space characters than this and there is nothing to judge (the scanned-page check handles it). */
export const MIN_JUDGED = 12;
/** A run of letters longer than this is not a word. */
export const LONG_WORD = 30;

// Scripts a Kerala student's notes plausibly use: Latin, Greek (maths), Malayalam, and the other Indian scripts.
const EXPECTED_LETTER = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Malayalam}\p{Script=Devanagari}\p{Script=Tamil}\p{Script=Kannada}\p{Script=Telugu}\p{Script=Common}\p{Script=Inherited}]/u;
// Latin-1 letters and symbols that real English and French-flavoured notes use. Everything else in U+0080-U+00FF
// is what a legacy font maps its Malayalam glyphs onto.
const PLAUSIBLE_LATIN1 = new Set('éèêëàâäçüöñïôûùíóúáÉ²³°±×÷µ©®«»·¼½¾§¶¡¿'.split(''));

export interface Garbage {
  /** Non-space characters looked at. */
  judged: number;
  ratio: number;
  /** How many were private-use, replacement, control, odd Latin-1, or outside the expected scripts. */
  bad: number;
  inLongWords: number;
}

export function garbage(text: string): Garbage {
  let judged = 0;
  let bad = 0;
  let inLong = 0;
  let run = 0;
  const endRun = () => {
    if (run > LONG_WORD) inLong += run;
    run = 0;
  };
  for (const ch of text) {
    if (/\s/u.test(ch)) {
      endRun();
      continue;
    }
    judged++;
    const cp = ch.codePointAt(0) as number;
    const isPua = (cp >= 0xe000 && cp <= 0xf8ff) || cp >= 0xf0000;
    const isReplacement = cp === 0xfffd;
    const isControl = cp < 0x20 || (cp >= 0x7f && cp < 0xa0);
    const oddLatin1 = cp >= 0xa0 && cp <= 0xff && /\p{L}|\p{S}/u.test(ch) && !PLAUSIBLE_LATIN1.has(ch);
    const foreign = /\p{L}/u.test(ch) && !EXPECTED_LETTER.test(ch);
    if (isPua || isReplacement || isControl || oddLatin1 || foreign) bad++;
    if (/[\p{L}\p{M}]/u.test(ch)) run++;
    else endRun();
  }
  endRun();
  // A long run of letters is only counted once: chars already bad are not counted twice.
  const total = Math.min(judged, bad + inLong);
  return { judged, ratio: judged ? total / judged : 0, bad, inLongWords: inLong };
}

export const garbageRatio = (text: string) => garbage(text).ratio;

/** True when the page has enough text to judge and a junk share at or above GARBAGE_AT. */
export function isUnreadable(text: string): boolean {
  const g = garbage(text);
  return g.judged >= MIN_JUDGED && g.ratio >= GARBAGE_AT;
}

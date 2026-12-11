// Page-text rules shared by the browser and the Node scripts.

/** A page with fewer characters than this has no usable text layer (photo or scan). */
export const MIN_TEXT_CHARS = 20;

export function cleanText(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    // The demo footer sits on every generated page; it would match every query.
    .replace(/Peerhall demo sample\.[^.]*\./g, '')
    .trim();
}

export const needsVision = (text: string) => text.length < MIN_TEXT_CHARS;

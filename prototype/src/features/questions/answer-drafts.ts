import { ANSWER_DRAFTS_KEY } from '../../data/signout-clear';

// Unsent answers, by question id, shared by Home and the question's own page. Session only, and cleared on sign-out so
// the next person in this tab never sees them.
export const readDrafts = (): Record<string, string> => {
  try {
    return JSON.parse(sessionStorage.getItem(ANSWER_DRAFTS_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
};

/** Keeps one draft; an empty text forgets it. Returns what is kept now. */
export function keepDraft(id: string, text: string): Record<string, string> {
  const next = { ...readDrafts(), [id]: text };
  if (!text) delete next[id];
  try {
    sessionStorage.setItem(ANSWER_DRAFTS_KEY, JSON.stringify(next));
  } catch {
    /* private mode: the draft lives only while the composer is open */
  }
  return next;
}

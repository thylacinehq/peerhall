import { CHAT_DRAFT_PREFIX } from '../../data/signout-clear';

/**
 * Unsent text, kept per chat on this device so a half-typed question survives being pulled away.
 * The key starts with `peerhall-`, so "Delete my account" wipes it; signing out clears it too (shared laptops).
 */
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const local = (): Store | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** Fired on window when a draft changes, so the inbox beside the thread can show "Draft: ..." at once. */
export const DRAFT_EVENT = 'peerhall-draft';

export const draftKey = (chatId: string) => `${CHAT_DRAFT_PREFIX}${chatId}`;

export function readDraft(chatId: string, st: Store | null = local()): string {
  try {
    return st?.getItem(draftKey(chatId)) ?? '';
  } catch {
    return '';
  }
}

/** Empty or whitespace-only text removes the draft. */
export function writeDraft(chatId: string, text: string, st: Store | null = local()): void {
  try {
    if (text.trim()) st?.setItem(draftKey(chatId), text);
    else st?.removeItem(draftKey(chatId));
  } catch {
    /* blocked storage: the draft just does not survive */
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') window.dispatchEvent(new Event(DRAFT_EVENT));
}

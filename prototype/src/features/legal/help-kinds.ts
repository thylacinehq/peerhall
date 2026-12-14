// What a Help message can be about. Kept apart from the page so the preselect can be tested without a DOM.

export const KINDS = [
  { id: 'other', label: 'Something is broken or confusing' },
  { id: 'account', label: 'My account or sign-in' },
  { id: 'privacy', label: 'My data or privacy' },
  { id: 'content', label: 'Content or a person that should not be here' },
] as const;
export type Kind = (typeof KINDS)[number]['id'];

/** `?about=account` from the Account row or a failed delete: start on that kind. Anything unknown starts on "other". */
export const kindFrom = (about: string | null): Kind => KINDS.find((k) => k.id === about)?.id ?? 'other';

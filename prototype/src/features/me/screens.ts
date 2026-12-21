// Its own module, so the sidebar (first load) takes this list and nothing else from Me.

/**
 * The screens under /me, in the order the Me page lists them (phone-settings pattern: one row, one screen). Moderation
 * is not here: it is a row for staff only, and it opens the console at /mod.
 */
export const ME_SCREENS = [
  { id: 'people', label: 'People', icon: 'people' },
  { id: 'settings', label: 'Settings', icon: 'menu' },
  { id: 'data', label: 'Your data', icon: 'storage' },
  { id: 'help', label: 'Help and reports', icon: 'alert' },
  { id: 'account', label: 'Account', icon: 'lock' },
] as const;
export type MeScreenId = (typeof ME_SCREENS)[number]['id'];

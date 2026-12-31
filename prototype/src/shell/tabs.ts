import type { TabId } from '../data/reveal';

/** A whole path segment, so /me does not claim /messages. */
export const under = (path: string, to: string) => path === to || path.startsWith(`${to}/`);

/**
 * Which phone tab a path belongs to, so that tab shows as active and never hides while the student is on it.
 * Messages, Help, the legal pages and reports live under the Notebook tab: without this a phone had no tab lit there and no way back.
 */
export function tabOf(path: string): TabId | undefined {
  if (under(path, '/today')) return 'today';
  if (under(path, '/notes')) return 'notes';
  if (under(path, '/search')) return 'search';
  if (under(path, '/classroom')) return 'classroom';
  if (under(path, '/me') || under(path, '/messages') || under(path, '/help') || under(path, '/terms') || under(path, '/privacy') || under(path, '/takedown')) return 'me';
  return undefined;
}

/** Inside an open chat the composer owns the bottom edge, so the phone tab bar steps aside. */
export const inChatThread = (path: string) => /^\/messages\/(?!requests(?:\/|$))[^/]+\/?$/.test(path);

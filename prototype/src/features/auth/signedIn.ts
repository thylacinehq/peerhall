import { createContext } from 'react';

/**
 * False on the pages a signed-out visitor may open (terms, privacy, report forms) on the real build. The app's side
 * rail and tabs show a class and its subjects, so they must not appear around those pages for someone who has none.
 * True everywhere else, and always in the demo.
 */
export const SignedInContext = createContext(true);

/** Pages anyone may open without an account: the legal pages, the takedown form (a rights holder has no account) and the states gallery. */
const OPEN = ['/terms', '/privacy', '/help', '/takedown', '/takedown/log', '/dev/states'];
export const isOpenPage = (pathname: string) => OPEN.includes(pathname);

/** The sign-in page comes down (paper.ts puts it up): the app, or a page anyone may read, is on screen. */
export function clearPaper() {
  for (const id of ['ph-paper', 'ph-first']) document.getElementById(id)?.remove();
  delete document.documentElement.dataset.paper;
}

/** True when signing in ends on Home (also from an invite link), so the sign-in page has a card there to become. */
export const goesHome = (pathname: string) => ['/', '/today', '/welcome'].includes(pathname) || pathname.startsWith('/j/');

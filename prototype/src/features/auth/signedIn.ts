import { createContext } from 'react';

/**
 * False on the pages a signed-out visitor may open (terms, privacy, report forms) on the real build. The app's side
 * rail and tabs show a class and its subjects, so they must not appear around those pages for someone who has none.
 * True everywhere else, and always in the demo.
 */
export const SignedInContext = createContext(true);

import { useSyncExternalStore } from 'react';

const WIDE = '(min-width: 1024px)';

/** True where the list and the chat sit side by side (Tailwind's lg). */
export const usePeopleWide = () =>
  useSyncExternalStore(
    (on) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener('change', on);
      return () => m.removeEventListener('change', on);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );

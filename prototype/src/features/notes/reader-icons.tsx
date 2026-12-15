import type { SVGProps } from 'react';

/**
 * The reader's own icons, same 24 px grid and 1.6 stroke as ui/Icon. They live here, not in Icon, so the
 * entry chunk (which has no budget left) does not carry them.
 */
const paths = {
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  rotate: 'M19 12a7 7 0 1 1-2.1-5M19 4.5v4h-4',
  present: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  exit: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  grid: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  stack: 'M7 3.5h10v7H7zM7 13.5h10v7H7z',
  single: 'M7 3.5h10v17H7z',
  note: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5M12 8v.1',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  down: 'M6 9l6 6 6-6',
  chevron: 'M9 6l6 6-6 6',
  find: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20',
  close: 'M6 6l12 12M18 6 6 18',
  fitPage: 'M7 3.5h10v17H7zM12 7.5v9M10 9.5l2-2 2 2M10 14.5l2 2 2-2',
  fitWidth: 'M3.5 5v14M20.5 5v14M7 12h10M9 10l-2 2 2 2M15 10l2 2-2 2',
  explain: 'M4 20l3.5-.8L18 8.7a2 2 0 0 0-2.8-2.8L4.8 16.5zM14 7l3 3M13 20h7',
  lasso: 'M12.5 4.5c4.4 0 7.5 2.2 7.5 4.9s-3.4 4.9-7.6 4.9c-4.2 0-7.4-2.1-7.4-4.8 0-1.9 1.6-3.5 4.1-4.3M7.6 13.2c-.9 1.2-.6 2.9 1 3.3 1.3.3 1.6 1.6.6 3.5',
} as const;

export type ReaderIcon = keyof typeof paths;

export function RIcon({ name, size = 18, ...rest }: { name: ReaderIcon; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d={paths[name]} />
    </svg>
  );
}

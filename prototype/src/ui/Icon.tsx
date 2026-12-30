import type { SVGProps } from 'react';

/** Small stroke icon set (24px grid, 1.6 stroke). Drawn here so no icon library is needed. */
const paths = {
  home: 'M3.5 10.5 12 4l8.5 6.5V20a1 1 0 0 1-1 1H15v-6h-6v6H4.5a1 1 0 0 1-1-1z',
  hash: 'M9 3.5 7 20.5M17 3.5l-2 17M4 9h17M3 15h17',
  lock: 'M6.5 11h11a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1V12a1 1 0 0 1 1-1zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  library: 'M4.5 4h3v16h-3zM9.5 4h3v16h-3zM14.6 4.6l2.9-.8 4 15.4-2.9.8z',
  ask: 'M4 5.5h16v10H9l-5 4zM9 9.5h6M9 12h3.5',
  explore: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM15.5 8.5l-2 5-5 2 2-5z',
  menu: 'M4 7h16M4 12h16M4 17h10',
  close: 'M6 6l12 12M18 6 6 18',
  send: 'M4.5 12h11M11 6.5l5.5 5.5-5.5 5.5',
  chevron: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  clip: 'M15.5 7.5 8.3 14.7a2 2 0 1 0 2.8 2.8l7.4-7.4a4 4 0 1 0-5.7-5.7L5.5 11.7',
  file: 'M7 3.5h7l4.5 4.5v12.5H7zM14 3.5V8h4.5',
  thread: 'M5 6.5h14M5 11h9M5 15.5h5M14 15l3 3 3-3',
  at: 'M16 12a4 4 0 1 1-1.2-2.9M16 9v4.5a2 2 0 0 0 4 0V12a8 8 0 1 0-3.2 6.4',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20a6 6 0 0 1 12 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18.5 20a6 6 0 0 0-2.5-4.9',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  share: 'M12 4v11M7.5 8.5 12 4l4.5 4.5M5 14v5.5h14V14',
  practice: 'M5 4.5h14v15H5zM8.5 9h7M8.5 12.5h7M8.5 16h4',
  me: 'M12 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5zM5 20.5a7 7 0 0 1 14 0',
  classroom: 'M3.5 9 12 4.5 20.5 9 12 13.5zM7 11v4.5c1.5 1.6 3.2 2.4 5 2.4s3.5-.8 5-2.4V11M20.5 9v5',
  arrow: 'M5 12h13M13 6.5l5.5 5.5-5.5 5.5',
  search: 'M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM16 16l4 4',
  alert: 'M12 4 21 19.5H3zM12 10v4.5M12 17.2v.1',
  offline: 'M3.5 9.5a13 13 0 0 1 17 0M6.5 13a8.5 8.5 0 0 1 11 0M9.5 16.5a4 4 0 0 1 5 0M12 20v.1M4 4l16 16',
  box: 'M4 8.5 12 4l8 4.5v7L12 20l-8-4.5zM4 8.5l8 4.5 8-4.5M12 13v7',
  bookmark: 'M7 4h10v16.5l-5-3.6-5 3.6z',
  storage: 'M5 6.5c0-1.4 3.1-2.5 7-2.5s7 1.1 7 2.5-3.1 2.5-7 2.5-7-1.1-7-2.5zM5 6.5v11c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-11M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 18, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d={paths[name]} />
    </svg>
  );
}

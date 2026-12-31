import type { ReactNode } from 'react';

/**
 * A single column on the page. While the sign-in page is up (signin.css), it takes that page's frame: words on the
 * left, the notebook page beside them. `left` keeps text left-aligned for forms and cards.
 */
export function Centered({ children, left = false }: { children: ReactNode; left?: boolean }) {
  return (
    <main className="centered grid min-h-[calc(100dvh/var(--zoom))] place-items-center bg-paper px-4 py-10 text-ink">
      <div className={`${left ? 'w-full max-w-[26rem] text-left' : 'w-full max-w-[26rem] text-center'}`}>{children}</div>
    </main>
  );
}

export const field =
  'h-11 w-full rounded-full border border-rule bg-paper px-4 text-[14px] outline-none placeholder:text-[var(--ph)] focus:border-verdigris';

/** Said once on every screen that asks for a sign-in. */
export const NO_PORTAL = 'We never ask for your college portal password.';

export function Wordmark() {
  return <p className="wordmark text-[20px] font-bold leading-none tracking-[-0.045em]">peerhall</p>;
}

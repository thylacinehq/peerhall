import type { ReactNode } from 'react';

/** A single column on the page. `left` keeps text left-aligned for forms and cards. */
export function Centered({ children, left = false }: { children: ReactNode; left?: boolean }) {
  return (
    <main className="grid min-h-[calc(100dvh/var(--zoom))] place-items-center bg-paper px-4 py-10 text-ink">
      <div className={`${left ? 'w-full max-w-[26rem] text-left' : 'w-full max-w-[26rem] text-center'}`}>{children}</div>
    </main>
  );
}

export const field =
  'h-11 w-full rounded-full border border-rule bg-paper px-4 text-[14px] outline-none placeholder:text-[var(--ph)] focus:border-verdigris';

/** Said once on every screen that asks for a sign-in. */
export const NO_PORTAL = 'We never ask for your college portal password.';

export function Wordmark() {
  return <p className="font-mono text-[13px] font-medium tracking-[0.04em] text-ink-2">PEERHALL</p>;
}

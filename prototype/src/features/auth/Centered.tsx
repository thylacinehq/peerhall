import type { ReactNode } from 'react';

export function Centered({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-paper px-4 py-10 text-ink">
      <div className="w-full max-w-[24rem] text-center">{children}</div>
    </main>
  );
}

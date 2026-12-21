import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../ui/Icon';

/** One row of a Me screen: what it does on the left, the control on the right. Wraps under on a narrow phone. */
export function AccountRow({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 py-4">
      <div className="min-w-0 max-w-read flex-1 basis-[16rem]">
        <p className="text-[14px] font-semibold">{title}</p>
        {body && <p className="text-[12.5px] leading-snug text-ink-2">{body}</p>}
      </div>
      {children}
    </li>
  );
}

/** A screen under /me: the way back (phone; the laptop has the sidebar), its title, and its rows. */
export function MeScreenFrame({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    // relative: the sr-only error placeholders are absolute and would otherwise stretch the whole document.
    <div className="relative mx-auto w-full max-w-[1180px] px-4 pb-14 pt-5 lg:px-7 lg:pt-7">
      <Link to="/me" className="btn btn-tertiary -ml-2 mb-1 lg:hidden">
        <Icon name="chevron" size={16} className="rotate-180" /> Notebook
      </Link>
      <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
      {sub && <p className="mt-0.5 text-[12.5px] text-ink-3">{sub}</p>}
      <div className="mt-5">{children}</div>
    </div>
  );
}

/** What this browser holds for Peerhall, or null while unknown or where the browser will not say. */
export function useStorageUsed(): number | null {
  const [used, setUsed] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    void navigator.storage?.estimate?.().then(
      (e) => live && typeof e.usage === 'number' && setUsed(e.usage),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return used;
}

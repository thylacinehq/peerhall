import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import clsx from 'clsx';
import { Link } from 'react-router';
import { institutionsById, peopleById } from '../../data/store';
import { ME } from '../../data/seed';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';
import { Icon } from '../../ui/Icon';
import { Switch } from '../../ui/Switch';
import '../../ui/frame.css';
import './me.css';

/** The lead card of a page: Home's hero. Shared words, so every You page starts at the same height. */
export const HERO = 'hero me-hero rounded-tile border border-rule bg-sheet p-5 lg:p-8';

const WIDE = '(min-width: 1024px)';
/** Tailwind's lg, where MeSide lists the pages and the phone's rows are not shown. */
export function useWide() {
  return useSyncExternalStore(
    (on) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener('change', on);
      return () => m.removeEventListener('change', on);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

/** Whose page this is. A real class gives only what the server said; the demo has its own student. */
export function whoIs(myName: string): { name: string; college: string; short: string; group: string } {
  const typed = myName.trim();
  if (REAL) return { name: typed, college: realClass.college, short: realClass.college, group: realClass.label };
  const p = peopleById.get(ME);
  const at = institutionsById.get(p?.institutionId ?? '');
  return { name: typed || p?.name || '', college: at?.name ?? '', short: at?.short ?? '', group: p?.cohort ?? '' };
}

/** A screen under /me. The phone has the way back and the title; on a laptop MeSide says where you are, so only a screen reader gets the title. */
export function MeScreenFrame({ title, back = true, children }: { title: string; back?: boolean; children: ReactNode }) {
  return (
    // relative: the sr-only error placeholders are absolute and would otherwise stretch the whole document.
    <div className="relative w-full px-4 pb-14 pt-5 lg:p-[var(--gut)]">
      {back && (
        <Link to="/me" className="btn btn-tertiary -ml-2 mb-1 lg:hidden">
          <Icon name="chevron" size={16} className="rotate-180" /> Notebook
        </Link>
      )}
      <h1 className="me-h1 text-[26px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
      <div className="me-stack">{children}</div>
    </div>
  );
}

/** The quiet line at the top of a lead card: what it is on the left, one fact on the right. */
export function HeroLine({ left, then, right, className }: { left: string; then: string; right?: string; className?: string }) {
  return (
    <div className={clsx('me-line text-[14px] text-ink-2', className)}>
      <p>{left} <span aria-hidden="true" className="text-ink-3">/</span> {then}</p>
      {right && <p>{right}</p>}
    </div>
  );
}

/** Two parts in one card on a laptop, two cards on a phone. */
export function Two({ testId, children }: { testId?: string; children: ReactNode }) {
  return <div className="me-two" data-testid={testId}>{children}</div>;
}

export function Part({ id, title, action, children }: { id?: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-label={title} className="me-part scroll-mt-5">
      <div className="me-part-top">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** One switch: beside its label, with what on and off do. The line that is true now is the strong one. */
export function SwitchRow({ id, title, body, on, whenOn, whenOff, onChange, disabled, why, children }: {
  id: string; title: string; body: string; on: boolean; whenOn: string; whenOff: string; onChange: (next: boolean) => void; disabled?: boolean; why?: string; children?: ReactNode;
}) {
  return (
    <div className="me-switch">
      <Switch on={on} onChange={onChange} labelledBy={id} disabled={disabled} title={why} />
      <div className="min-w-0">
        <p id={id} className="text-[14.5px] font-semibold">{title}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-ink-2">{body}</p>
        {children}
      </div>
      <dl className="me-effect">
        <dt>On</dt>
        <dd data-now={on || undefined}>{whenOn}</dd>
        <dt>Off</dt>
        <dd data-now={!on || undefined}>{whenOff}</dd>
      </dl>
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

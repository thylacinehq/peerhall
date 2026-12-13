import clsx from 'clsx';
import { REAL } from '../../data/mode';
import type { Circle } from '../../data/seed-notes';
import { CIRCLE_LABEL, useSearchState } from './state';

/** Laptop sidebar for search: what each circle means. */
export function SearchSidebar() {
  const { circle } = useSearchState();
  const rows: { c: Circle; what: string }[] = [
    { c: 'class', what: REAL ? 'Files, answers and messages from your class.' : 'Files, answers and messages from S5 CSE B and its teachers.' },
    { c: 'college', what: REAL ? 'Adds the rest of your college: notices and old series papers.' : 'Adds the rest of Periyar College: notices and old series papers.' },
    { c: 'ktu', what: 'Adds what other KTU colleges chose to share: notes, papers, answers.' },
  ];
  return (
    <aside className="flex h-full w-[272px] shrink-0 flex-col border-r border-rule bg-sunk">
      <header className="border-b border-rule px-4 pb-3 pt-4">
        <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.01em]">Search</h2>
        <p className="mt-0.5 text-[12px] text-ink-3">Every page, past question and answer</p>
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto px-4 pb-6 pt-4">
        {rows.map((r) => (
          <div key={r.c} className={clsx('rounded-[14px] border p-3', r.c === circle ? 'border-ink-2 bg-paper' : 'border-rule')}>
            <p className="text-[13px] font-semibold">{CIRCLE_LABEL[r.c]}</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-ink-2">{r.what}</p>
          </div>
        ))}
        <p className="pt-1 text-[12px] leading-snug text-ink-3">
          Private groups and direct messages never show up in search. Press <kbd className="rounded border border-rule px-1 font-mono text-[11px]">/</kbd> anywhere to search.
        </p>
      </div>
    </aside>
  );
}

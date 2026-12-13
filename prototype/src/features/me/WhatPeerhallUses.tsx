import { useEffect } from 'react';
import { api } from '../../data/api';
import { useLegal } from '../../data/legal';
import type { OptionalConsent } from '../../data/legal-rules';

const ROWS: { kind: OptionalConsent; title: string; body: string }[] = [
  {
    kind: 'personalise',
    title: 'Choose notes for me from what I open and practise',
    body: 'Picks the pages that fit your weak modules and your next exam. It is worked out on this device, and only you see it. Off: picks use your class\'s exam date alone.',
  },
  {
    kind: 'class_stats',
    title: 'Let counts from my class include me',
    body: 'Class counts such as "kept by 9" appear only at 5 or more, in a class of 8 or more, and never with names. Off: you are left out of the counts.',
  },
];

/**
 * Two optional consents, both off until chosen. Withdrawing is one tap. Marks, attendance and portal data
 * are never used for either. The choice lives on this device and, when signed in, is also recorded on the account.
 */
export function WhatPeerhallUses() {
  const optional = useLegal((s) => s.optional);
  const set = useLegal((s) => s.setOptional);

  // A signed-in account may have chosen on another device: take the server's answer when it has one.
  useEffect(() => {
    let live = true;
    void api.consent.optional().then(
      (o) => {
        if (!live || !o) return;
        for (const r of ROWS) if (useLegal.getState().optional[r.kind] !== o[r.kind] && o[r.kind]) set(r.kind, true);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [set]);

  return (
    <div className="mt-5 space-y-4 border-t border-rule pt-4">
      <div>
        <h3 className="text-[14px] font-semibold">What Peerhall uses</h3>
        <p className="mt-0.5 max-w-read text-[12.5px] text-ink-2">Your marks, attendance and college portal are never used. These two are off until you switch them on.</p>
      </div>
      {ROWS.map((r) => {
        const on = optional[r.kind];
        return (
          <div key={r.kind} className="flex items-start justify-between gap-4">
            <div className="min-w-0 max-w-read">
              <p id={`opt-${r.kind}`} className="text-[14px] font-semibold">{r.title}</p>
              <p className="text-[12.5px] text-ink-2">{r.body}</p>
            </div>
            <button
              role="switch"
              aria-checked={on}
              aria-labelledby={`opt-${r.kind}`}
              onClick={() => {
                set(r.kind, !on);
                void api.consent.setOptional(r.kind, !on).catch(() => {});
              }}
              className={`hit relative mt-0.5 h-7 w-12 shrink-0 rounded-full border transition-colors ${on ? 'border-verdigris bg-verdigris' : 'border-rule bg-sunk'}`}
            >
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-paper transition-all ${on ? 'left-[26px]' : 'left-0.5'}`} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { api } from '../../data/api';
import { useLegal } from '../../data/legal';
import { COUNT_MIN, K_CLASS, type OptionalConsent } from '../../data/legal-rules';
import { Switch } from '../../ui/Switch';
import { ErrorLine } from '../../ui/Feedback';
import { fromAccount } from './me-logic';

/** How long "Not saved. Try again." stays under a switch the server refused. */
export const NOT_SAVED_MS = 4000;

const ROWS: { kind: OptionalConsent; title: string; body: string }[] = [
  {
    kind: 'personalise',
    title: 'Choose notes for me from what I open and practise',
    body: 'Picks the pages that fit your weak modules and your next exam. It is worked out on this device, and only you see it. Off: picks use your class\'s exam date alone.',
  },
  {
    kind: 'class_stats',
    title: 'Let counts from my class include me',
    body: `A count such as "Kept by 9 in your class" shows only when ${COUNT_MIN} or more people are in it and ${K_CLASS} or more in your class have said yes. It never shows names. Off: you are not counted.`,
  },
];

/**
 * Two optional consents, both off until chosen. Withdrawing is one tap. Marks, attendance and portal data
 * are never used for either. The choice lives on this device and, when signed in, is also recorded on the account.
 */
export function WhatPeerhallUses() {
  const optional = useLegal((s) => s.optional);
  const set = useLegal((s) => s.setOptional);

  // A signed-in account may have chosen on another device: the account's answer wins, on or off. A switch turned
  // off on the phone turns off here too. No row on the account means off, the default every consent starts at.
  const touched = useRef(new Set<OptionalConsent>());
  useEffect(() => {
    let live = true;
    void api.consent.optional().then(
      (o) => {
        if (!live) return;
        for (const [kind, on] of fromAccount(useLegal.getState().optional, o, touched.current)) set(kind, on);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [set]);

  // Optimistic: the switch flips at once. If the account cannot record it, it flips back and says so for 4s.
  const [failed, setFailed] = useState<OptionalConsent | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const flip = (kind: OptionalConsent, next: boolean) => {
    touched.current.add(kind);
    set(kind, next);
    setFailed(null);
    void api.consent.setOptional(kind, next).catch(() => {
      set(kind, !next);
      setFailed(kind);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setFailed(null), NOT_SAVED_MS);
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-[14px] font-semibold">What Peerhall uses</h3>
        <p className="mt-0.5 max-w-read text-[12.5px] text-ink-2">Your marks, attendance and college portal are never used. These two are off until you switch them on.</p>
      </div>
      {ROWS.map((r) => (
        <div key={r.kind}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 max-w-read">
              <p id={`opt-${r.kind}`} className="text-[14px] font-semibold">{r.title}</p>
              <p className="text-[12.5px] text-ink-2">{r.body}</p>
            </div>
            <Switch on={optional[r.kind]} onChange={(next) => flip(r.kind, next)} labelledBy={`opt-${r.kind}`} />
          </div>
          <ErrorLine id={`opt-${r.kind}-err`} message={failed === r.kind ? 'Not saved. Try again.' : null} className="mt-1.5" />
        </div>
      ))}
    </div>
  );
}

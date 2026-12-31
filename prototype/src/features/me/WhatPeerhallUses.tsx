import { useEffect, useRef, useState } from 'react';
import { api } from '../../data/api';
import { useLegal } from '../../data/legal';
import { COUNT_MIN, K_CLASS, type OptionalConsent } from '../../data/legal-rules';
import { Icon } from '../../ui/Icon';
import { ErrorLine } from '../../ui/Feedback';
import { useReveal } from '../reveal/useReveal';
import { SwitchRow } from './MeParts';
import { ShowEverything } from './ShowEverything';
import { fromAccount } from './me-logic';

/** How long "Not saved. Try again." stays under a switch the server refused. */
export const NOT_SAVED_MS = 4000;

const ROWS: { kind: OptionalConsent; title: string; body: string; on: string; off: string }[] = [
  {
    kind: 'personalise',
    title: 'Choose notes for me from what I open and practise',
    body: 'Worked out on this device. Only you see it.',
    on: 'Picks fit your weak modules and your next exam',
    off: "Picks use your class's exam date alone",
  },
  {
    kind: 'class_stats',
    title: 'Let counts from my class include me',
    body: `Shows only when ${COUNT_MIN} or more people are in it and ${K_CLASS} or more in your class have said yes. Never names.`,
    on: 'You can be one of "Kept by 9 in your class"',
    off: 'You are not counted',
  },
];

/**
 * Two optional consents, both off until chosen. Withdrawing is one tap. Marks, attendance and portal data
 * are never used for either. The choice lives on this device and, when signed in, is also recorded on the account.
 */
export function WhatPeerhallUses() {
  const optional = useLegal((s) => s.optional);
  const set = useLegal((s) => s.setOptional);
  const legacy = useReveal((s) => !!s.rec?.legacy);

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
    <section aria-labelledby="uses-h" className="me-card">
      <div className="me-part-top">
        <h2 id="uses-h">What Peerhall uses</h2>
        {/* Show everything is already on for an account from before the calm first week, so this speaks of the two uses. */}
        <span className="text-[13px] text-ink-2">{legacy ? 'The first two are off until you switch them on' : 'Off until you switch them on'}</span>
      </div>
      {ROWS.map((r) => (
        <SwitchRow key={r.kind} id={`opt-${r.kind}`} title={r.title} body={r.body} on={optional[r.kind]} whenOn={r.on} whenOff={r.off} onChange={(next) => flip(r.kind, next)}>
          <ErrorLine id={`opt-${r.kind}-err`} message={failed === r.kind ? 'Not saved. Try again.' : null} className="mt-1.5" />
        </SwitchRow>
      ))}
      <ShowEverything />
      <p className="flex items-center gap-2 border-t border-rule pt-4 text-[13.5px] text-ink-2">
        <Icon name="lock" size={16} className="shrink-0" />
        Your marks, attendance and college portal are never used.
      </p>
    </section>
  );
}

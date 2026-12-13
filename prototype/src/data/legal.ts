import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { CONSENT_VERSION, NO_OPTIONAL, sanitizeLegal, type AgeAnswer, type Consent, type OptionalConsent, type OptionalConsents, type ReasonId, type Takedown } from './legal-rules';

/**
 * Legal state, kept in this browser (localStorage) until there is a backend.
 * Unlike the demo store, this one survives a reload: consent and takedown reports must not vanish.
 */
export const LEGAL_KEY = 'peerhall-legal';

export interface ShareLog {
  id: string;
  name: string;
  /** Licensed CC BY 4.0 for reuse by other colleges. Default false. */
  ccBy: boolean;
  at: string;
}

interface LegalState {
  consent: Consent | null;
  accept: (age: AgeAnswer) => void;
  /** Takes a consent the server already holds (new device). Not persisted differently: it is the same record. */
  adopt: (c: Consent) => void;
  /** True once the server was asked about this person's consent after sign-in (not persisted). The gate waits for it. */
  serverChecked: boolean;
  setServerChecked: (v: boolean) => void;

  takedowns: Takedown[];
  fileTakedown: (t: { target: string; link?: string; reason: ReasonId; details: string; contact: string }) => string;
  /** Prototype only: stands in for the grievance officer moving a report along. */
  advance: (id: string) => void;

  /** Optional consents (personalise, class_stats). Off by default; this copy is what the on-device scoring reads. */
  optional: OptionalConsents;
  setOptional: (kind: OptionalConsent, on: boolean) => void;

  shares: ShareLog[];
  logShare: (name: string, ccBy: boolean) => void;

  /** Clears everything held for this person. Prototype: local data only. */
  wipe: () => void;
}

let seq = 0;

export const useLegal = create<LegalState>()(
  persist(
    (set) => ({
      consent: null,
      accept: (age) => set({ consent: { version: CONSENT_VERSION, acceptedAt: new Date().toISOString(), age } }),

      adopt: (c) => set({ consent: c }),
      serverChecked: false,
      setServerChecked: (v) => set({ serverChecked: v }),

      takedowns: [],
      fileTakedown: (t) => {
        const id = `TD-${Date.now().toString(36).toUpperCase()}${++seq}`;
        set((s) => ({ takedowns: [{ id, ...t, receivedAt: new Date().toISOString() }, ...s.takedowns] }));
        return id;
      },
      advance: (id) =>
        set((s) => ({
          takedowns: s.takedowns.map((t) => {
            if (t.id !== id || t.resolvedAt) return t;
            const now = new Date().toISOString();
            return t.acknowledgedAt ? { ...t, resolvedAt: now } : { ...t, acknowledgedAt: now };
          }),
        })),

      optional: NO_OPTIONAL,
      setOptional: (kind, on) => set((s) => ({ optional: { ...s.optional, [kind]: on } })),

      shares: [],
      logShare: (name, ccBy) => set((s) => ({ shares: [{ id: `sh-${Date.now()}-${++seq}`, name, ccBy, at: new Date().toISOString() }, ...s.shares] })),

      wipe: () => set({ consent: null, takedowns: [], shares: [], optional: NO_OPTIONAL }),
    }),
    {
      name: LEGAL_KEY,
      version: 1,
      merge: (persisted, current) => ({ ...current, ...sanitizeLegal(persisted) }),
      partialize: (s) => ({ consent: s.consent, takedowns: s.takedowns, shares: s.shares, optional: s.optional }),
    },
  ),
);

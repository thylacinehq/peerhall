import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  CONSENT_VERSION, NO_OPTIONAL, hidesAtOnce, laneOf, sanitizeLegal,
  type AgeAnswer, type Consent, type OptionalConsent, type OptionalConsents, type ReasonId, type Removal, type ShareRecord, type Takedown,
} from './legal-rules';

/**
 * Legal state, kept in this browser (localStorage) until there is a backend.
 * Unlike the demo store, this one survives a reload: consent and takedown reports must not vanish.
 */
export const LEGAL_KEY = 'peerhall-legal';

/** One upload and what the student answered ("Who made this?", the circle, the tick). Licensed CC BY when ccBy. */
export type ShareLog = ShareRecord;

interface LegalState {
  consent: Consent | null;
  accept: (age: AgeAnswer) => void;
  /** Takes a consent the server already holds (new device). Not persisted differently: it is the same record. */
  adopt: (c: Consent) => void;
  /** True once the server was asked about this person's consent after sign-in (not persisted). The gate waits for it. */
  serverChecked: boolean;
  setServerChecked: (v: boolean) => void;

  takedowns: Takedown[];
  /**
   * Records a report. Like the server: an urgent report from a signed-in person that names a file hides it at once;
   * a report from the signed-out form (`signedIn: false`) never hides anything by itself.
   */
  fileTakedown: (t: { target: string; link?: string; reason: ReasonId; details: string; contact: string }, opts?: { signedIn?: boolean }) => string;
  /**
   * Prototype only: stands in for the grievance officer moving a report along. A copyright report about a file is
   * hidden first; upholding a report about a file records a removal with the file's hash (`sha256`, when known).
   */
  advance: (id: string, file?: { sha256?: string; title?: string }) => void;
  /** Demo stand-in for public.file_removals: what blocks re-uploads and counts strikes. */
  removals: Removal[];
  /** The uploader objects to a removal (once). */
  object: (removalId: string, text: string) => void;
  /** Prototype only: the 21 days have passed with no court order, and the file comes back. */
  restore: (removalId: string) => void;

  /** Optional consents (personalise, class_stats). Off by default; this copy is what the on-device scoring reads. */
  optional: OptionalConsents;
  setOptional: (kind: OptionalConsent, on: boolean) => void;

  shares: ShareLog[];
  logShare: (name: string, ccBy: boolean, extra?: Pick<ShareLog, 'fileId' | 'origin' | 'share' | 'attested'>) => void;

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
      fileTakedown: (t, opts) => {
        const id = `TD-${Date.now().toString(36).toUpperCase()}${++seq}`;
        const now = new Date().toISOString();
        const hide = hidesAtOnce(t, opts?.signedIn !== false);
        set((s) => ({ takedowns: [{ id, ...t, receivedAt: now, ...(hide ? { hiddenAt: now, acknowledgedAt: now } : {}) }, ...s.takedowns] }));
        return id;
      },
      advance: (id, file) =>
        set((s) => {
          const now = new Date().toISOString();
          const found: Removal[] = [];
          const takedowns = s.takedowns.map((t) => {
            if (t.id !== id || t.resolvedAt) return t;
            if (laneOf(t) !== 'general' && t.link && !t.hiddenAt) return { ...t, hiddenAt: now, acknowledgedAt: t.acknowledgedAt ?? now };
            if (!t.acknowledgedAt) return { ...t, acknowledgedAt: now };
            if (t.link) {
              found.push({
                id: `RM-${Date.now().toString(36).toUpperCase()}${++seq}`,
                fileId: t.link.match(/\/notes\/([^?/]+)/)?.[1],
                title: file?.title ?? t.target,
                lane: laneOf(t),
                removedAt: now,
                ...(file?.sha256 ? { sha256: file.sha256 } : {}),
              });
            }
            return { ...t, resolvedAt: now };
          });
          return { takedowns, removals: [...found, ...s.removals] };
        }),
      removals: [],
      object: (removalId, text) =>
        set((s) => ({
          removals: s.removals.map((r) => (r.id === removalId && !r.objectedAt && !r.restoredAt ? { ...r, objectedAt: new Date().toISOString(), objection: text } : r)),
        })),
      restore: (removalId) =>
        set((s) => ({ removals: s.removals.map((r) => (r.id === removalId && r.objectedAt && !r.restoredAt ? { ...r, restoredAt: new Date().toISOString() } : r)) })),

      optional: NO_OPTIONAL,
      setOptional: (kind, on) => set((s) => ({ optional: { ...s.optional, [kind]: on } })),

      shares: [],
      logShare: (name, ccBy, extra) => set((s) => ({ shares: [{ id: `sh-${Date.now()}-${++seq}`, name, ccBy, at: new Date().toISOString(), ...extra }, ...s.shares] })),

      wipe: () => set({ consent: null, takedowns: [], shares: [], optional: NO_OPTIONAL, removals: [] }),
    }),
    {
      name: LEGAL_KEY,
      version: 1,
      merge: (persisted, current) => ({ ...current, ...sanitizeLegal(persisted) }),
      partialize: (s) => ({ consent: s.consent, takedowns: s.takedowns, shares: s.shares, optional: s.optional, removals: s.removals }),
    },
  ),
);

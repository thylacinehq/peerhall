import { Suspense, lazy } from 'react';
import { auth as authApi } from '../../data/api';
import { useLegal } from '../../data/legal';
import { hasCurrentConsent } from '../../data/legal-rules';

const ConsentGate = lazy(() => import('./ConsentGate').then((m) => ({ default: m.ConsentGate })));

/**
 * The 18+/terms sheet for someone who is already signed in and has no consent on this device or the server (a new
 * device with a cleared browser, say). It always has a way out: "Not now" signs this device out.
 */
export function ConsentWhenNeeded() {
  const consent = useLegal((s) => s.consent);
  // Wait for the server's answer first: a person who accepted on another device must not be asked again.
  const checked = useLegal((s) => s.serverChecked);
  if (hasCurrentConsent(consent) || !checked) return null;
  return (
    <Suspense fallback={null}>
      <ConsentGate force onExit={authApi ? () => void authApi.signOut().catch(() => undefined) : undefined} exitLabel="Not now, sign me out" />
    </Suspense>
  );
}

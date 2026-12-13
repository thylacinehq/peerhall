import { hasCurrentConsent, type AgeAnswer, type Consent } from '../../data/legal-rules';

/**
 * Keeps this device's consent and the server's consent rows in step after sign-in, so the 18+/terms sheet is answered
 * once per person, not once per sign-in:
 *  - the server already has current consent (terms at this version + age_18): adopt it here, never ask again;
 *  - this device has it and the server does not: write the rows (join_class refuses without them);
 *  - neither: the sheet will ask, and accepting is written the same way on the next pass.
 * Returns 'failed' when the server could not be reached; the caller must not block the person on that.
 */
export async function syncConsent(
  api: { current(): Promise<Consent | null>; record(version: string, age: AgeAnswer): Promise<void> },
  local: Consent | null,
  adopt: (c: Consent) => void,
): Promise<'ok' | 'failed'> {
  try {
    const server = await api.current();
    if (hasCurrentConsent(server)) {
      if (!hasCurrentConsent(local)) adopt(server as Consent);
      return 'ok';
    }
    if (hasCurrentConsent(local)) await api.record(local!.version, local!.age);
    return 'ok';
  } catch {
    return 'failed';
  }
}

/** A message a student can act on. A dropped connection surfaces as a bare "Failed to fetch" otherwise. */
export function explain(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) return 'Could not reach the server. Check your connection and try again.';
  return msg || 'Something went wrong. Try again.';
}

// report-public: the pure part, so vitest can run it (supabase/tests/report-public.test.js). No imports.
//
// Input (POST JSON): { name, email, target, reason, details?, link?, turnstileToken? }
//   reason   one of REASON_IDS (the same ids as prototype/src/data/legal-rules.ts REASONS)
//   link     the in-app link the report started from, e.g. /notes/<uuid>?page=3 (optional)
// Output: { status, body } where body is { id } or { error } in plain words.
//
// What it never does: hide anything. A report from someone without an account only sets a deadline for a person to
// look (public.report_public stores channel 'public'; the database's instant hide is for signed-in reports only).

export const REASON_IDS = ['intimate', 'impersonation', 'personal', 'copyright', 'government', 'offensive', 'other'] as const;
const UUID_IN_LINK = /\/notes\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export interface Deps {
  /** public.report_public through the service role. Rejects with { code } from Postgres (54000 = rate limit). */
  insert(a: { key: string; name: string; email: string; target: string; reason: string; fileId: string | null }): Promise<string>;
  /** Cloudflare Turnstile siteverify. Null when no TURNSTILE_SECRET is set: the check is skipped. */
  verifyTurnstile: ((token: string, ip: string) => Promise<boolean>) | null;
  /** SHA-256 hex of a string. */
  sha256(s: string): Promise<string>;
}

export type Reply = { status: number; body: { id: string } | { error: string } };

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const bad = (error: string): Reply => ({ status: 400, body: { error } });

/** The caller's address as the platform passes it: Cloudflare's header first, then the first forwarded-for entry. */
export function callerIp(headers: { get(k: string): string | null }): string {
  return (headers.get('cf-connecting-ip') ?? headers.get('x-forwarded-for')?.split(',')[0] ?? '').trim() || 'unknown';
}

export async function handle(body: unknown, ip: string, deps: Deps, salt = ''): Promise<Reply> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const name = str(b.name);
  const email = str(b.email).toLowerCase();
  const target = str(b.target);
  const reason = str(b.reason);
  const details = str(b.details);
  const link = str(b.link);

  if (!name || name.length > 120) return bad('Tell us your name (up to 120 characters).');
  if (!EMAIL.test(email) || email.length > 254) return bad('Give an email address we can write back to.');
  if (target.length < 3 || target.length > 300) return bad('Say which file or page, in 3 to 300 characters.');
  if (!(REASON_IDS as readonly string[]).includes(reason)) return bad('Pick a reason.');
  if (details.length > 4000) return bad('Keep the details under 4000 characters.');
  if (link.length > 300) return bad('That link is too long.');

  if (deps.verifyTurnstile) {
    const token = str(b.turnstileToken);
    if (!token || !(await deps.verifyTurnstile(token, ip))) return { status: 403, body: { error: 'Please complete the check and send again.' } };
  }

  // The address is never stored: the rate limit keys on a salted hash of it.
  const key = await deps.sha256(`${salt}|${ip}`);
  const fileId = link.match(UUID_IN_LINK)?.[1]?.toLowerCase() ?? null;
  try {
    const id = await deps.insert({ key, name, email, target, reason: `${reason}\n${details}`.trimEnd(), fileId });
    return { status: 200, body: { id } };
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === '54000') return { status: 429, body: { error: 'Too many reports from here just now. Try again in an hour, or write to the grievance officer.' } };
    if (code === '22023') return bad((e as Error).message);
    return { status: 500, body: { error: 'Your report was not saved. Try again in a minute.' } };
  }
}

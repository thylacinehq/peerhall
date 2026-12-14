// report-public: the content report form for people with no account (Deno, Supabase Edge Function, verify_jwt = false).
//
//   POST { name, email, target, reason, details?, link?, turnstileToken? } -> { id }   or { error } in plain words
//
// Stores one row in takedown_requests through public.report_public (service role): channel 'public', no requester id.
// It never hides anything. Limits (in the database): 5 an hour per caller, 200 a day in all.
// The caller's address is hashed with REPORT_KEY_SALT (optional) before it reaches the database, and is not stored.
// Optional Cloudflare Turnstile: set TURNSTILE_SECRET and every request must carry a valid turnstileToken. Leave it
// unset and the check is skipped (the app does not render the Turnstile widget yet; set both together).
// The platform injects SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Not deployed by the app's build: deploy with
//   supabase functions deploy report-public --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';
import { callerIp, handle } from './logic.ts';
import { sha256Hex } from '../_shared/sigv4.ts';

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  if (Number(req.headers.get('content-length') ?? 0) > 16_384) return json(413, { error: 'That report is too long.' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const secret = Deno.env.get('TURNSTILE_SECRET');

  let body: unknown = {};
  try {
    body = await req.json();
  } catch { /* answered as missing fields */ }

  const reply = await handle(body, callerIp(req.headers), {
    async insert(a) {
      const { data, error } = await admin.rpc('report_public', {
        p_key: a.key, p_name: a.name, p_email: a.email, p_target: a.target, p_reason: a.reason, p_file: a.fileId,
      });
      if (error) throw Object.assign(new Error(error.message), { code: error.code });
      return data as string;
    },
    verifyTurnstile: secret
      ? async (token, ip) => {
          const form = new FormData();
          form.set('secret', secret);
          form.set('response', token);
          if (ip !== 'unknown') form.set('remoteip', ip);
          const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
          return res.ok && (await res.json()).success === true;
        }
      : null,
    sha256: sha256Hex,
  }, Deno.env.get('REPORT_KEY_SALT') ?? '');
  return json(reply.status, reply.body);
});

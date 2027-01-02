// explain-page: "Explain this page", the tutor that draws on the PDF page (Deno, Supabase Edge Function, verify_jwt = true).
//
//   POST { check: true }  -> { team, show }  the reader's "show the button?" probe, no model call. show: on staging the
//                                         team, on the main site everyone once the live key is connected
//   POST { fileId, page, items: [{ id: "t0", str, box: [x, y, w, h] }], image?: { mime: "image/jpeg", data },
//          question?, topic?, focus?: { polygon: [{ x, y }], items: ["t3"], text, question } }
//     focus (optional, added with the lasso): one looped part of the page; the answer stays on it
//     -> { state: "ok", explanation, steps, cached }
//      | { state: "ai_off" | "not_team" | "over_cap" | "error" | "busy" }   the reader shows a plain note, never a fake
//                                                                    answer ("busy": rate limited or overloaded, try again)
//      | 403 { error: "demo_only", state: "demo_only", message }    staging with no live key, a file that is not a bundled
//                                                                    demo sample (secret FREE_KEY_REAL_CONTENT=1 lifts it)
//
// The file is read with the CALLER's JWT, so a file they cannot see is a 404 and row-level security decides. The
// service role is used only inside the AI gateway (ledger, caps, cache). Which key answers (the live key on the main
// site; for the team on staging the free key, then the live one) is in logic.ts. Switches: _shared/ai/README.md, "Explain
// this page: two sites, two keys".
import { createClient } from 'npm:@supabase/supabase-js@2';
import { callAI } from '../_shared/ai/index.ts';
import { aiSwitch } from '../_shared/ai/gateway.ts';
import { JOBS } from '../_shared/ai/jobs.ts';
import { rpcTeamCheck } from '../_shared/ai/store.ts';
import { handle, siteOf, type FileRow } from './logic.ts';

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
/** A page JPEG plus 400 text items is well under this. */
const MAX_BODY = 600_000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return json(401, { error: 'not signed in' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { ...opts, global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: who, error: whoErr } = await user.auth.getUser(jwt);
  if (whoErr || !who.user) return json(401, { error: 'not signed in' });

  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > MAX_BODY) return json(413, { error: 'too large' });
  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return json(413, { error: 'too large' });
    body = JSON.parse(raw);
  } catch {
    return json(400, { error: 'json' });
  }

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, opts);
  const isTeam = rpcTeamCheck((fn, args) => admin.rpc(fn, args));
  try {
    const reply = await handle(body, who.user.id, {
      site: siteOf(req.headers.get('origin')),
      liveOn: aiSwitch({ get: (name) => Deno.env.get(name) }, JOBS.explain_page_live.provider).on,
      isTeam,
      async getFile(id) {
        const { data, error } = await user.from('files').select('id, class_id, status, taken_down_at, sha256, share_level').eq('id', id).maybeSingle();
        if (error) throw new Error('file lookup');
        return (data as FileRow | null) ?? null;
      },
      callAI,
      freeKeyRealContent: Deno.env.get('FREE_KEY_REAL_CONTENT') === '1',
    });
    return json(reply.status, reply.body);
  } catch {
    // Error classes only; never the page, the question or the reply.
    console.error('explain-page: failed');
    return json(200, { state: 'error' });
  }
});

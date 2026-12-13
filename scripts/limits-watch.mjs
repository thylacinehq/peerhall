// Daily free-tier usage check. Node 22, no dependencies. Always exits 0; the workflow reads $GITHUB_OUTPUT.
// Env: SB_SECRET (service key, never printed), SB_URL (optional, defaults to the public project URL).
import { appendFileSync, writeFileSync } from 'node:fs';

const SB_URL = (process.env.SB_URL || 'https://hizpyulfrzhnzxitdscl.supabase.co').replace(/\/+$/, '');
const SB_SECRET = process.env.SB_SECRET;
const WARN = 70, URGENT = 90;
const MB = 1024 ** 2, GB = 1024 ** 3;

// Measurable limits. Egress (Supabase free 5 GB/month) is not exposed to SQL: check the dashboard.
const LIMITS = [
  { name: 'Supabase database size', key: 'db_bytes', limit: 500 * MB, fmt: bytes },
  { name: 'Supabase monthly active users', key: 'mau_30d', limit: 50000, fmt: num },
  { name: 'R2 storage (estimate from files)', key: 'r2_bytes', limit: 10 * GB, fmt: bytes },
  { name: 'Resend emails this month (lower bound)', key: 'emails_month', limit: 3000, fmt: num },
  { name: 'Resend emails today (lower bound)', key: 'emails_today', limit: 100, fmt: num },
];

function bytes(n) { return n >= GB ? `${(n / GB).toFixed(2)} GB` : `${(n / MB).toFixed(1)} MB`; }
function num(n) { return n.toLocaleString('en-US'); }

function out(status, maxPct, body) {
  const text = body + '\n';
  writeFileSync('limits-report.md', text, 'utf8');
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `status=${status}\nmax_pct=${maxPct}\n`);
  console.log(text);
}

async function main() {
  if (!SB_SECRET) {
    console.log('limits-watch: SB_SECRET is not set, skipping.');
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'status=skip\nmax_pct=0\n');
    return;
  }
  let rep;
  try {
    const res = await fetch(`${SB_URL}/rest/v1/rpc/usage_report`, {
      method: 'POST',
      headers: { apikey: SB_SECRET, Authorization: `Bearer ${SB_SECRET}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200).replace(SB_SECRET, '***')}`);
    rep = await res.json();
  } catch (e) {
    out('error', 0, `### Usage check failed\n\nCould not call usage_report: ${String(e.message).replace(SB_SECRET, '***')}`);
    return;
  }

  let max = 0;
  const rows = LIMITS.map((m) => {
    const v = rep[m.key];
    if (v == null) return `| ${m.name} | n/a | ${m.fmt(m.limit)} | n/a | unknown |`;
    const pct = (v / m.limit) * 100;
    max = Math.max(max, pct);
    const level = pct >= URGENT ? 'URGENT' : pct >= WARN ? 'warning' : 'ok';
    return `| ${m.name} | ${m.fmt(v)} | ${m.fmt(m.limit)} | ${pct.toFixed(1)}% | ${level} |`;
  });
  const body = [
    `### Free-tier usage (${String(rep.generated_at || new Date().toISOString()).slice(0, 16).replace('T', ' ')} UTC)`,
    '',
    '| Metric | Used | Free limit | % | Level |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
    `Context: ${num(rep.profiles)} profiles, ${num(rep.files)} files, ${num(rep.new_users_30d)} new users in 30 days, ` +
      `${num(rep.client_errors_24h)} client errors in 24h, ${num(rep.rate_events)} rate_events rows.`,
    '',
    'Not measured here: Supabase egress (5 GB/month free), check the dashboard. Thresholds: 70% warning, 90% urgent.',
  ].join('\n');
  out('ok', max.toFixed(1), body);
}

main().catch((e) => { console.log(`limits-watch: unexpected error: ${e.message}`); });

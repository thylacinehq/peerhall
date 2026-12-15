// Test-only stand-ins for what Supabase provides, then the real migrations and seed.
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const U = {
  ana: 'a0000000-0000-4000-8000-0000000000a1', // LIT class A student
  ben: 'a0000000-0000-4000-8000-0000000000a2', // LIT class A rep
  cai: 'a0000000-0000-4000-8000-0000000000a3', // LIT class B student
  dev: 'a0000000-0000-4000-8000-0000000000a4', // NCE class A student
  eli: 'a0000000-0000-4000-8000-0000000000a5', // admin
  gus: 'a0000000-0000-4000-8000-0000000000a6', // other university
};
export const F = (n) => `f0000000-0000-4000-8000-00000000000${n}`;
export const C = (n) => `c0000000-0000-4000-8000-00000000000${n}`;

const STUBS = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role supabase_admin nologin;

-- Supabase's hosted default: new public tables are granted to the API roles. Migrations must undo this.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  email_confirmed_at timestamptz,
  raw_app_meta_data jsonb default '{}'::jsonb,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now(),
  last_sign_in_at timestamptz
);
create table auth.audit_log_entries (
  id uuid primary key default gen_random_uuid(),
  payload json,
  created_at timestamptz default now()
);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (
  id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid
);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
`;

export function migrationFiles() {
  const dir = join(root, 'migrations');
  return readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
    .map((f) => ({ name: f, path: join(dir, f) }));
}

/** pgmq is not available in PGlite; its migration is skipped. */
export const SKIPPED = (name) => /pgmq/.test(name);

export async function makeDb({ seed = true, extensions } = {}) {
  const db = new PGlite(extensions ? { extensions } : undefined);
  await db.exec(STUBS);
  for (const m of migrationFiles()) {
    if (SKIPPED(m.name)) continue;
    await db.exec(readFileSync(m.path, 'utf8'));
  }
  if (seed) await db.exec(readFileSync(join(root, 'seed.sql'), 'utf8'));
  return db;
}

/**
 * Run fn as a signed-in user (uid), an admin, or anon (uid = null), under the real RLS role.
 * opts.admin sets app_metadata.role = admin in the JWT.
 */
export async function as(db, uid, fn, opts = {}) {
  const claims = uid
    ? { sub: uid, role: 'authenticated', app_metadata: opts.admin ? { role: 'admin' } : {} }
    : { role: 'anon' };
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)]);
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
  try {
    return await fn(db);
  } finally {
    await db.exec('reset role');
    await db.exec(`select set_config('request.jwt.claims', '', false)`);
  }
}

export const ids = (res, col = 'id') => res.rows.map((r) => r[col]).sort();

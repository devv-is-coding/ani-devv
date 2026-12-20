/**
 * The migrations in supabase/, for a real Postgres (PGlite, in memory). Supabase's
 * own parts, the `auth` schema and the roles, are the small stand-in below.
 */
import { readdirSync, readFileSync } from "node:fs";

import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const dir = new URL("../../supabase/migrations/", import.meta.url);
export const migrations = readdirSync(dir)
  .sort()
  .map((name) => readFileSync(new URL(name, dir), "utf8"));

export async function emptyProject() {
  const db = await PGlite.create({ extensions: { pg_trgm } });
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create schema extensions;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb not null default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, extensions to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  return db;
}

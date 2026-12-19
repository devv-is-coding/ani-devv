/**
 * The migrations in supabase/, run in a real Postgres (PGlite, in memory).
 * Supabase's own parts, the `auth` schema and the roles, are the small stand-in
 * below. Run with `npm run test:db`.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test, { before } from "node:test";

import { PGlite } from "@electric-sql/pglite";

const dir = new URL("../../supabase/migrations/", import.meta.url);
const migrations = readdirSync(dir)
  .sort()
  .map((name) => readFileSync(new URL(name, dir), "utf8"));

const ANA = "00000000-0000-4000-8000-000000000001";
const BEN = "00000000-0000-4000-8000-000000000002";
const LIST = "10000000-0000-4000-8000-000000000001";
const anime = (id, more = {}) => ({ id, title: `Show ${id}`, ...more });

let db;

async function signUp(id, meta = {}) {
  await db.query("insert into auth.users (id, raw_user_meta_data) values ($1, $2)", [id, meta]);
}

/** Runs as a visitor does: with the role and the user id Supabase would set. */
async function as(userId, work, role = userId ? "authenticated" : "anon") {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? ""]);
    await tx.exec(`set local role ${role}`);
    return work(tx);
  });
}

const save = (userId, changes) =>
  as(userId, async (tx) => {
    const { rows } = await tx.query("select public.save_library($1) as reply", [changes]);
    return rows[0].reply;
  });
const rows = (userId, sql) => as(userId, async (tx) => (await tx.query(sql)).rows);
const entry = (id, version, more = {}) => ({
  anime_id: id,
  version,
  status: "watching",
  favorite: false,
  anime: anime(id),
  ...more,
});

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb not null default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  // The first migration with data in it, as a live project has when the second runs.
  await db.exec(migrations[0]);
  await signUp(ANA, { display_name: "Ana" });
  await signUp(BEN);
  await db.query(
    "insert into public.collections (id, user_id, name, items) values ($1, $2, 'Old list', $3)",
    [LIST, ANA, JSON.stringify([anime(3), anime(1), anime(1), { title: "No id" }])],
  );
  await db.query(
    "insert into public.library_entries (user_id, anime_id, status, anime) values ($1, 900, 'planning', $2)",
    [ANA, anime(900)],
  );
  for (const migration of migrations.slice(1)) await db.exec(migration);
});

test("the second migration keeps collections and gives old records a version", async () => {
  const items = await rows(ANA, "select anime_id from public.collection_items order by added_at");
  assert.deepEqual(items.map((r) => r.anime_id), [3, 1]);
  const [old] = await rows(ANA, "select version from public.library_entries where anime_id = 900");
  assert.ok(Number(old.version) > 0);
});

test("a save based on an old version is refused and the current record comes back", async () => {
  const first = await save(ANA, { entries: [entry(1, 0)] });
  const { version } = first.entries.saved[0];

  const phone = await save(ANA, { entries: [entry(1, version, { favorite: true })] });
  assert.equal(phone.entries.saved.length, 1);

  const laptop = await save(ANA, { entries: [entry(1, version, { status: "dropped" })] });
  assert.equal(laptop.entries.saved.length, 0);
  assert.equal(laptop.entries.stale[0].current.favorite, true);
  assert.equal(laptop.entries.stale[0].current.status, "watching");
});

test("a new record doesn't overwrite one another device added", async () => {
  await save(ANA, { entries: [entry(2, 0, { favorite: true })] });
  const reply = await save(ANA, { entries: [entry(2, 0)] });
  assert.equal(reply.entries.stale[0].current.favorite, true);
});

test("a stale delete is refused, a current one works, and deleting twice is fine", async () => {
  const { version } = (await save(ANA, { entries: [entry(5, 0)] })).entries.saved[0];
  const next = (await save(ANA, { entries: [entry(5, version, { favorite: true })] })).entries.saved[0];
  const stale = await save(ANA, { entries: [{ anime_id: 5, version, removed: true }] });
  assert.equal(stale.entries.stale.length, 1);
  const gone = { entries: [{ anime_id: 5, version: next.version, removed: true }] };
  assert.equal((await save(ANA, gone)).entries.stale.length, 0);
  assert.equal((await save(ANA, gone)).entries.stale.length, 0);
  assert.deepEqual(await rows(ANA, "select 1 from public.library_entries where anime_id = 5"), []);

  // Changing it from a device that still shows it.
  const edit = await save(ANA, { entries: [entry(5, next.version)] });
  assert.equal(edit.entries.stale[0].current, null);

  // Added again: the old version must not match the new record.
  const again = (await save(ANA, { entries: [entry(5, 0)] })).entries.saved[0];
  assert.ok(again.version > next.version);
});

test("progress follows the same rules, and the whole history can be cleared", async () => {
  const step = (version, position) => ({
    anime_id: 1,
    episode: 2,
    version,
    position_seconds: position,
    duration_seconds: 1400,
    completed: false,
    anime: anime(1),
  });
  const { version } = (await save(BEN, { progress: [step(0, 10)] })).progress.saved[0];
  await save(BEN, { progress: [step(version, 600)] });
  const late = await save(BEN, { progress: [step(version, 20)] });
  assert.equal(late.progress.stale[0].current.position_seconds, 600);
  assert.equal(late.progress.stale[0].episode, 2);

  await save(BEN, { clear_progress: true });
  assert.deepEqual(await rows(BEN, "select 1 from public.watch_progress"), []);
});

test("two devices can add different titles to one collection", async () => {
  const id = "20000000-0000-4000-8000-000000000001";
  const item = (n) => ({ collection_id: id, anime_id: n, anime: anime(n) });
  await save(BEN, { collections: [{ id, version: 0, name: "Shared" }], items_added: [item(1)] });
  await save(BEN, { items_added: [item(2)] });
  await save(BEN, { items_added: [item(3), item(3)], items_removed: [item(1)] });
  const items = await rows(BEN, "select anime_id from public.collection_items order by anime_id");
  assert.deepEqual(items.map((r) => r.anime_id), [2, 3]);

  await save(BEN, { collections: [{ id, version: 0, removed: true }] });
  assert.deepEqual(await rows(BEN, "select 1 from public.collection_items"), []);
  const missing = await save(BEN, { items_added: [item(4)] });
  assert.deepEqual(missing.missing_collections, [id]);
});

test("a failed batch saves nothing", async () => {
  await assert.rejects(
    save(BEN, { entries: [entry(70, 0), entry(71, 0, { status: "nonsense" })] }),
    (error) => error.code === "22P02",
  );
  assert.deepEqual(await rows(BEN, "select 1 from public.library_entries where anime_id = 70"), []);
});

test("a clock that runs ahead can't put a record in the future", async () => {
  await save(BEN, { entries: [entry(80, 0, { updated_at: "2999-01-01T00:00:00Z" })] });
  const [row] = await rows(BEN, "select updated_at <= now() as ok from public.library_entries where anime_id = 80");
  assert.equal(row.ok, true);
});

test("at most 500 changes of one kind", async () => {
  const many = Array.from({ length: 501 }, (_, i) => entry(i + 1, 0));
  await assert.rejects(save(BEN, { entries: many }), (error) => error.code === "22023");
});

test("members only see and change their own library", async () => {
  for (const table of ["library_entries", "watch_progress", "collections", "collection_items"]) {
    const seen = await rows(BEN, `select user_id from public.${table}`);
    assert.ok(seen.every((row) => row.user_id === BEN), table);
    const others = await as(BEN, (tx) =>
      tx.query(`delete from public.${table} where user_id = '${ANA}'`),
    );
    assert.equal(others.affectedRows, 0, table);
  }
  const profiles = await rows(BEN, "select id from public.profiles");
  assert.deepEqual(profiles.map((p) => p.id), [BEN]);
});

test("nobody can write into someone else's library or collection", async () => {
  await assert.rejects(
    as(BEN, (tx) =>
      tx.query("insert into public.library_entries (user_id, anime_id, anime) values ($1, 1, '{}')", [ANA]),
    ),
    (error) => error.code === "42501",
  );
  // Through the collection: the row claims to be Ben's, the collection is Ana's.
  await assert.rejects(
    as(BEN, (tx) =>
      tx.query("insert into public.collection_items (collection_id, anime_id, anime) values ($1, 77, '{}')", [LIST]),
    ),
    (error) => error.code === "23503",
  );
  const reply = await save(BEN, {
    items_added: [{ collection_id: LIST, anime_id: 8, anime: anime(8) }],
    collections: [{ id: LIST, version: 0, removed: true }],
  });
  assert.deepEqual(reply.missing_collections, [LIST]);
  assert.equal((await rows(ANA, "select 1 from public.collections")).length, 1);
});

test("guests can't reach libraries, the save function or the version counter", async () => {
  for (const sql of [
    "select * from public.library_entries",
    "select * from public.watch_progress",
    "select * from public.collections",
    "select * from public.collection_items",
    "select * from public.profiles",
    "select public.save_library('{}')",
    "select public.delete_my_account()",
    "select nextval('public.library_version')",
  ]) {
    await assert.rejects(rows(null, sql), (error) => error.code === "42501", sql);
  }
});

test("visitors read enabled streams but not why they are licensed", async () => {
  await db.exec(`
    insert into public.stream_sources
      (anime_id, anime_title, episode, label, kind, url, license_basis, enabled, intro_start, intro_end)
    values
      (1, 'Show', 1, 'Main', 'mp4', 'https://media.example/1.mp4', 'Own production', true, 5, 90),
      (1, 'Show', 2, 'Main', 'mp4', 'https://media.example/2.mp4', 'Own production', false, null, null);
  `);
  const seen = await rows(null, "select episode, intro_end from public.stream_sources");
  assert.deepEqual(seen, [{ episode: 1, intro_end: 90 }]);
  await assert.rejects(
    rows(null, "select license_basis from public.stream_sources"),
    (error) => error.code === "42501",
  );
  await assert.rejects(
    rows(ANA, "update public.stream_sources set enabled = false"),
    (error) => error.code === "42501",
  );
  await assert.rejects(
    db.exec("update public.stream_sources set intro_end = null where episode = 1"),
    (error) => error.code === "23514",
  );
});

test("deleting an account removes everything in it and nothing else", async () => {
  await rows(BEN, "select public.delete_my_account()");
  for (const table of ["library_entries", "watch_progress", "collections", "collection_items"]) {
    const { rows: left } = await db.query(`select 1 from public.${table} where user_id = $1`, [BEN]);
    assert.equal(left.length, 0, table);
  }
  assert.equal((await db.query("select 1 from auth.users")).rows.length, 1);
  assert.equal((await rows(ANA, "select 1 from public.collections")).length, 1);
});

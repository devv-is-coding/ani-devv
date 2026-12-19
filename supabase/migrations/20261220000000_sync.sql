-- Several devices, one library.
--
-- Before: a device read the library once and later wrote whole records back, so
-- it could undo what another device had saved in the meantime.
-- Now: every record carries a version, `save_library` refuses a write that was
-- based on an older one, and the titles in a collection are rows of their own.

-- Versions ----------------------------------------------------------------------
-- From one counter for all tables, never reused. A record that is deleted and
-- made again can't end up with a version that an old device still holds.

create sequence public.library_version as bigint;

alter table public.library_entries add column version bigint not null default 0;
alter table public.watch_progress add column version bigint not null default 0;
alter table public.collections add column version bigint not null default 0;

-- `security definer` so that members need no rights on the counter.
create function public.set_library_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.version := nextval('public.library_version');
  return new;
end;
$$;

create trigger library_entries_version before insert or update on public.library_entries
  for each row execute function public.set_library_version();
create trigger watch_progress_version before insert or update on public.watch_progress
  for each row execute function public.set_library_version();
create trigger collections_version before insert or update on public.collections
  for each row execute function public.set_library_version();

-- Gives the records that already exist a version.
update public.library_entries set version = 0;
update public.watch_progress set version = 0;
update public.collections set version = 0;

-- Titles in a collection --------------------------------------------------------

alter table public.collections add constraint collections_id_user unique (id, user_id);

create table public.collection_items (
  collection_id uuid not null,
  user_id uuid not null default auth.uid(),
  anime_id integer not null check (anime_id > 0),
  anime jsonb not null check (pg_column_size(anime) < 2000),
  added_at timestamptz not null default now(),
  primary key (collection_id, anime_id),
  -- Both columns, so nobody can add a title to someone else's collection.
  foreign key (collection_id, user_id)
    references public.collections (id, user_id) on delete cascade
);
-- Loading a library asks for everything of one member.
create index collection_items_user on public.collection_items (user_id, collection_id, added_at);

insert into public.collection_items (collection_id, user_id, anime_id, anime, added_at)
select c.id, c.user_id, (item.value ->> 'id')::integer, item.value,
  c.updated_at + item.place * interval '1 millisecond'
from public.collections c
cross join lateral jsonb_array_elements(c.items) with ordinality as item (value, place)
where item.value ->> 'id' ~ '^[1-9][0-9]{0,8}$'
on conflict do nothing;

alter table public.collections drop column items;

alter table public.collection_items enable row level security;
create policy "own collection items" on public.collection_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.collection_items from anon, authenticated;
grant select, insert, update, delete on public.collection_items to authenticated;

-- Skip buttons --------------------------------------------------------------------
-- Seconds from the start of the episode. Leave them empty when unknown.

alter table public.stream_sources
  add column intro_start real check (intro_start >= 0),
  add column intro_end real,
  add column outro_start real check (outro_start >= 0),
  add column outro_end real,
  add constraint intro_range check (
    (intro_start is null and intro_end is null)
    or (intro_start is not null and intro_end is not null and intro_end > intro_start)
  ),
  add constraint outro_range check (
    (outro_start is null and outro_end is null)
    or (outro_start is not null and outro_end is not null and outro_end > outro_start)
  );
grant select (intro_start, intro_end, outro_start, outro_end)
  on public.stream_sources to anon, authenticated;

-- Saving --------------------------------------------------------------------------
-- One call for a batch of changes, all or nothing. Each change names the version
-- it was based on (0: the record was new). A change based on an older version is
-- refused, and the current record is sent back so the app can combine the two.
--
-- `security invoker`: row level security applies inside as everywhere else.

create function public.save_library(changes jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  change jsonb;
  base bigint;
  at timestamptz;
  entry public.library_entries;
  step public.watch_progress;
  list public.collections;
  saved_entries jsonb := '[]';
  stale_entries jsonb := '[]';
  saved_progress jsonb := '[]';
  stale_progress jsonb := '[]';
  saved_collections jsonb := '[]';
  stale_collections jsonb := '[]';
  missing jsonb := '[]';
  part text;
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  foreach part in array array['entries', 'progress', 'collections', 'items_added', 'items_removed'] loop
    if jsonb_typeof(coalesce(changes -> part, '[]')) <> 'array'
      or jsonb_array_length(coalesce(changes -> part, '[]')) > 500 then
      raise exception 'Send at most 500 changes of one kind' using errcode = '22023';
    end if;
  end loop;

  -- Entries
  for change in select * from jsonb_array_elements(coalesce(changes -> 'entries', '[]')) loop
    base := coalesce((change ->> 'version')::bigint, 0);
    -- The device's clock decides the order of the history, but can't be ahead.
    at := least(coalesce((change ->> 'updated_at')::timestamptz, now()), now());
    select * into entry from public.library_entries
      where user_id = me and anime_id = (change ->> 'anime_id')::integer for update;
    if not found then
      if base <> 0 and not coalesce((change ->> 'removed')::boolean, false) then
        stale_entries := stale_entries
          || jsonb_build_object('anime_id', (change ->> 'anime_id')::integer, 'current', null);
        continue;
      end if;
      if coalesce((change ->> 'removed')::boolean, false) then
        continue;
      end if;
      insert into public.library_entries (user_id, anime_id, status, favorite, anime, updated_at)
      values (me, (change ->> 'anime_id')::integer, (change ->> 'status')::public.watch_status,
        coalesce((change ->> 'favorite')::boolean, false), change -> 'anime', at)
      on conflict do nothing
      returning * into entry;
      if not found then
        -- Another device added it at the same moment.
        select * into entry from public.library_entries
          where user_id = me and anime_id = (change ->> 'anime_id')::integer;
        stale_entries := stale_entries
          || jsonb_build_object('anime_id', (change ->> 'anime_id')::integer, 'current', to_jsonb(entry));
        continue;
      end if;
    elsif entry.version <> base then
      stale_entries := stale_entries
        || jsonb_build_object('anime_id', entry.anime_id, 'current', to_jsonb(entry));
      continue;
    elsif coalesce((change ->> 'removed')::boolean, false) then
      delete from public.library_entries where user_id = me and anime_id = entry.anime_id;
      continue;
    else
      update public.library_entries set
        status = (change ->> 'status')::public.watch_status,
        favorite = coalesce((change ->> 'favorite')::boolean, false),
        anime = change -> 'anime',
        updated_at = at
      where user_id = me and anime_id = entry.anime_id
      returning * into entry;
    end if;
    saved_entries := saved_entries
      || jsonb_build_object('anime_id', entry.anime_id, 'version', entry.version);
  end loop;

  -- Progress
  if coalesce((changes ->> 'clear_progress')::boolean, false) then
    delete from public.watch_progress where user_id = me;
  end if;
  for change in select * from jsonb_array_elements(coalesce(changes -> 'progress', '[]')) loop
    base := coalesce((change ->> 'version')::bigint, 0);
    at := least(coalesce((change ->> 'updated_at')::timestamptz, now()), now());
    select * into step from public.watch_progress
      where user_id = me and anime_id = (change ->> 'anime_id')::integer
        and episode = (change ->> 'episode')::integer for update;
    if not found then
      if base <> 0 and not coalesce((change ->> 'removed')::boolean, false) then
        stale_progress := stale_progress || jsonb_build_object(
          'anime_id', (change ->> 'anime_id')::integer, 'episode', (change ->> 'episode')::integer,
          'current', null);
        continue;
      end if;
      if coalesce((change ->> 'removed')::boolean, false) then
        continue;
      end if;
      insert into public.watch_progress
        (user_id, anime_id, episode, position_seconds, duration_seconds, completed, anime, updated_at)
      values (me, (change ->> 'anime_id')::integer, (change ->> 'episode')::integer,
        coalesce((change ->> 'position_seconds')::real, 0),
        coalesce((change ->> 'duration_seconds')::real, 0),
        coalesce((change ->> 'completed')::boolean, false), change -> 'anime', at)
      on conflict do nothing
      returning * into step;
      if not found then
        select * into step from public.watch_progress
          where user_id = me and anime_id = (change ->> 'anime_id')::integer
            and episode = (change ->> 'episode')::integer;
        stale_progress := stale_progress || jsonb_build_object(
          'anime_id', (change ->> 'anime_id')::integer, 'episode', (change ->> 'episode')::integer,
          'current', to_jsonb(step));
        continue;
      end if;
    elsif step.version <> base then
      stale_progress := stale_progress || jsonb_build_object(
        'anime_id', step.anime_id, 'episode', step.episode, 'current', to_jsonb(step));
      continue;
    elsif coalesce((change ->> 'removed')::boolean, false) then
      delete from public.watch_progress
        where user_id = me and anime_id = step.anime_id and episode = step.episode;
      continue;
    else
      update public.watch_progress set
        position_seconds = coalesce((change ->> 'position_seconds')::real, 0),
        duration_seconds = coalesce((change ->> 'duration_seconds')::real, 0),
        completed = coalesce((change ->> 'completed')::boolean, false),
        anime = change -> 'anime',
        updated_at = at
      where user_id = me and anime_id = step.anime_id and episode = step.episode
      returning * into step;
    end if;
    saved_progress := saved_progress || jsonb_build_object(
      'anime_id', step.anime_id, 'episode', step.episode, 'version', step.version);
  end loop;

  -- Collections. Deleting one was confirmed by the member, so it always goes.
  for change in select * from jsonb_array_elements(coalesce(changes -> 'collections', '[]')) loop
    base := coalesce((change ->> 'version')::bigint, 0);
    at := least(coalesce((change ->> 'updated_at')::timestamptz, now()), now());
    if coalesce((change ->> 'removed')::boolean, false) then
      delete from public.collections where user_id = me and id = (change ->> 'id')::uuid;
      continue;
    end if;
    select * into list from public.collections
      where user_id = me and id = (change ->> 'id')::uuid for update;
    if not found then
      if base <> 0 then
        stale_collections := stale_collections
          || jsonb_build_object('id', change ->> 'id', 'current', null);
        continue;
      end if;
      insert into public.collections (id, user_id, name, updated_at)
      values ((change ->> 'id')::uuid, me, change ->> 'name', at)
      returning * into list;
    elsif list.version <> base then
      stale_collections := stale_collections
        || jsonb_build_object('id', list.id, 'current', to_jsonb(list));
      continue;
    else
      update public.collections set name = change ->> 'name', updated_at = at
      where user_id = me and id = list.id
      returning * into list;
    end if;
    saved_collections := saved_collections
      || jsonb_build_object('id', list.id, 'version', list.version);
  end loop;

  -- Titles in collections. Adding or removing one twice changes nothing, so two
  -- devices can't conflict here.
  for change in select * from jsonb_array_elements(coalesce(changes -> 'items_removed', '[]')) loop
    delete from public.collection_items
      where user_id = me and collection_id = (change ->> 'collection_id')::uuid
        and anime_id = (change ->> 'anime_id')::integer;
  end loop;
  for change in select * from jsonb_array_elements(coalesce(changes -> 'items_added', '[]')) loop
    insert into public.collection_items (collection_id, user_id, anime_id, anime, added_at)
    select c.id, me, (change ->> 'anime_id')::integer, change -> 'anime',
      least(coalesce((change ->> 'added_at')::timestamptz, now()), now())
    from public.collections c
    where c.user_id = me and c.id = (change ->> 'collection_id')::uuid
    on conflict (collection_id, anime_id) do update set anime = excluded.anime;
    if not found then
      missing := missing || to_jsonb(change ->> 'collection_id');
    end if;
  end loop;

  return jsonb_build_object(
    'entries', jsonb_build_object('saved', saved_entries, 'stale', stale_entries),
    'progress', jsonb_build_object('saved', saved_progress, 'stale', stale_progress),
    'collections', jsonb_build_object('saved', saved_collections, 'stale', stale_collections),
    'missing_collections', missing
  );
end;
$$;

revoke execute on function public.save_library(jsonb), public.set_library_version()
  from public, anon, authenticated;
grant execute on function public.save_library(jsonb) to authenticated;
revoke all on sequence public.library_version from public, anon, authenticated;

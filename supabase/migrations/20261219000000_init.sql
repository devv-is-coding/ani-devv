-- anidevv: accounts, personal libraries and licensed stream sources.
-- Every table has row level security. The app only ever uses the publishable key.

create type public.watch_status as enum ('watching', 'completed', 'planning', 'on_hold', 'dropped');

-- Accounts ------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  preferences jsonb not null default '{}' check (pg_column_size(preferences) < 2000),
  created_at timestamptz not null default now()
);

-- Streams ---------------------------------------------------------------------
-- Only streams the site owner holds the rights to. `license_basis` records why.
-- Rows are added in the Supabase dashboard; the app can only read them.

create table public.stream_sources (
  id uuid primary key default gen_random_uuid(),
  anime_id integer not null check (anime_id > 0),
  anime_title text not null check (char_length(anime_title) between 1 and 300),
  episode integer not null check (episode between 1 and 5000),
  label text not null check (char_length(label) between 1 and 60),
  kind text not null check (kind in ('hls', 'mp4')),
  -- 'sub': original audio with subtitles. 'dub': translated audio. Null: unknown.
  audio text check (audio in ('sub', 'dub')),
  url text not null check (url ~ '^https://' and char_length(url) <= 2000),
  subtitles jsonb not null default '[]'
    check (jsonb_typeof(subtitles) = 'array' and pg_column_size(subtitles) < 8000),
  license_basis text not null check (char_length(license_basis) between 10 and 500),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (anime_id, episode, label)
);

-- Personal libraries -----------------------------------------------------------
-- `anime` holds the few fields a list needs (title, cover), so showing a library
-- costs no AniList requests.

create table public.library_entries (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  anime_id integer not null check (anime_id > 0),
  status public.watch_status,
  favorite boolean not null default false,
  anime jsonb not null check (pg_column_size(anime) < 2000),
  updated_at timestamptz not null default now(),
  primary key (user_id, anime_id)
);

create table public.watch_progress (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  anime_id integer not null check (anime_id > 0),
  episode integer not null check (episode between 1 and 5000),
  position_seconds real not null default 0 check (position_seconds >= 0),
  duration_seconds real not null default 0 check (duration_seconds >= 0),
  completed boolean not null default false,
  anime jsonb not null check (pg_column_size(anime) < 2000),
  updated_at timestamptz not null default now(),
  primary key (user_id, anime_id, episode)
);

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  items jsonb not null default '[]'
    check (jsonb_typeof(items) = 'array' and pg_column_size(items) < 400000),
  updated_at timestamptz not null default now()
);
create index collections_user on public.collections (user_id);

-- New accounts --------------------------------------------------------------------

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(left(trim(new.raw_user_meta_data ->> 'display_name'), 40), ''), 'Member')
  );
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Deletes the caller's account. Their library goes with it through the cascades.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

-- Row level security -----------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.stream_sources enable row level security;
alter table public.library_entries enable row level security;
alter table public.watch_progress enable row level security;
alter table public.collections enable row level security;

create policy "read own profile" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "anyone reads enabled sources" on public.stream_sources
  for select to anon, authenticated using (enabled);

create policy "own entries" on public.library_entries for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own progress" on public.watch_progress for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own collections" on public.collections for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Grants --------------------------------------------------------------------------------
-- Spelled out because defaults differ between projects.

revoke all on public.profiles, public.stream_sources, public.library_entries,
  public.watch_progress, public.collections from anon, authenticated;
revoke execute on function public.handle_new_user(), public.delete_my_account()
  from public, anon, authenticated;

grant usage on schema public to anon, authenticated;
grant select (id, anime_id, anime_title, episode, label, kind, audio, url, subtitles, enabled, created_at)
  on public.stream_sources to anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, preferences) on public.profiles to authenticated;
grant select, insert, update, delete
  on public.library_entries, public.watch_progress, public.collections to authenticated;
grant execute on function public.delete_my_account() to authenticated;

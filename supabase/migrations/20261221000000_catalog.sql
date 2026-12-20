-- The site's own anime catalog.
--
-- A scheduled job fills it from several providers (scripts/sync-catalog.mjs), and
-- the site only reads it, so a provider that is down can't take a page with it.
--
-- Everyone may read the catalog. Only the job writes, with the secret key that
-- the site itself never has. Titles for adults only, and pages that a provider
-- deleted, are never stored: just their ids, in `catalog_hidden`, so that no other
-- way to load one can bring it back.

create extension if not exists pg_trgm with schema extensions;

-- Tables ------------------------------------------------------------------------

create table public.catalog_anime (
  -- AniList's number where there is one, because saved lists and addresses use it.
  id integer primary key check (id > 0),
  mal_id integer,
  kitsu_id integer,
  anidb_id integer,
  -- What a list shows, apart from what only the title's own page shows, so that a
  -- list doesn't read descriptions. Shapes: lib/anime/sources/record.ts.
  card jsonb not null,
  detail jsonb not null,
  -- Every title in lower case, between bars.
  search text not null,
  genres text[] not null default '{}',
  season text check (season in ('winter', 'spring', 'summer', 'fall')),
  season_year integer,
  format text not null,
  status text not null check (status in ('airing', 'finished', 'upcoming', 'cancelled', 'hiatus')),
  episodes integer,
  score smallint check (score between 0 and 100),
  rank_score real,
  popularity integer,
  trend real,
  start_date date,
  recommendations integer[] not null default '{}',
  added_at timestamptz,
  provenance jsonb not null default '{}',
  seen jsonb not null default '{}',
  source_hash text,
  updated_at timestamptz not null default now(),
  checked_at timestamptz
);
create index catalog_anime_mal on public.catalog_anime (mal_id);
create index catalog_anime_kitsu on public.catalog_anime (kitsu_id);
create index catalog_anime_anidb on public.catalog_anime (anidb_id);
create index catalog_anime_search on public.catalog_anime using gin (search extensions.gin_trgm_ops);
create index catalog_anime_genres on public.catalog_anime using gin (genres);
create index catalog_anime_popular on public.catalog_anime (popularity desc nulls last, id);
create index catalog_anime_trend on public.catalog_anime (trend desc nulls last, popularity desc nulls last, id);
create index catalog_anime_rank on public.catalog_anime (rank_score desc nulls last, id);
create index catalog_anime_newest on public.catalog_anime (start_date desc nulls last, id);
create index catalog_anime_recent on public.catalog_anime (added_at desc nulls last, id);
create index catalog_anime_title on public.catalog_anime (lower(card ->> 'romaji'), id);
create index catalog_anime_season on public.catalog_anime (season_year, season, popularity desc nulls last);
create index catalog_anime_status on public.catalog_anime (status, popularity desc nulls last);
create index catalog_anime_format on public.catalog_anime (format, popularity desc nulls last);

create table public.catalog_hidden (
  id integer primary key,
  mal_id integer,
  kitsu_id integer,
  anidb_id integer,
  -- 'deleted' ends when a provider has a real answer about the title. 'adult' never does.
  reason text not null default 'adult' check (reason in ('adult', 'deleted')),
  hidden_at timestamptz not null default now()
);

-- Broadcasts with an exact time. Episodes without one aren't listed here.
create table public.catalog_airing (
  anime_id integer not null references public.catalog_anime on delete cascade,
  episode integer not null check (episode between 1 and 5000),
  airing_at timestamptz not null,
  -- The time it was first announced for, when it was moved to a later one.
  delayed_from timestamptz,
  title text,
  updated_at timestamptz not null default now(),
  primary key (anime_id, episode)
);
create index catalog_airing_time on public.catalog_airing (airing_at, anime_id);
create index catalog_airing_anime on public.catalog_airing (anime_id, airing_at);

-- Which show and season on TheTVDB a title is. Broadcast times are matched by it.
create table public.catalog_links (
  anime_id integer primary key references public.catalog_anime on delete cascade,
  tvdb_id integer not null,
  season integer,
  -- Episodes of that season that came before this title's first one.
  episodes_before integer not null default 0
);
create index catalog_links_tvdb on public.catalog_links (tvdb_id);

create table public.catalog_episodes (
  anime_id integer primary key references public.catalog_anime on delete cascade,
  -- [{ "number": 1, "title": "...", "aired": "2026-10-03" }]
  episodes jsonb not null check (jsonb_typeof(episodes) = 'array'),
  checked_at timestamptz not null default now()
);

-- Followers per day, to work out what is trending.
create table public.catalog_history (
  anime_id integer not null references public.catalog_anime on delete cascade,
  day date not null,
  followers integer not null,
  primary key (anime_id, day)
);

-- One row per task of the sync job.
create table public.catalog_sync (
  task text primary key,
  provider text not null,
  last_attempt timestamptz,
  last_success timestamptz,
  next_due timestamptz,
  -- When it last changed something. The site reloads a section when this moves.
  changed_at timestamptz,
  updated integer not null default 0,
  added integer not null default 0,
  failed_requests integer not null default 0,
  rate_limited integer not null default 0,
  failures_in_a_row integer not null default 0,
  -- The task's own notes: where it stopped, and the file version it last read.
  state jsonb not null default '{}',
  error text
);

-- Access ------------------------------------------------------------------------

alter table public.catalog_anime enable row level security;
alter table public.catalog_hidden enable row level security;
alter table public.catalog_airing enable row level security;
alter table public.catalog_episodes enable row level security;
alter table public.catalog_links enable row level security;
alter table public.catalog_history enable row level security;
alter table public.catalog_sync enable row level security;

create policy "anyone reads the catalog" on public.catalog_anime
  for select to anon, authenticated using (true);
create policy "anyone reads hidden ids" on public.catalog_hidden
  for select to anon, authenticated using (true);
create policy "anyone reads broadcasts" on public.catalog_airing
  for select to anon, authenticated using (true);
create policy "anyone reads episodes" on public.catalog_episodes
  for select to anon, authenticated using (true);
create policy "anyone reads the sync status" on public.catalog_sync
  for select to anon, authenticated using (true);

revoke all on public.catalog_anime, public.catalog_hidden, public.catalog_airing,
  public.catalog_episodes, public.catalog_links, public.catalog_history, public.catalog_sync from anon, authenticated;
grant select on public.catalog_anime, public.catalog_hidden, public.catalog_airing,
  public.catalog_episodes to anon, authenticated;
-- Not `state` and `error`: those are for whoever runs the site.
grant select (task, provider, last_attempt, last_success, next_due, changed_at, updated, added,
  failed_requests, rate_limited, failures_in_a_row) on public.catalog_sync to anon, authenticated;
grant usage on schema public to service_role;
grant select, insert, update, delete on public.catalog_anime, public.catalog_hidden,
  public.catalog_airing, public.catalog_episodes, public.catalog_links, public.catalog_history,
  public.catalog_sync to service_role;

-- Reading -----------------------------------------------------------------------
-- The site calls these. Each answers with JSON in the shape of lib/anime/types.ts,
-- and with `ready: false` while the catalog is still empty.

create function public.catalog_ready() returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.catalog_anime);
$$;

create function public.catalog_card(a public.catalog_anime) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id,
    'title', jsonb_build_object(
      'romaji', a.card -> 'romaji', 'english', a.card -> 'english', 'native', a.card -> 'native'),
    'coverImage', jsonb_build_object(
      'large', a.card -> 'cover',
      'extraLarge', coalesce(nullif(a.card -> 'coverLarge', 'null'), a.card -> 'cover'),
      'color', a.card -> 'color'),
    'format', a.format,
    'status', a.status,
    'season', a.season,
    'seasonYear', a.season_year,
    'episodes', a.episodes,
    'averageScore', a.score,
    'genres', to_jsonb(a.genres),
    'isAdult', false,
    'nextAiringEpisode', (
      select jsonb_build_object('episode', n.episode, 'airingAt', extract(epoch from n.airing_at)::bigint)
      from public.catalog_airing n
      where n.anime_id = a.id and n.airing_at > now()
      order by n.airing_at limit 1),
    -- Not when the last known one is long ago: more may have aired since.
    'airedEpisodes', (
      select max(p.episode) from public.catalog_airing p
      where p.anime_id = a.id and p.airing_at <= now()
      having max(p.airing_at) > now() - interval '8 days')
  );
$$;

-- One page of titles. `query` is a SearchQuery. The statement is built as text, so
-- that the planner sees which filters there are and can use the matching index.
-- Every value in it goes through %L, which quotes it.
create function public.catalog_search(query jsonb) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  per_page integer := least(greatest(coalesce((query ->> 'perPage')::integer, 24), 1), 50);
  page integer := least(greatest(coalesce((query ->> 'page')::integer, 1), 1), 1000);
  -- Letters, numbers and spaces, as the `search` column has them.
  term text := trim(regexp_replace(left(coalesce(query ->> 'term', ''), 100), '[%_\\|]+', ' ', 'g'));
  filters text := 'true';
  words text := '';
  ordering text;
  word text;
  result jsonb;
begin
  if not public.catalog_ready() then
    return jsonb_build_object('ready', false);
  end if;
  if jsonb_typeof(query -> 'ids') = 'array' then
    filters := filters || format(' and a.id = any (%L::integer[])',
      array(select value::integer from jsonb_array_elements_text(query -> 'ids') limit 50));
  end if;
  if jsonb_typeof(query -> 'genres') = 'array' then
    filters := filters || format(' and a.genres @> %L::text[]',
      array(select value from jsonb_array_elements_text(query -> 'genres') limit 10));
  end if;
  if query ->> 'season' is not null then
    filters := filters || format(' and a.season = %L', query ->> 'season');
  end if;
  if query ->> 'seasonYear' is not null then
    filters := filters || format(' and a.season_year = %L::integer', query ->> 'seasonYear');
  end if;
  if query ->> 'format' is not null then
    filters := filters || format(' and a.format = %L', query ->> 'format');
  end if;
  if query ->> 'status' is not null then
    filters := filters || format(' and a.status = %L', query ->> 'status');
  end if;
  if query ->> 'sort' = 'newest' then
    filters := filters || ' and a.start_date <= current_date and a.status <> ''upcoming''';
  end if;

  ordering := case query ->> 'sort'
    when 'popularity' then 'a.popularity desc nulls last, a.id'
    when 'score' then 'a.rank_score desc nulls last, a.id'
    when 'newest' then 'a.start_date desc nulls last, a.id'
    when 'recent' then 'a.added_at desc nulls last, a.id'
    when 'title' then 'lower(a.card ->> ''romaji''), a.id'
    when 'trending' then 'a.trend desc nulls last, a.popularity desc nulls last, a.id'
  end;
  if term <> '' then
    foreach word in array string_to_array(term, ' ') loop
      if word <> '' then
        words := words || format(' and a.search like %L', '%' || word || '%');
      end if;
    end loop;
    -- A whole title first, then one that starts with the words, then any other.
    ordering := coalesce(ordering, format(
      'case when a.search like %L then 0 when a.search like %L then 1 when a.search like %L then 2 else 3 end,'
      || ' a.popularity desc nulls last, a.id',
      '%|' || term || '|%', '%|' || term || '%', '%' || term || '%'));
  end if;
  ordering := coalesce(ordering, 'a.trend desc nulls last, a.popularity desc nulls last, a.id');

  -- The second time only when no title has the words: then it looks for titles that
  -- are spelled almost like them.
  for attempt in 1..2 loop
    execute format(
      'select jsonb_build_object('
      || '''ready'', true,'
      || '''items'', coalesce(jsonb_agg(public.catalog_card(found.a) order by found.place)'
      || ' filter (where found.place <= %1$s), ''[]''),'
      || '''hasNext'', coalesce(bool_or(found.place > %1$s), false))'
      || ' from (select a, row_number() over (order by %3$s) as place from public.catalog_anime a'
      || ' where %2$s order by place limit %4$s offset %5$s) found',
      page * per_page, filters || words, ordering, per_page + 1, (page - 1) * per_page)
    into result;
    exit when attempt = 2 or page > 1 or length(term) < 4 or jsonb_array_length(result -> 'items') > 0;
    words := format(' and %L operator(extensions.<%%) a.search', term);
    ordering := format('extensions.word_similarity(%L, a.search) desc, a.popularity desc nulls last, a.id', term);
  end loop;
  return result;
end;
$$;

-- The titles that trend most, with what the home page's hero shows.
create function public.catalog_featured(count integer) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('ready', public.catalog_ready(), 'items', coalesce(jsonb_agg(
    public.catalog_card(top.a) || jsonb_build_object(
      'bannerImage', (top.a).detail -> 'banner', 'description', (top.a).detail -> 'description')
    order by top.place), '[]'))
  from (
    select a, row_number() over (order by a.trend desc nulls last, a.popularity desc nulls last, a.id) as place
    from public.catalog_anime a
    order by place limit least(greatest(count, 1), 50)
  ) top;
$$;

-- Broadcasts between two moments in Unix seconds, both left out.
create function public.catalog_broadcasts(after bigint, before bigint, latest boolean, count integer)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  with found as (
    select b.*, a as anime, row_number() over (
      order by case when latest then -extract(epoch from b.airing_at) else extract(epoch from b.airing_at) end,
        a.popularity desc nulls last, b.anime_id, b.episode) as place
    from public.catalog_airing b
    join public.catalog_anime a on a.id = b.anime_id
    where b.airing_at > to_timestamp(after) and b.airing_at < to_timestamp(before)
    order by place
    limit least(greatest(count, 1), 1000) + 1
  )
  select jsonb_build_object(
    'ready', public.catalog_ready(),
    'complete', count(*) <= least(greatest($4, 1), 1000),
    'entries', coalesce(jsonb_agg(jsonb_build_object(
      'anime', public.catalog_card(found.anime),
      'episode', found.episode,
      'airingAt', extract(epoch from found.airing_at)::bigint,
      'delayedFrom', extract(epoch from found.delayed_from)::bigint,
      'minutes', (found.anime).detail -> 'duration'
    ) order by place) filter (where place <= least(greatest($4, 1), 1000)), '[]'))
  from found;
$$;

-- The best-known titles of each genre: { "Action": [{ "id": 1, "cover": "..." }] }
create function public.catalog_genre_covers(names text[]) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('ready', public.catalog_ready(), 'genres', coalesce(
    jsonb_object_agg(genre.name, top.titles), '{}'))
  from unnest(names[1:40]) as genre (name)
  cross join lateral (
    select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'cover', t.cover)), '[]') as titles
    from (
      select a.id, a.card ->> 'cover' as cover
      from public.catalog_anime a
      where a.genres @> array[genre.name] and a.card ->> 'cover' is not null
      order by a.popularity desc nulls last, a.id
      limit 20
    ) t
  ) top;
$$;

-- Titles suggested for several others. One suggested by more of them comes first.
create function public.catalog_recommended(ids integer[]) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with votes as (
    select pick.id, sum(13 - pick.place) as votes
    from public.catalog_anime a
    cross join lateral unnest(a.recommendations[1:12]) with ordinality as pick (id, place)
    where a.id = any (ids[1:10]) and pick.id <> all (ids)
    group by pick.id
  ), top as (
    select a, row_number() over (order by v.votes desc, a.popularity desc nulls last, a.id) as place
    from votes v join public.catalog_anime a on a.id = v.id
    order by place limit 30
  )
  select jsonb_build_object('ready', public.catalog_ready(), 'items',
    coalesce(jsonb_agg(public.catalog_card(top.a) order by place), '[]'))
  from top;
$$;

-- Everything on a title's own page. `hidden` is for titles that must stay a 404.
create function public.catalog_detail(anime integer) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'ready', public.catalog_ready(),
    'hidden', exists (select 1 from public.catalog_hidden h where h.id = anime),
    'anime', (
      select public.catalog_card(a) || jsonb_build_object(
        'bannerImage', a.detail -> 'banner',
        'description', a.detail -> 'description',
        'idMal', a.mal_id,
        'synonyms', a.detail -> 'synonyms',
        'duration', a.detail -> 'duration',
        'popularity', a.popularity,
        'favourites', a.detail -> 'favourites',
        'startDate', a.detail -> 'startDate',
        'endDate', a.detail -> 'endDate',
        'studios', a.detail -> 'studios',
        'streaming', a.detail -> 'streaming',
        'trailer', a.detail -> 'trailer',
        'updatedAt', extract(epoch from a.updated_at)::bigint,
        'relations', (
          select coalesce(jsonb_agg(jsonb_build_object('relation', r.relation, 'anime', public.catalog_card(o))
            order by o.start_date nulls last, o.id), '[]')
          from jsonb_to_recordset(a.detail -> 'relations') as r (id integer, relation text)
          join public.catalog_anime o on o.id = r.id),
        'recommendations', (
          select coalesce(jsonb_agg(public.catalog_card(o) order by pick.place), '[]')
          from unnest(a.recommendations[1:12]) with ordinality as pick (id, place)
          join public.catalog_anime o on o.id = pick.id),
        'episodeList', (
          select coalesce(jsonb_agg(jsonb_build_object('number', e.number, 'title', e.title) order by e.number), '[]')
          from (
            select coalesce(k.number, b.episode) as number, coalesce(k.title, b.title) as title
            from (select * from public.catalog_airing x where x.anime_id = a.id and x.airing_at <= now()) b
            full join (
              select l.* from public.catalog_episodes c
              cross join lateral jsonb_to_recordset(c.episodes) as l (number integer, title text)
              where c.anime_id = a.id
            ) k on k.number = b.episode
          ) e
          where e.title is not null))
      from public.catalog_anime a where a.id = anime));
$$;

-- When each part of the site last changed, in Unix seconds. `aired` moves by
-- itself, at the moment an episode comes out. With an id it is about one title.
create function public.catalog_versions(anime integer default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select case when anime is null then
    (select coalesce(jsonb_object_agg(s.task, extract(epoch from s.changed_at)::bigint), '{}')
      from public.catalog_sync s where s.changed_at is not null)
      || jsonb_build_object('removed', (select extract(epoch from max(h.hidden_at))::bigint
        from public.catalog_hidden h where h.reason = 'deleted'))
  else
    (select jsonb_build_object('title', extract(epoch from a.updated_at)::bigint)
      from public.catalog_anime a where a.id = anime)
  end || jsonb_build_object('aired', (
    select extract(epoch from max(b.airing_at))::bigint from public.catalog_airing b
    where b.airing_at <= now() and (anime is null or b.anime_id = anime)));
$$;

-- How the sync is doing, for /api/sync.
create function public.catalog_status() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'titles', (select count(*) from public.catalog_anime),
    'withoutCover', (select count(*) from public.catalog_anime a where a.card ->> 'cover' is null),
    'deleted', (select count(*) from public.catalog_hidden h where h.reason = 'deleted'),
    'broadcastsAhead', (select count(*) from public.catalog_airing b where b.airing_at > now()),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object(
      'task', s.task, 'provider', s.provider, 'lastAttempt', s.last_attempt,
      'lastSuccess', s.last_success, 'nextDue', s.next_due, 'changedAt', s.changed_at,
      'updated', s.updated, 'added', s.added, 'failedRequests', s.failed_requests,
      'rateLimited', s.rate_limited, 'failuresInARow', s.failures_in_a_row) order by s.task), '[]')
      from public.catalog_sync s));
$$;

-- Writing -----------------------------------------------------------------------
-- For the sync job only.

-- Compact, so the whole list of ids fits in a few answers.
create function public.catalog_index(after integer, count integer) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'titles', (select coalesce(jsonb_agg(jsonb_build_array(
        t.id, t.mal_id, t.kitsu_id, t.anidb_id, t.source_hash, t.popularity) order by t.id), '[]')
      from (select * from public.catalog_anime where id > $1 order by id limit $2) t),
    'hidden', (select coalesce(jsonb_agg(jsonb_build_array(h.id, h.mal_id, h.kitsu_id, h.anidb_id, h.reason = 'deleted') order by h.id), '[]')
      from (select * from public.catalog_hidden where id > $1 order by id limit $2) h));
$$;

-- Which titles these provider ids belong to: { "id": [], "mal": [], "kitsu": [], "anidb": [] }
create function public.catalog_find(ids jsonb) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with wanted as (
    select
      array(select jsonb_array_elements_text(ids -> 'id')::integer) as id,
      array(select jsonb_array_elements_text(ids -> 'mal')::integer) as mal,
      array(select jsonb_array_elements_text(ids -> 'kitsu')::integer) as kitsu,
      array(select jsonb_array_elements_text(ids -> 'anidb')::integer) as anidb
  )
  select jsonb_build_object(
    'titles', (select coalesce(jsonb_agg(jsonb_build_array(a.id, a.mal_id, a.kitsu_id, a.anidb_id) order by a.id), '[]')
      from wanted w join public.catalog_anime a on a.id = any (w.id) or a.mal_id = any (w.mal)
        or a.kitsu_id = any (w.kitsu) or a.anidb_id = any (w.anidb)),
    'hidden', (select coalesce(jsonb_agg(jsonb_build_array(h.id, h.mal_id, h.kitsu_id, h.anidb_id, h.reason = 'deleted') order by h.id), '[]')
      from wanted w join public.catalog_hidden h on h.id = any (w.id) or h.mal_id = any (w.mal)
        or h.kitsu_id = any (w.kitsu) or h.anidb_id = any (w.anidb)));
$$;

create function public.catalog_rows(ids integer[]) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(a) - 'trend'), '[]') from public.catalog_anime a where a.id = any (ids);
$$;

create function public.catalog_write(titles jsonb) returns integer
language sql volatile security invoker set search_path = ''
set statement_timeout = '60s' as $$
  with written as (
    insert into public.catalog_anime as a
      (id, mal_id, kitsu_id, anidb_id, card, detail, search, genres, season, season_year, format,
       status, episodes, score, rank_score, popularity, start_date, recommendations, added_at,
       provenance, seen, source_hash, updated_at, checked_at)
    select id, mal_id, kitsu_id, anidb_id, card, detail, search, genres, season, season_year, format,
      status, episodes, score, rank_score, popularity, start_date, recommendations, added_at,
      provenance, seen, source_hash, updated_at, checked_at
    from jsonb_populate_recordset(null::public.catalog_anime, titles)
    on conflict (id) do update set
      mal_id = excluded.mal_id, kitsu_id = excluded.kitsu_id, anidb_id = excluded.anidb_id,
      card = excluded.card, detail = excluded.detail, search = excluded.search,
      genres = excluded.genres, season = excluded.season, season_year = excluded.season_year,
      format = excluded.format, status = excluded.status, episodes = excluded.episodes,
      score = excluded.score, rank_score = excluded.rank_score, popularity = excluded.popularity,
      start_date = excluded.start_date, recommendations = excluded.recommendations,
      added_at = excluded.added_at, provenance = excluded.provenance, seen = excluded.seen,
      source_hash = excluded.source_hash, updated_at = excluded.updated_at,
      checked_at = excluded.checked_at
    returning a.id),
  -- A provider has a real answer about it after all.
  restored as (
    delete from public.catalog_hidden h
    using jsonb_to_recordset(titles) as t (id integer) where h.id = t.id and h.reason = 'deleted')
  select count(*)::integer from written;
$$;

-- Notes that titles were asked about, for the ones where nothing changed.
create function public.catalog_checked(ids integer[]) returns void
language sql volatile security invoker set search_path = '' as $$
  update public.catalog_anime set checked_at = now(), seen = seen - 'gone' where id = any (ids);
$$;

-- Titles that Kitsu no longer has. One that nothing else has ever named is taken out,
-- but only when it was already missing at least three days ago: an answer can be
-- incomplete once. Everything else stays and is asked about again later.
create function public.catalog_gone(ids integer[]) returns integer
language plpgsql volatile security invoker set search_path = '' as $$
declare
  removed integer;
begin
  with lost as (
    delete from public.catalog_anime a
    where a.id = any (ids) and (a.seen - 'kitsu' - 'gone' - 'artwork') = '{}'
      and (a.seen ->> 'gone')::timestamptz < now() - interval '3 days'
    returning a.id, a.kitsu_id
  )
  insert into public.catalog_hidden (id, kitsu_id, reason)
  select id, kitsu_id, 'deleted' from lost on conflict (id) do nothing;
  get diagnostics removed = row_count;
  update public.catalog_anime a set checked_at = now(),
    seen = jsonb_build_object('gone', now()) || a.seen
  where a.id = any (ids);
  return removed;
end;
$$;

create function public.catalog_hide(titles jsonb) returns void
language plpgsql volatile security invoker set search_path = '' as $$
begin
  insert into public.catalog_hidden as h (id, mal_id, kitsu_id, anidb_id, reason)
  select id, mal_id, kitsu_id, anidb_id, coalesce(reason, 'adult')
  from jsonb_populate_recordset(null::public.catalog_hidden, titles)
  on conflict (id) do update set reason = 'adult' where excluded.reason = 'adult' and h.reason <> 'adult';
  delete from public.catalog_anime a
  using jsonb_populate_recordset(null::public.catalog_hidden, titles) t where a.id = t.id;
end;
$$;

-- Replaces the broadcasts between two moments with the ones given. An episode that
-- moved to a later time keeps the first one, so the site can say it is delayed.
create function public.catalog_write_airing(after timestamptz, before timestamptz, broadcasts jsonb)
returns integer
language plpgsql volatile security invoker set search_path = '' as $$
declare
  changed integer;
  gone integer;
begin
  with written as (
    insert into public.catalog_airing as b (anime_id, episode, airing_at, title)
    select g.anime_id, g.episode, to_timestamp(g.airing_at), g.title
    from jsonb_to_recordset(broadcasts) as g (anime_id integer, episode integer, airing_at bigint, title text)
    where exists (select 1 from public.catalog_anime a where a.id = g.anime_id)
    on conflict (anime_id, episode) do update set
      airing_at = excluded.airing_at,
      title = coalesce(excluded.title, b.title),
      delayed_from = case
        when excluded.airing_at > coalesce(b.delayed_from, b.airing_at) + interval '1 hour'
          and excluded.airing_at < coalesce(b.delayed_from, b.airing_at) + interval '60 days'
        then coalesce(b.delayed_from, b.airing_at) end,
      updated_at = now()
    where (b.airing_at, b.title) is distinct from (excluded.airing_at, coalesce(excluded.title, b.title))
    returning 1)
  select count(*) into changed from written;

  -- Taken off the schedule. What already aired stays.
  delete from public.catalog_airing b
  where b.airing_at > greatest(after, now()) and b.airing_at < before
    and not exists (
      select 1 from jsonb_to_recordset(broadcasts) as g (anime_id integer, episode integer)
      where g.anime_id = b.anime_id and g.episode = b.episode);
  get diagnostics gone = row_count;
  return changed + gone;
end;
$$;

create function public.catalog_write_links(links jsonb) returns void
language sql volatile security invoker set search_path = '' as $$
  insert into public.catalog_links (anime_id, tvdb_id, season, episodes_before)
  select l.anime_id, l.tvdb_id, l.season, l.episodes_before
  from jsonb_populate_recordset(null::public.catalog_links, links) l
  where exists (select 1 from public.catalog_anime a where a.id = l.anime_id)
  on conflict (anime_id) do update set
    tvdb_id = excluded.tvdb_id, season = excluded.season, episodes_before = excluded.episodes_before;
$$;

-- Titles that a broadcast can belong to: those with the same show on TheTVDB, and
-- those that started lately or start soon.
create function public.catalog_candidates(shows integer[]) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'status', a.status,
    -- Without a date, the first day of its season.
    'start', coalesce(a.start_date, make_date(a.season_year,
      array_position(array['winter', 'spring', 'summer', 'fall'], a.season) * 3 - 2, 1)),
    'episodes', a.episodes, 'search', a.search,
    'tvdb', l.tvdb_id, 'season', l.season, 'before', l.episodes_before)), '[]')
  from public.catalog_anime a left join public.catalog_links l on l.anime_id = a.id
  where l.tvdb_id = any (shows)
    or (a.status in ('airing', 'upcoming') and a.start_date between current_date - 200 and current_date + 14);
$$;

-- Suggestions worked out here. Ones that people made on MyAnimeList win.
create function public.catalog_write_similar(titles jsonb) returns integer
language sql volatile security invoker set search_path = '' set statement_timeout = '60s' as $$
  with written as (
    update public.catalog_anime a
    set recommendations = t.picks, provenance = a.provenance || '{"recommendations": "local"}'
    from jsonb_to_recordset(titles) as t (id integer, picks integer[])
    where a.id = t.id and a.recommendations <> t.picks
      and coalesce(a.provenance ->> 'recommendations', 'local') = 'local'
    returning 1)
  select count(*)::integer from written;
$$;

-- The main color of covers. One that can't be read is marked, so it isn't asked again.
create function public.catalog_write_colors(colors jsonb) returns void
language sql volatile security invoker set search_path = '' as $$
  update public.catalog_anime a
  set card = a.card || jsonb_build_object('color', c.color, 'colorOf', c.cover),
    provenance = a.provenance || '{"color": "local"}'
  from jsonb_to_recordset(colors) as c (id integer, cover text, color text)
  where a.id = c.id;
$$;

create function public.catalog_write_episodes(lists jsonb) returns void
language sql volatile security invoker set search_path = '' as $$
  insert into public.catalog_episodes (anime_id, episodes, checked_at)
  select l.anime_id, l.episodes, now()
  from jsonb_to_recordset(lists) as l (anime_id integer, episodes jsonb)
  where exists (select 1 from public.catalog_anime a where a.id = l.anime_id)
  on conflict (anime_id) do update set episodes = excluded.episodes, checked_at = now();
$$;

-- Makes the status follow what was really broadcast. An episode counts as out only
-- once its time has passed. The planned length of a season never says so.
create function public.catalog_settle() returns integer
language plpgsql volatile security invoker set search_path = '' set statement_timeout = '60s' as $$
declare
  changed integer;
begin
  with known as (
    select b.anime_id,
      max(b.episode) filter (where b.airing_at <= now()) as aired,
      bool_or(b.airing_at > now()) as more
    from public.catalog_airing b group by b.anime_id
  ), settled as (
    select a.id, case
      when k.aired is null then a.status
      when k.more then 'airing'
      when a.status = 'upcoming' then 'airing'
      when a.status = 'airing' and a.episodes is not null and k.aired >= a.episodes then 'finished'
      else a.status end as status
    from known k join public.catalog_anime a on a.id = k.anime_id
  ), written as (
    update public.catalog_anime a set status = s.status, updated_at = now(),
      provenance = a.provenance || '{"status": "tvmaze"}'
    from settled s where s.id = a.id and s.status <> a.status
    returning 1)
  select count(*) into changed from written;

  -- Two weeks after the last known broadcast the other providers decide again.
  update public.catalog_anime a set provenance = a.provenance - 'status'
  where a.provenance ->> 'status' = 'tvmaze'
    and not exists (select 1 from public.catalog_airing b
      where b.anime_id = a.id and b.airing_at > now() - interval '14 days');
  return changed;
end;
$$;

-- Trending is worked out here, because no free provider has it. It is how many
-- people started following a title per day, over the last week. Until there are two
-- full days to compare, it is the number of followers among titles from the last months.
create function public.catalog_trends() returns text
language plpgsql volatile security invoker set search_path = '' set statement_timeout = '60s' as $$
declare
  by_growth boolean;
begin
  insert into public.catalog_history (anime_id, day, followers)
  select a.id, current_date, a.popularity from public.catalog_anime a
  where a.popularity is not null
    -- Only counts that were just read. An old one would look like a jump when it
    -- is finally read again.
    and a.checked_at > now() - interval '2 days'
  on conflict (anime_id, day) do update set followers = excluded.followers
    where catalog_history.followers <> excluded.followers;
  delete from public.catalog_history where day < current_date - 14;

  select count(*) >= 50 into by_growth from public.catalog_history
    where day between current_date - 7 and current_date - 2;

  with first as (
    select distinct on (h.anime_id) h.anime_id, h.day, h.followers from public.catalog_history h
    where h.day between current_date - 7 and current_date - 1 order by h.anime_id, h.day
  ), next as (
    select a.id, case
      when by_growth then greatest(0, a.popularity - f.followers)::real / (current_date - f.day)
      when a.status in ('airing', 'finished') and a.start_date between current_date - 120 and current_date
        then a.popularity::real
      end as trend
    from public.catalog_anime a left join first f on f.anime_id = a.id
  )
  update public.catalog_anime a set trend = n.trend
  from next n where n.id = a.id and a.trend is distinct from n.trend;
  return case when by_growth then 'growth' else 'followers' end;
end;
$$;

-- Titles to ask Kitsu about next: what is on air daily, then what was never asked
-- about, with those that have no cover first, and the rest once a month. A title
-- without a cover is asked about every week, because one is usually added later.
create function public.catalog_due(count integer, airing_hours integer, other_days integer)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_array(d.id, d.kitsu_id) order by d.place), '[]')
  from (
    select a.id, a.kitsu_id, row_number() over (order by
      case when a.status in ('airing', 'upcoming') then 0 when a.checked_at is not null then 3
        when a.card ->> 'cover' is null then 1 else 2 end,
      a.checked_at nulls first, a.popularity desc nulls last, a.score desc nulls last, a.id) as place
    from public.catalog_anime a
    where a.kitsu_id is not null and (a.checked_at is null
      or a.checked_at < now() - case when a.status in ('airing', 'upcoming')
        then make_interval(hours => airing_hours)
        when a.card ->> 'cover' is null then make_interval(days => least(7, other_days))
        else make_interval(days => other_days) end)
    order by place limit $1
  ) d;
$$;

-- Titles that still have no cover after Kitsu was asked, for the other providers.
-- Each is tried once a week.
create function public.catalog_artwork_due(count integer) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(d) - 'place' order by d.place), '[]')
  from (
    select a.id, a.mal_id, a.kitsu_id, a.anidb_id, l.tvdb_id, l.season, l.episodes_before,
      row_number() over (order by a.seen ->> 'artwork' nulls first, a.popularity desc nulls last, a.id) as place
    from public.catalog_anime a left join public.catalog_links l on l.anime_id = a.id
    where a.card ->> 'cover' is null and (a.kitsu_id is null or a.checked_at is not null)
      and coalesce((a.seen ->> 'artwork')::timestamptz < now() - interval '7 days', true)
    order by place limit $1
  ) d;
$$;

create function public.catalog_artwork_asked(ids integer[]) returns void
language sql volatile security invoker set search_path = '' as $$
  update public.catalog_anime set seen = seen || jsonb_build_object('artwork', now()) where id = any (ids);
$$;

-- Covers that turned out to be gone, or a picture that only says "missing". They are
-- remembered, so that the same one isn't taken over again, and the place is free for
-- another provider's. Without its hash the offline database's entry is read again.
create function public.catalog_refuse_covers(covers jsonb) returns void
language sql volatile security invoker set search_path = '' as $$
  update public.catalog_anime a
  set card = (a.card - 'colorOf') || jsonb_build_object('cover', null, 'coverLarge', null, 'color', null,
      'refused', coalesce(a.card -> 'refused', '[]') || to_jsonb(c.cover)),
    provenance = a.provenance - 'cover' - 'coverLarge' - 'color',
    seen = a.seen - 'artwork', source_hash = null, updated_at = now()
  from jsonb_to_recordset(covers) as c (id integer, cover text)
  where a.id = c.id and a.card ->> 'cover' = c.cover;
$$;

-- Titles whose episode names are missing, best known first.
create function public.catalog_episodes_due(count integer) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_array(d.id, d.kitsu_id, d.anidb_id) order by d.place), '[]')
  from (
    select a.id, a.kitsu_id, a.anidb_id, row_number() over (order by a.popularity desc nulls last, a.id) as place
    from public.catalog_anime a left join public.catalog_episodes e on e.anime_id = a.id
    where a.popularity is not null and a.format <> 'movie' and a.status <> 'upcoming'
      and (a.episodes is null or a.episodes > 1)
      and (e.anime_id is null or (a.status = 'airing' and e.checked_at < now() - interval '7 days'))
    order by place limit $1
  ) d;
$$;

-- Covers whose main color isn't known yet, best known first.
create function public.catalog_colors_due(count integer) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_array(d.id, d.cover) order by d.place), '[]')
  from (
    select a.id, a.card ->> 'cover' as cover,
      row_number() over (order by a.popularity desc nulls last, a.id) as place
    from public.catalog_anime a
    where a.card ->> 'cover' is not null and a.card ->> 'cover' is distinct from a.card ->> 'colorOf'
    order by place limit $1
  ) d;
$$;

-- Which titles members have saved, as numbers only: never who saved them. Those
-- that the catalog doesn't have are the ones that couldn't be matched.
create function public.catalog_saved() returns jsonb
language sql stable security definer set search_path = '' as $$
  with saved as (
    select anime_id from public.library_entries
    union select anime_id from public.watch_progress
    union select anime_id from public.collection_items
  )
  select jsonb_build_object(
    'found', coalesce(jsonb_agg(s.anime_id) filter (where a.id is not null), '[]'),
    'missing', coalesce(jsonb_agg(s.anime_id) filter (where a.id is null), '[]'))
  from saved s left join public.catalog_anime a on a.id = s.anime_id;
$$;

create function public.catalog_sync_read() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(s)), '[]') from public.catalog_sync s;
$$;

create function public.catalog_sync_write(status jsonb) returns void
language sql volatile security invoker set search_path = '' as $$
  insert into public.catalog_sync
  select * from jsonb_populate_record(null::public.catalog_sync, status)
  on conflict (task) do update set
    provider = excluded.provider, last_attempt = excluded.last_attempt,
    last_success = excluded.last_success, next_due = excluded.next_due,
    changed_at = excluded.changed_at, updated = excluded.updated, added = excluded.added,
    failed_requests = excluded.failed_requests, rate_limited = excluded.rate_limited,
    failures_in_a_row = excluded.failures_in_a_row, state = excluded.state, error = excluded.error;
$$;

-- Who may call what -------------------------------------------------------------
-- Postgres lets everyone call a new function, so everything is taken away first.

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature, p.proname as name from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'catalog\_%'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.signature);
    execute format('grant execute on function %s to service_role', f.signature);
    if f.name in ('catalog_ready', 'catalog_card', 'catalog_search', 'catalog_featured',
      'catalog_broadcasts', 'catalog_genre_covers', 'catalog_recommended', 'catalog_detail',
      'catalog_versions', 'catalog_status') then
      execute format('grant execute on function %s to anon, authenticated', f.signature);
    end if;
  end loop;
end;
$$;

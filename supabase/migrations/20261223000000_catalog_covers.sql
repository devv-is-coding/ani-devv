-- Every provider's cover. Run this once, after 20261222000000_catalog_speed.sql.
--
-- It only replaces three functions. No data is changed, and the site can stay online.
--
-- The sync now keeps each provider's cover in `card.covers`, best first, as
-- [["kitsu", "https://..."], ["offline", "https://..."]]. The site gets those that
-- aren't shown already, and tries them when a picture doesn't load.

create or replace function public.catalog_card(a public.catalog_anime) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id,
    'title', jsonb_build_object(
      'romaji', a.card -> 'romaji', 'english', a.card -> 'english', 'native', a.card -> 'native'),
    'coverImage', jsonb_build_object(
      'large', a.card -> 'cover',
      'extraLarge', coalesce(nullif(a.card -> 'coverLarge', 'null'), a.card -> 'cover'),
      -- A list also without a cover: taking away null would make all of it null.
      'others', jsonb_path_query_array(a.card, '$.covers[*][1]') - coalesce(a.card ->> 'cover', ''),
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

create or replace function public.catalog_genre_covers(names text[]) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('ready', public.catalog_ready(), 'genres', coalesce(
    jsonb_object_agg(genre.name, top.titles), '{}'))
  from unnest(names[1:40]) as genre (name)
  cross join lateral (
    select coalesce(jsonb_agg(
      jsonb_build_object('id', t.id, 'cover', t.cover, 'others', t.others)), '[]') as titles
    from (
      select a.id, a.card ->> 'cover' as cover,
        jsonb_path_query_array(a.card, '$.covers[*][1]') - (a.card ->> 'cover') as others
      from public.catalog_anime a
      where a.genres @> array[genre.name] and a.card ->> 'cover' is not null
      order by a.popularity desc nulls last, a.id
      limit 20
    ) t
  ) top;
$$;

-- As before, but the next provider's cover takes the place of one that was refused.
-- The sync then looks at that one too. `covers` is already in order of preference.
create or replace function public.catalog_refuse_covers(covers jsonb) returns void
language sql volatile security invoker set search_path = '' as $$
  update public.catalog_anime a
  set card = (a.card - 'colorOf') || jsonb_build_object('color', null, 'covers', l.covers,
      'cover', l.covers -> 0 -> 1, 'coverLarge', l.covers -> 0 -> 1,
      'refused', coalesce(a.card -> 'refused', '[]') || to_jsonb(c.cover)),
    provenance = (a.provenance - 'cover' - 'coverLarge' - 'color') || case
      when l.covers -> 0 is null then '{}'
      else jsonb_build_object('cover', l.covers -> 0 -> 0, 'coverLarge', l.covers -> 0 -> 0) end,
    seen = a.seen - 'artwork', source_hash = null, updated_at = now()
  from jsonb_to_recordset(covers) as c (id integer, cover text)
  join public.catalog_anime b on b.id = c.id
  cross join lateral (
    select coalesce(jsonb_agg(o.one order by o.place), '[]') as covers
    from jsonb_array_elements(coalesce(b.card -> 'covers', '[]')) with ordinality as o (one, place)
    where o.one ->> 1 <> c.cover and not coalesce(b.card -> 'refused', '[]') ? (o.one ->> 1)
  ) l
  where a.id = c.id and a.card ->> 'cover' = c.cover;
$$;

-- Faster lists. Run this once, after 20261221000000_catalog.sql.
--
-- It only replaces two functions and adds one index. No data is changed, and the
-- site can stay online.
--
-- The first version numbered every title in the catalog before it took one page, so
-- each list read the whole table. On a small database that went past the time a
-- visitor's query may take. Now the page is taken first, straight from an index.

-- The limit has to be inside, next to the ordering: that is what lets Postgres stop
-- after one page. Numbering comes after it and keeps the order.
create or replace function public.catalog_search(query jsonb) returns jsonb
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
      || ' from (select page.a, %5$s + row_number() over () as place from ('
      || 'select a from public.catalog_anime a where %2$s order by %3$s limit %4$s offset %5$s) page) found',
      page * per_page, filters || words, ordering, per_page + 1, (page - 1) * per_page)
    into result;
    exit when attempt = 2 or page > 1 or length(term) < 4 or jsonb_array_length(result -> 'items') > 0;
    words := format(' and %L operator(extensions.<%%) a.search', term);
    ordering := format('extensions.word_similarity(%L, a.search) desc, a.popularity desc nulls last, a.id', term);
  end loop;
  return result;
end;
$$;

create or replace function public.catalog_featured(count integer) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('ready', public.catalog_ready(), 'items', coalesce(jsonb_agg(
    public.catalog_card(top.a) || jsonb_build_object(
      'bannerImage', (top.a).detail -> 'banner', 'description', (top.a).detail -> 'description')
    order by top.place), '[]'))
  from (
    select page.a, row_number() over () as place
    from (
      select a from public.catalog_anime a
      order by a.trend desc nulls last, a.popularity desc nulls last, a.id
      limit least(greatest(count, 1), 50)
    ) page
  ) top;
$$;

-- For the counts in catalog_status, which otherwise read every title's card.
create index if not exists catalog_anime_no_cover on public.catalog_anime (id)
  where card ->> 'cover' is null;

-- The planner chooses by these numbers, and the first sync filled the tables at once.
analyze public.catalog_anime;
analyze public.catalog_airing;

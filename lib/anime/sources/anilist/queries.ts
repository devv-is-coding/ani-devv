/**
 * GraphQL documents.
 *
 * Field sets are split deliberately: `SUMMARY_FIELDS` is what grids need, and
 * detail queries layer extra fields on top. Over-fetching on list endpoints is
 * the easiest way to burn a 30 req/min budget on payload we never render.
 */

const SUMMARY_FIELDS = /* GraphQL */ `
  fragment SummaryFields on Media {
    id
    title {
      romaji
      english
      native
    }
    coverImage {
      extraLarge
      large
      color
    }
    format
    status
    season
    seasonYear
    episodes
    averageScore
    genres
    isAdult
    nextAiringEpisode {
      episode
      airingAt
    }
  }
`;

export const SEARCH_QUERY = /* GraphQL */ `
  ${SUMMARY_FIELDS}
  query Search(
    $page: Int
    $perPage: Int
    $search: String
    $ids: [Int]
    $genres: [String]
    $season: MediaSeason
    $seasonYear: Int
    $format: MediaFormat
    $status: MediaStatus
    $sort: [MediaSort]
  ) {
    Page(page: $page, perPage: $perPage) {
      pageInfo {
        currentPage
        lastPage
        hasNextPage
        total
      }
      media(
        type: ANIME
        search: $search
        id_in: $ids
        genre_in: $genres
        season: $season
        seasonYear: $seasonYear
        format: $format
        status: $status
        sort: $sort
        isAdult: false
      ) {
        ...SummaryFields
      }
    }
  }
`;

export const FEATURED_QUERY = /* GraphQL */ `
  ${SUMMARY_FIELDS}
  query Featured($perPage: Int) {
    Page(page: 1, perPage: $perPage) {
      media(
        type: ANIME
        sort: [TRENDING_DESC, POPULARITY_DESC]
        isAdult: false
      ) {
        ...SummaryFields
        bannerImage
        description(asHtml: false)
      }
    }
  }
`;

export const RECOMMENDATIONS_QUERY = /* GraphQL */ `
  ${SUMMARY_FIELDS}
  query Recommendations($ids: [Int]) {
    Page(page: 1, perPage: 10) {
      media(type: ANIME, id_in: $ids) {
        recommendations(sort: RATING_DESC, perPage: 10) {
          nodes {
            mediaRecommendation {
              ...SummaryFields
            }
          }
        }
      }
    }
  }
`;

/**
 * One aliased page per genre (`g0`, `g1`, …), so the Genres page costs a single
 * request instead of one for each.
 */
export const genreArtworkQuery = (count: number): string => {
  const range = Array.from({ length: count }, (_, i) => i);
  return /* GraphQL */ `
    query GenreArtwork(${range.map((i) => `$g${i}: [String]`).join(", ")}) {
      ${range
        .map(
          (i) => `g${i}: Page(page: 1, perPage: 12) {
        media(type: ANIME, genre_in: $g${i}, sort: [POPULARITY_DESC], isAdult: false) {
          id
          coverImage { large }
        }
      }`,
        )
        .join("\n")}
    }
  `;
};

export const AIRING_QUERY = /* GraphQL */ `
  ${SUMMARY_FIELDS}
  query Airing(
    $page: Int
    $perPage: Int
    $from: Int
    $to: Int
    $sort: [AiringSort]
  ) {
    Page(page: $page, perPage: $perPage) {
      pageInfo {
        hasNextPage
      }
      airingSchedules(
        airingAt_greater: $from
        airingAt_lesser: $to
        sort: $sort
      ) {
        episode
        airingAt
        media {
          ...SummaryFields
        }
      }
    }
  }
`;

export const DETAIL_QUERY = /* GraphQL */ `
  ${SUMMARY_FIELDS}
  query Detail($id: Int) {
    Media(id: $id, type: ANIME) {
      ...SummaryFields
      idMal
      synonyms
      bannerImage
      description(asHtml: false)
      duration
      popularity
      favourites
      startDate {
        year
        month
        day
      }
      endDate {
        year
        month
        day
      }
      studios(isMain: true) {
        nodes {
          id
          name
        }
      }
      externalLinks {
        id
        url
        site
        type
        notes
        isDisabled
        color
        icon
      }
      trailer {
        id
        site
        thumbnail
      }
      streamingEpisodes {
        title
        url
        site
      }
      relations {
        edges {
          relationType(version: 2)
          node {
            type
            ...SummaryFields
          }
        }
      }
      recommendations(sort: RATING_DESC, perPage: 12) {
        nodes {
          mediaRecommendation {
            ...SummaryFields
          }
        }
      }
    }
  }
`;

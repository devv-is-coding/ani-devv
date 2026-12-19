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

export const AIRING_SOON_QUERY = /* GraphQL */ `
  ${SUMMARY_FIELDS}
  query AiringSoon($perPage: Int, $from: Int, $to: Int) {
    Page(page: 1, perPage: $perPage) {
      airingSchedules(
        airingAt_greater: $from
        airingAt_lesser: $to
        sort: TIME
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
        color
        icon
      }
      trailer {
        id
        site
        thumbnail
      }
    }
  }
`;

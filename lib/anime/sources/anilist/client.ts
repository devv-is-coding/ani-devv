import { SourceError } from "../../errors";
import { RateLimiter } from "./rate-limit";

const ENDPOINT = "https://graphql.anilist.co";

/**
 * AniList advertises 90 req/min but is currently serving a degraded ceiling of
 * 30 (confirmed against the live `X-RateLimit-Limit` header). The limiter keeps
 * every minute within this, and lowers it if the header ever reports less.
 */
const DEFAULT_LIMIT_PER_MIN = 30;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 3;
/**
 * The longest we wait when AniList says "try again later", which can be a full
 * minute. A visitor is better served by the error page and its retry button. A
 * build has nobody waiting, but a cached function may take 50 seconds at most.
 */
const MAX_RETRY_AFTER_S =
  process.env.NEXT_PHASE === "phase-production-build" ? 40 : 8;

const limiter = new RateLimiter(
  Number(process.env.ANILIST_RATE_LIMIT) || DEFAULT_LIMIT_PER_MIN,
);

/**
 * Identical queries issued concurrently share one network round trip.
 *
 * This matters most on cold caches, where several components on the same page
 * can request the same data in the same tick.
 */
const inFlight = new Map<string, Promise<unknown>>();

interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message: string; status?: number }>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function backoffMs(attempt: number, retryAfter?: number): number {
  if (retryAfter && retryAfter > 0) return retryAfter * 1000;
  // 500ms, 1s, 2s … with jitter to avoid a synchronised retry stampede.
  return 2 ** attempt * 500 + Math.random() * 250;
}

async function execute<T>(
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  let lastError: SourceError | undefined;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    await limiter.take();

    let response: Response;
    try {
      response = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        // We manage freshness through `use cache`, so the transport itself
        // must not add a second, invisible caching layer.
        cache: "no-store",
      });
    } catch (cause) {
      const timedOut = cause instanceof Error && cause.name === "TimeoutError";
      lastError = new SourceError(
        timedOut ? "timeout" : "network",
        timedOut
          ? `AniList request timed out after ${REQUEST_TIMEOUT_MS}ms`
          : "Could not reach AniList",
        { cause },
      );
      if (attempt < MAX_ATTEMPTS - 1) await sleep(backoffMs(attempt));
      continue;
    }

    const limitHeader = Number(response.headers.get("x-ratelimit-limit"));
    if (limitHeader) limiter.observeLimit(limitHeader);

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("retry-after")) || 60;
      lastError = new SourceError("rate_limited", "AniList rate limit hit", {
        retryAfter,
        status: 429,
      });
      if (retryAfter > MAX_RETRY_AFTER_S) throw lastError;
      if (attempt < MAX_ATTEMPTS - 1) await sleep(backoffMs(attempt, retryAfter));
      continue;
    }

    if (response.status >= 500) {
      lastError = new SourceError(
        "upstream",
        `AniList returned ${response.status}`,
        { status: response.status },
      );
      if (attempt < MAX_ATTEMPTS - 1) await sleep(backoffMs(attempt));
      continue;
    }

    let body: GraphQLResponse<T>;
    try {
      body = (await response.json()) as GraphQLResponse<T>;
    } catch (cause) {
      throw new SourceError("invalid_response", "AniList sent malformed JSON", {
        cause,
        status: response.status,
      });
    }

    if (body.errors?.length) {
      const [first] = body.errors;
      // GraphQL-level 404s arrive as a 200 with an errors array.
      if (first.status === 404 || /not found/i.test(first.message)) {
        throw new SourceError("not_found", first.message, { status: 404 });
      }
      throw new SourceError("upstream", first.message, {
        status: first.status ?? response.status,
      });
    }

    if (!body.data) {
      throw new SourceError("invalid_response", "AniList response had no data");
    }

    return body.data;
  }

  throw (
    lastError ??
    new SourceError("upstream", "AniList request failed after retries")
  );
}

/** Run a GraphQL query, coalescing identical concurrent requests. */
export async function anilistQuery<T>(
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const key = `${query}::${JSON.stringify(variables)}`;

  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;

  const request = execute<T>(query, variables).finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, request);
  return request;
}

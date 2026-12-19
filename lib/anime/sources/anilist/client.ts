import { recordOk } from "@/lib/monitoring/metrics";
import { reportError } from "@/lib/monitoring/report";
import { sharedBucket } from "@/lib/shared/limits";
import { REQUESTS_ARE_ISOLATED } from "@/lib/shared/runtime";

import { SourceError } from "../../errors";
import { RequestQueue } from "./rate-limit";

const ENDPOINT = "https://graphql.anilist.co";

/**
 * AniList advertises 90 req/min but is currently serving a degraded ceiling of
 * 30 (confirmed against the live `X-RateLimit-Limit` header). The queue keeps
 * every minute within this, and follows the header when it reports less.
 */
const DEFAULT_LIMIT_PER_MIN = 30;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 3;
const BUILDING = process.env.NEXT_PHASE === "phase-production-build";
/**
 * The longest we wait when AniList says "try again later", which can be a full
 * minute. A visitor is better served by the error page and its retry button. A
 * build has nobody waiting, but a cached function may take 50 seconds at most.
 */
const MAX_RETRY_AFTER_S = BUILDING ? 40 : 8;
/** The longest a request stands in our own queue before it is refused. */
const MAX_QUEUE_MS = BUILDING ? 40_000 : 15_000;

const KEY = Symbol.for("anidevv.anilist-queue");
/** One queue for the process. Next.js can load this module more than once. */
const store = globalThis as { [KEY]?: RequestQueue };
const newQueue = () =>
  new RequestQueue(
    sharedBucket(),
    Number(process.env.ANILIST_RATE_LIMIT) || DEFAULT_LIMIT_PER_MIN,
    MAX_QUEUE_MS,
  );
/** Where requests are isolated each waits by itself. The count is still shared. */
const requestQueue = () => (REQUESTS_ARE_ISOLATED ? newQueue() : (store[KEY] ??= newQueue()));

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

// 500ms, 1s, 2s … with jitter to avoid a synchronised retry stampede.
const backoffMs = (attempt: number) => 2 ** attempt * 500 + Math.random() * 250;

async function execute<T>(
  query: string,
  variables: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const queue = requestQueue();
  let lastError: SourceError | undefined;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // Only the wait can be cancelled. Once sent, the request is already counted,
    // and its answer is worth caching for the next visitor.
    await queue.take(signal);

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
    if (limitHeader) queue.observeLimit(limitHeader);

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("retry-after")) || 60;
      lastError = new SourceError("rate_limited", "AniList rate limit hit", {
        retryAfter,
        status: 429,
      });
      // Holds back every request, on every server, including our next attempt.
      await queue.pause(retryAfter * 1000);
      if (retryAfter > MAX_RETRY_AFTER_S) throw lastError;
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

/** Counts the result. A missing title or a visitor who left is not a failure. */
async function measured<T>(run: () => Promise<T>): Promise<T> {
  const startedAt = performance.now();
  const ms = () => performance.now() - startedAt;
  try {
    const result = await run();
    recordOk("anilist", ms());
    return result;
  } catch (error) {
    const kind = error instanceof SourceError ? error.kind : "unknown";
    if (kind === "not_found") recordOk("anilist", ms());
    else if (kind !== "cancelled") {
      void reportError(error, { event: "anilist.request", service: "anilist", ms: ms() });
    }
    throw error;
  }
}

/**
 * Run a GraphQL query, coalescing identical concurrent requests. `signal` takes
 * it out of the queue while it is still waiting to be sent.
 */
export async function anilistQuery<T>(
  query: string,
  variables: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  if (REQUESTS_ARE_ISOLATED) return measured(() => execute<T>(query, variables, signal));
  const key = `${query}::${JSON.stringify(variables)}`;

  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;

  const forget = () => {
    if (inFlight.get(key) === request) inFlight.delete(key);
  };
  const request: Promise<T> = measured(() => execute<T>(query, variables, signal)).finally(forget);
  inFlight.set(key, request);
  // A cancelled request must not be handed to someone who asks afterwards.
  signal?.addEventListener("abort", forget, { once: true });
  return request;
}

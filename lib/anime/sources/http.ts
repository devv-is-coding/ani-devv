import { recordFailure, recordOk, type ServiceName } from "@/lib/monitoring/metrics";
import type { Rule } from "@/lib/shared/bucket";
import { sharedBucket } from "@/lib/shared/limits";
import { REQUESTS_ARE_ISOLATED } from "@/lib/shared/runtime";

import { SourceError } from "../errors";
import { RequestQueue } from "./rate-limit";

/**
 * One HTTP client for every metadata provider. Each provider gets its own limit,
 * its own failures and its own rest after several of them, so one that is down or
 * slow can't hold up the others.
 */
export interface ProviderOptions {
  name: ServiceName;
  rule: Rule;
  timeoutMs?: number;
  /** Tries for one request, the first included. */
  attempts?: number;
  /** The longest a request stands in our own queue before it is refused. */
  maxWaitMs?: number;
  headers?: Record<string, string>;
}

export interface GetOptions {
  signal?: AbortSignal;
  headers?: Record<string, string>;
  /** Sends `If-None-Match`, for providers that answer 304 when nothing changed. */
  etag?: string | null;
  method?: "GET" | "POST";
  body?: unknown;
}

export interface ProviderStats {
  requests: number;
  failed: number;
  rateLimited: number;
}

export interface ProviderClient {
  readonly name: ServiceName;
  json<T>(url: string, options?: GetOptions): Promise<T>;
  /** The whole response. Status 304 counts as an answer. */
  send(url: string, options?: GetOptions): Promise<Response>;
  /** Counted since the process started, for the sync status. */
  stats(): ProviderStats;
}

/** Failures in a row before a provider is left alone, and for how long. */
const REST_AFTER = 4;
const REST_MS = 2 * 60_000;
/** The longest we wait when a provider says "try again later". */
const MAX_RETRY_AFTER_S = 8;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** 500ms, then 1s, with jitter so that servers don't all come back at once. */
const backoffMs = (attempt: number) => 2 ** attempt * 500 + Math.random() * 250;

interface ProviderState {
  queue?: RequestQueue;
  failuresInARow: number;
  restUntil: number;
  stats: ProviderStats;
}

const KEY = Symbol.for("anidevv.providers");
/** One state for the process. Next.js can load this module more than once. */
const store = globalThis as { [KEY]?: Map<string, ProviderState> };

function stateOf(name: string): ProviderState {
  const all = (store[KEY] ??= new Map());
  let state = all.get(name);
  if (!state) {
    state = {
      failuresInARow: 0,
      restUntil: 0,
      stats: { requests: 0, failed: 0, rateLimited: 0 },
    };
    all.set(name, state);
  }
  return state;
}

export function createProvider({
  name,
  rule,
  timeoutMs = 10_000,
  attempts = 3,
  maxWaitMs = 15_000,
  headers: baseHeaders = {},
}: ProviderOptions): ProviderClient {
  const newQueue = () => new RequestQueue(sharedBucket(), name, rule, maxWaitMs);
  // Where requests are isolated each waits by itself. The count is still shared.
  const queueFor = (state: ProviderState) =>
    REQUESTS_ARE_ISOLATED ? newQueue() : (state.queue ??= newQueue());

  async function attempt(url: string, options: GetOptions): Promise<Response> {
    const state = stateOf(name);
    if (Date.now() < state.restUntil) {
      throw new SourceError("upstream", `${name} failed several times and is left alone for now`, {
        retryAfter: Math.ceil((state.restUntil - Date.now()) / 1000),
      });
    }
    const queue = queueFor(state);
    let lastError: SourceError | undefined;

    for (let i = 0; i < attempts; i++) {
      // Only the wait can be cancelled. A request that was sent is already counted.
      await queue.take(options.signal);
      state.stats.requests++;

      let response: Response;
      try {
        response = await fetch(url, {
          method: options.method ?? "GET",
          headers: {
            Accept: "application/json",
            ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
            ...(options.etag ? { "If-None-Match": options.etag } : {}),
            ...baseHeaders,
            ...options.headers,
          },
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
          signal: AbortSignal.timeout(timeoutMs),
          // Freshness is managed by `use cache` and the sync, not by a hidden layer here.
          cache: "no-store",
        });
      } catch (cause) {
        state.stats.failed++;
        const timedOut = cause instanceof Error && cause.name === "TimeoutError";
        lastError = new SourceError(
          timedOut ? "timeout" : "network",
          timedOut ? `${name} didn't answer within ${timeoutMs}ms` : `Could not reach ${name}`,
          { cause },
        );
        if (i < attempts - 1) await sleep(backoffMs(i));
        continue;
      }

      const limit = Number(response.headers.get("x-ratelimit-limit"));
      if (limit) queue.observeLimit(limit);

      if (response.status === 429) {
        state.stats.failed++;
        state.stats.rateLimited++;
        const retryAfter = Number(response.headers.get("retry-after")) || 60;
        lastError = new SourceError("rate_limited", `${name}'s request limit was reached`, {
          retryAfter,
          status: 429,
        });
        // Holds back every request, on every server, including our next attempt.
        await queue.pause(retryAfter * 1000);
        if (retryAfter > MAX_RETRY_AFTER_S) break;
        continue;
      }
      if (response.status >= 500) {
        state.stats.failed++;
        lastError = new SourceError("upstream", `${name} returned ${response.status}`, {
          status: response.status,
        });
        if (i < attempts - 1) await sleep(backoffMs(i));
        continue;
      }
      if (response.status === 404) {
        throw new SourceError("not_found", `${name} doesn't have this`, { status: 404 });
      }
      if (!response.ok && response.status !== 304) {
        // Asking again would get the same refusal.
        state.stats.failed++;
        throw new SourceError("upstream", `${name} returned ${response.status}`, {
          status: response.status,
        });
      }
      return response;
    }
    throw lastError ?? new SourceError("upstream", `${name} failed`);
  }

  /** Counts the result. Something missing, or a visitor who left, is not a failure. */
  async function measured<T>(run: () => Promise<T>): Promise<T> {
    const startedAt = performance.now();
    const state = stateOf(name);
    try {
      const result = await run();
      state.failuresInARow = 0;
      recordOk(name, performance.now() - startedAt);
      return result;
    } catch (error) {
      const kind = error instanceof SourceError ? error.kind : "unknown";
      if (kind === "not_found") recordOk(name, performance.now() - startedAt);
      else if (kind !== "cancelled" && Date.now() >= state.restUntil) {
        recordFailure(name, kind, performance.now() - startedAt);
        if (++state.failuresInARow >= REST_AFTER) {
          state.failuresInARow = 0;
          state.restUntil = Date.now() + REST_MS;
        }
      }
      throw error;
    }
  }

  return {
    name,
    send: (url, options = {}) => measured(() => attempt(url, options)),
    json: <T>(url: string, options: GetOptions = {}) =>
      measured(async () => {
        const response = await attempt(url, options);
        try {
          return (await response.json()) as T;
        } catch (cause) {
          throw new SourceError("invalid_response", `${name} sent malformed JSON`, {
            cause,
            status: response.status,
          });
        }
      }),
    stats: () => ({ ...stateOf(name).stats }),
  };
}

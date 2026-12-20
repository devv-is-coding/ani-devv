import { SourceError } from "@/lib/anime/errors";

/**
 * Calls a database function over Supabase's HTTP API, without its client library:
 * the sync job runs outside Next.js and needs nothing else from it.
 */
export interface RpcConfig {
  url: string;
  /** The publishable key on the site. The sync job passes the secret key. */
  key: string;
}

export interface RpcOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export async function callRpc<T>(
  { url, key }: RpcConfig,
  name: string,
  args: Record<string, unknown> = {},
  { signal, timeoutMs = 10_000 }: RpcOptions = {},
): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  let response: Response;
  let body: string;
  try {
    response = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        // Older keys are tokens and are expected here too. Newer ones must not be.
        ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify(args),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache: "no-store",
    });
    body = await response.text();
  } catch (cause) {
    if (signal?.aborted) throw new SourceError("cancelled", `${name} was cancelled`, { cause });
    const late = cause instanceof Error && cause.name === "TimeoutError";
    throw new SourceError(
      late ? "timeout" : "network",
      late ? `${name} took longer than ${timeoutMs}ms` : "Could not reach the database",
      { cause },
    );
  }
  if (!response.ok) {
    // Postgres explains itself in `message`. It never holds the key.
    let detail = "";
    try {
      detail = String((JSON.parse(body) as { message?: unknown }).message ?? "");
    } catch {
      // A gateway's error page. The status says enough.
    }
    throw new SourceError("upstream", `${name} returned ${response.status} ${detail.slice(0, 200)}`.trim(), {
      status: response.status,
    });
  }
  try {
    return (body === "" ? null : JSON.parse(body)) as T;
  } catch (cause) {
    throw new SourceError("invalid_response", `${name} sent malformed JSON`, { cause });
  }
}

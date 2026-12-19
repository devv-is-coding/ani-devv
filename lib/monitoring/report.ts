import { recordFailure, type ServiceName } from "./metrics";

/**
 * One way to record a failure on the server: a line of JSON in the log, a
 * counter for `/api/health`, and, when `ERROR_WEBHOOK_URL` is set, a message to
 * that address.
 *
 * Only known, harmless fields are kept. Addresses, search words, emails, cookies
 * and request bodies never belong in a report.
 */
export interface ErrorDetails {
  /** Where it happened, e.g. "api.suggest". */
  event: string;
  service?: ServiceName;
  /** The route file, such as "/anime/[id]". Never the address someone visited. */
  route?: string;
  digest?: string;
  kind?: string;
  ms?: number;
}

const MAX_MESSAGE = 300;
const WEBHOOK_EVERY_MS = 60_000;
const WEBHOOK_TIMEOUT_MS = 3000;

/** Takes out what could be personal or secret from text we didn't write. */
export function redact(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]")
    .replace(/\beyJ[\w-]+\.[\w-]+(?:\.[\w-]+)?/g, "[token]")
    .replace(/\b(bearer|token|token_hash|code|apikey|password|key)(["']?\s*[=: ]\s*["']?)[^\s&"',}]+/gi, "$1$2[hidden]")
    .replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, "$1")
    .slice(0, MAX_MESSAGE);
}

/** The last time each kind of error was sent, so one outage sends one message. */
const sentAt = new Map<string, number>();

export function describeError(error: unknown, details: ErrorDetails) {
  const known = error instanceof Error ? error : null;
  const kind = details.kind ?? (known as { kind?: string } | null)?.kind ?? known?.name ?? "unknown";
  return {
    level: "error" as const,
    time: new Date().toISOString(),
    event: details.event,
    kind,
    message: redact(known?.message ?? String(error)),
    ...(details.service ? { service: details.service } : {}),
    ...(details.route ? { route: details.route } : {}),
    ...(details.digest ? { digest: details.digest } : {}),
    ...(details.ms === undefined ? {} : { ms: Math.round(details.ms) }),
  };
}

/** Never throws, and is safe to call without waiting for it. */
export async function reportError(error: unknown, details: ErrorDetails): Promise<void> {
  const entry = describeError(error, details);
  recordFailure(details.service ?? "errors", entry.kind, details.ms);
  console.error(JSON.stringify(entry));

  const webhook = process.env.ERROR_WEBHOOK_URL;
  const key = `${entry.event}:${entry.kind}`;
  if (!webhook || Date.now() - (sentAt.get(key) ?? 0) < WEBHOOK_EVERY_MS) return;
  if (sentAt.size > 500) sentAt.clear();
  sentAt.set(key, Date.now());
  try {
    await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // `text` is what Slack shows, and `content` what Discord shows.
      body: JSON.stringify({
        ...entry,
        text: `${entry.event}: ${entry.message}`,
        content: `${entry.event}: ${entry.message}`,
      }),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    console.error(JSON.stringify({ level: "error", event: "monitoring.webhook_failed" }));
  }
}

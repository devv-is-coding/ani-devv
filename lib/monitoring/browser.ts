import type { ClientError } from "./client-errors";

/**
 * Sends a failure in the browser to our own server: what broke and the message,
 * with no visitor id, address or history. The privacy page describes it. It is
 * needed to run the site, so it isn't part of the analytics consent.
 */
export function reportFromBrowser(event: ClientError["event"], error: unknown, digest?: string) {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const body = JSON.stringify({ event, message: message.slice(0, 500), digest });
  // `keepalive` lets it finish when the page is being left.
  void fetch("/api/errors", { method: "POST", body, keepalive: true }).catch(() => {});
}

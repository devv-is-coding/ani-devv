import { redact } from "./report";

/** What a browser may tell us about a failure. Checked again on the server. */
export interface ClientError {
  event: "page" | "library.load" | "library.save";
  message: string;
  digest?: string;
}

const EVENTS: readonly string[] = ["page", "library.load", "library.save"] satisfies Array<
  ClientError["event"]
>;
export const MAX_BODY = 2000;

/** Null for anything that isn't a report from our own pages. */
export function parseClientError(text: string): ClientError | null {
  if (text.length > MAX_BODY) return null;
  try {
    const value = JSON.parse(text) as Partial<Record<keyof ClientError, unknown>> | null;
    if (!EVENTS.includes(value?.event as string) || typeof value?.message !== "string") return null;
    return {
      event: value.event as ClientError["event"],
      message: redact(value.message),
      digest:
        typeof value.digest === "string" && /^[\w@;-]{1,64}$/.test(value.digest)
          ? value.digest
          : undefined,
    };
  } catch {
    return null;
  }
}

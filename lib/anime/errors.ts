/**
 * Error taxonomy for the data layer.
 *
 * Adapters translate provider-specific failures into these, so callers can
 * branch on cause without knowing which provider is behind the port.
 */

export type SourceErrorKind =
  | "rate_limited"
  | "not_found"
  | "upstream"
  | "network"
  | "timeout"
  /** Everyone who asked has left, so it was never sent. */
  | "cancelled"
  | "invalid_response";

export class SourceError extends Error {
  readonly kind: SourceErrorKind;
  /** Seconds to wait before retrying, when the provider tells us. */
  readonly retryAfter?: number;
  readonly status?: number;

  constructor(
    kind: SourceErrorKind,
    message: string,
    options: { cause?: unknown; retryAfter?: number; status?: number } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "SourceError";
    this.kind = kind;
    this.retryAfter = options.retryAfter;
    this.status = options.status;
  }

  /** Whether retrying the identical request could plausibly succeed. */
  get retryable(): boolean {
    return (
      this.kind === "rate_limited" ||
      this.kind === "network" ||
      this.kind === "timeout" ||
      (this.kind === "upstream" && (this.status ?? 0) >= 500)
    );
  }
}

export function isNotFound(error: unknown): boolean {
  return error instanceof SourceError && error.kind === "not_found";
}

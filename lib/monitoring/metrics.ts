/**
 * Counters for this server process, read through `/api/health`. They start at
 * zero with every restart and hold no information about visitors.
 */
interface Service {
  ok: number;
  failed: number;
  /** Failures by kind, e.g. "timeout". */
  kinds: Record<string, number>;
  lastOkAt: number | null;
  lastFailedAt: number | null;
  /** Summed, so an average can be worked out. */
  totalMs: number;
}

export type ServiceName =
  | "catalog"
  | "kitsu"
  | "jikan"
  | "tvmaze"
  | "anidb"
  | "arm"
  | "github"
  | "database"
  | "streams"
  | "errors";

const KEY = Symbol.for("anidevv.metrics");
const store = globalThis as { [KEY]?: Partial<Record<ServiceName, Service>> };
const services = (store[KEY] ??= {});

const empty = (): Service => ({
  ok: 0,
  failed: 0,
  kinds: {},
  lastOkAt: null,
  lastFailedAt: null,
  totalMs: 0,
});

export function recordOk(name: ServiceName, ms = 0) {
  const service = (services[name] ??= empty());
  service.ok++;
  service.totalMs += ms;
  service.lastOkAt = Date.now();
}

export function recordFailure(name: ServiceName, kind: string, ms = 0) {
  const service = (services[name] ??= empty());
  service.failed++;
  service.totalMs += ms;
  service.kinds[kind] = (service.kinds[kind] ?? 0) + 1;
  service.lastFailedAt = Date.now();
}

export type Health = "ok" | "failing" | "unknown";

/** "failing" when the latest call failed. Nothing is called to find out. */
export function health(name: ServiceName): Health {
  const service = services[name];
  if (!service || (service.lastOkAt === null && service.lastFailedAt === null)) return "unknown";
  return (service.lastFailedAt ?? 0) > (service.lastOkAt ?? 0) ? "failing" : "ok";
}

export const snapshot = (): Partial<Record<ServiceName, Service>> => structuredClone(services);

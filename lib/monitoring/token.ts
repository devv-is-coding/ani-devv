import { timingSafeEqual } from "node:crypto";

/**
 * Whether a request carries `Authorization: Bearer <METRICS_TOKEN>`. A plain
 * comparison would give the token away one character at a time.
 */
export function mayReadMetrics(request: Pick<Request, "headers">): boolean {
  const expected = process.env.METRICS_TOKEN;
  if (!expected) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${expected}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

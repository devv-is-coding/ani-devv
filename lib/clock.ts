import { connection } from "next/server";

/** Unix seconds, rounded down. */
export const unixNow = () => Math.floor(Date.now() / 1000);

/**
 * The time of this request, in Unix seconds. Waiting for the request first keeps
 * the time out of anything prerendered, where it would be wrong from then on.
 * Call it in a component inside `<Suspense>`, and pass the value on.
 */
export async function requestTime(): Promise<number> {
  await connection();
  return unixNow();
}

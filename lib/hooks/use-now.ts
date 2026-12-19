import { useSyncExternalStore } from "react";

/**
 * The current minute, in Unix seconds. The server and the first browser render
 * use `initial`, the time the data was fetched, so both agree.
 */
export function useNow(initial: number): number {
  return useSyncExternalStore(subscribe, currentMinute, () => initial);
}

const currentMinute = () => Math.floor(Date.now() / 60_000) * 60;

function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 10_000);
  return () => clearInterval(timer);
}

const never = () => () => {};

/** False on the server and in the first browser render, true afterwards. */
export const useHydrated = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

/** The visitor's time zone. UTC on the server, where it can't be known. */
export const useTimeZone = () =>
  useSyncExternalStore(
    never,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => "UTC",
  );

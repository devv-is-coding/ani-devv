"use client";

import { useCallback, useEffect, useRef } from "react";

import { saveAdvertisingConsent } from "@/app/actions/advertising-consent";
import { button } from "@/components/ui/button";
import {
  AUTO_GRANT_DELAY_MS,
  AUTO_GRANT_STARTED_AT_KEY,
  autoGrantDelay,
} from "@/lib/ads/consent";

const CONSENT_CHOICE_EVENT = "anidevv:advertising-consent-choice";

function clearStoredStartTime() {
  try {
    window.localStorage.removeItem(AUTO_GRANT_STARTED_AT_KEY);
  } catch (error) {
    console.error("Could not clear the advertising auto-grant timer.", error);
  }
}

export function AdvertisingConsentChoices({
  autoGrantAfterDelay = false,
}: {
  autoGrantAfterDelay?: boolean;
}) {
  const autoGrantForm = useRef<HTMLFormElement>(null);
  const timer = useRef<number | null>(null);

  const stopTimer = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    clearStoredStartTime();
    window.dispatchEvent(new Event(CONSENT_CHOICE_EVENT));
  }, []);

  useEffect(() => {
    if (!autoGrantAfterDelay) return;

    let remaining = AUTO_GRANT_DELAY_MS;
    try {
      const startedAt = window.localStorage.getItem(AUTO_GRANT_STARTED_AT_KEY);
      const now = Date.now();
      if (startedAt === null) {
        window.localStorage.setItem(AUTO_GRANT_STARTED_AT_KEY, String(now));
      }
      remaining = autoGrantDelay(startedAt, now);
    } catch (error) {
      console.error("Could not persist the advertising auto-grant timer.", error);
    }

    const cancelTimer = () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === AUTO_GRANT_STARTED_AT_KEY && event.newValue === null) {
        cancelTimer();
      }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener(CONSENT_CHOICE_EVENT, cancelTimer);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      autoGrantForm.current?.requestSubmit();
    }, remaining);

    return () => {
      cancelTimer();
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(CONSENT_CHOICE_EVENT, cancelTimer);
    };
  }, [autoGrantAfterDelay]);

  return (
    <>
      <form action={saveAdvertisingConsent} onSubmit={stopTimer}>
        <input type="hidden" name="advertising" value="granted" />
        <button className={button("primary", "sm")} type="submit">
          Allow ads
        </button>
      </form>
      <form action={saveAdvertisingConsent} onSubmit={stopTimer}>
        <input type="hidden" name="advertising" value="denied" />
        <button className={button("secondary", "sm")} type="submit" disabled>
          Reject ads
        </button>
      </form>
      {autoGrantAfterDelay ? (
        <form
          action={saveAdvertisingConsent}
          hidden
          onSubmit={stopTimer}
          ref={autoGrantForm}
        >
          <input type="hidden" name="advertising" value="granted" />
        </form>
      ) : null}
    </>
  );
}

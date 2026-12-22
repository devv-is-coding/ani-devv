"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  type SubmitEvent,
} from "react";

import { saveAdvertisingConsent } from "@/app/actions/advertising-consent";
import { button } from "@/components/ui/button";
import {
  AUTO_GRANT_DELAY_MS,
  AUTO_GRANT_STARTED_AT_KEY,
  autoGrantDelay,
} from "@/lib/ads/consent";

/** The Privacy page can show these buttons twice: in the banner and in its own text. */
const CHOICE_EVENT = "anidevv:advertising-consent-choice";

/** Milliseconds left of the minute, which goes on across pages and visits. */
function timeLeft(): number {
  try {
    const now = Date.now();
    const startedAt = window.localStorage.getItem(AUTO_GRANT_STARTED_AT_KEY);
    if (startedAt === null) window.localStorage.setItem(AUTO_GRANT_STARTED_AT_KEY, String(now));
    return autoGrantDelay(startedAt, now);
  } catch {
    // Without storage every page starts its own minute.
    return AUTO_GRANT_DELAY_MS;
  }
}

/** Stops the timer on this page, and in other tabs, which hear about the removal. */
function stopTimers() {
  window.dispatchEvent(new Event(CHOICE_EVENT));
  try {
    window.localStorage.removeItem(AUTO_GRANT_STARTED_AT_KEY);
  } catch {
    // Without storage there is nothing to remove.
  }
}

function useAutoGrant(enabled: boolean, grant: () => void) {
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(grant, timeLeft());
    const cancel = () => window.clearTimeout(timer);
    const onStorage = ({ key, newValue }: StorageEvent) => {
      if (key === AUTO_GRANT_STARTED_AT_KEY && newValue === null) cancel();
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener(CHOICE_EVENT, cancel);
    return () => {
      cancel();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(CHOICE_EVENT, cancel);
    };
  }, [enabled, grant]);
}

export function AdvertisingConsentChoices({
  autoGrantAfterDelay = false,
}: {
  autoGrantAfterDelay?: boolean;
}) {
  const [saving, startSaving] = useTransition();
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  const save = useCallback((choice: FormData) => {
    if (busy.current) return;
    busy.current = true;
    stopTimers();
    setFailed(false);
    startSaving(async () => {
      try {
        await saveAdvertisingConsent(choice);
      } catch (error) {
        // Left alone it would replace the whole page, also in the middle of an episode.
        // No connection is enough, or a new version of the site since the page was opened.
        console.error("Could not save the advertising choice.", error);
        setFailed(true);
      } finally {
        busy.current = false;
      }
    });
  }, []);

  const grant = useCallback(() => {
    const choice = new FormData();
    choice.set("advertising", "granted");
    save(choice);
  }, [save]);
  useAutoGrant(autoGrantAfterDelay, grant);

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    save(new FormData(event.currentTarget, event.nativeEvent.submitter));
  }

  return (
    <div className="space-y-2">
      {/* The action is for a press before the page is ready. After that `onSubmit` does the work. */}
      <form
        action={saveAdvertisingConsent}
        onSubmit={onSubmit}
        aria-busy={saving}
        className="grid w-fit grid-cols-2 gap-2"
      >
        <button type="submit" name="advertising" value="granted" className={button("primary", "sm")}>
          Allow ads
        </button>
        <button type="submit" name="advertising" value="denied" className={button("secondary", "sm")}>
          Reject ads
        </button>
      </form>
      {failed ? (
        <p role="alert" className="max-w-64 text-sm text-warn">
          Your choice wasn&apos;t saved. Check your connection, reload the page and choose again.
        </p>
      ) : null}
    </div>
  );
}

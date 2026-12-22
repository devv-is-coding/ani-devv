/**
 * The visitor's choice about ads, kept in a cookie.
 *
 * No ad script loads before a grant is saved. Without a choice one is saved by
 * itself after `AUTO_GRANT_DELAY_MS`, which the banner and the Privacy page say.
 */

export type ConsentStatus = "unknown" | "granted" | "denied";

export interface ConsentState {
  /** Strictly necessary — always granted; present so the shape is complete. */
  necessary: true;
  /** Personalised ads and ad measurement. */
  advertising: ConsentStatus;
  /** Traffic analytics. */
  analytics: ConsentStatus;
}

export const DEFAULT_CONSENT: ConsentState = {
  necessary: true,
  advertising: "unknown",
  analytics: "unknown",
};

export const CONSENT_COOKIE = "ani_consent";
/** The banner and the Privacy page say "one minute". Change them together. */
export const AUTO_GRANT_DELAY_MS = 60 * 1000;
export const AUTO_GRANT_STARTED_AT_KEY =
  "anidevv:advertising-auto-grant-started-at";
/** Common CMP practice: re-ask roughly every six months. */
export const CONSENT_MAX_AGE = 60 * 60 * 24 * 180;

export function autoGrantDelay(startedAt: string | null, now: number): number {
  const timestamp = Number(startedAt);
  if (
    !startedAt ||
    !Number.isSafeInteger(timestamp) ||
    timestamp <= 0 ||
    timestamp > now
  ) {
    return AUTO_GRANT_DELAY_MS;
  }
  return Math.max(0, timestamp + AUTO_GRANT_DELAY_MS - now);
}

/**
 * Whether an ad network may load.
 *
 * The script remains blocked until a grant has been saved to the consent
 * cookie, including a grant made by the no-choice timeout.
 */
export const canServeAds = (consent: ConsentState): boolean =>
  consent.advertising === "granted";

export function parseConsent(raw: string | undefined): ConsentState {
  if (!raw) return DEFAULT_CONSENT;
  try {
    const parsed = JSON.parse(raw) as Partial<ConsentState>;
    return {
      necessary: true,
      advertising: normalise(parsed.advertising),
      analytics: normalise(parsed.analytics),
    };
  } catch {
    // A malformed cookie is treated as no consent, never as consent.
    return DEFAULT_CONSENT;
  }
}

export const serializeConsent = (consent: ConsentState): string =>
  JSON.stringify({
    advertising: consent.advertising,
    analytics: consent.analytics,
  });

function normalise(value: unknown): ConsentStatus {
  return value === "granted" || value === "denied" ? value : "unknown";
}

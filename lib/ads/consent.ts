/**
 * Consent state.
 *
 * Personalised advertising in the EU/UK needs opt-in consent *before* any ad
 * script loads — a banner bolted on afterwards does not fix a tag that already
 * fired. Modelling consent now keeps that ordering enforceable later.
 *
 * The categories mirror the TCF/Google Consent Mode v2 signals a provider will
 * expect, so mapping onto a real CMP is a translation rather than a redesign.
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
/** Common CMP practice: re-ask roughly every six months. */
export const CONSENT_MAX_AGE = 60 * 60 * 24 * 180;

/**
 * Whether an ad network may load.
 *
 * Fails closed: anything other than an explicit grant blocks the script. A
 * non-personalised fallback can be layered on here later, but it has to be a
 * deliberate decision rather than the default.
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

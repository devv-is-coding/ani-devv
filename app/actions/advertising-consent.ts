"use server";

import { cookies } from "next/headers";

import {
  CONSENT_COOKIE,
  CONSENT_MAX_AGE,
  parseConsent,
  serializeConsent,
} from "@/lib/ads/consent";

export async function saveAdvertisingConsent(formData: FormData) {
  const advertising = formData.get("advertising");
  if (advertising !== "granted" && advertising !== "denied") {
    throw new Error("Invalid advertising consent value.");
  }

  const cookieStore = await cookies();
  const current = parseConsent(cookieStore.get(CONSENT_COOKIE)?.value);
  cookieStore.set(
    CONSENT_COOKIE,
    serializeConsent({ ...current, advertising }),
    {
      httpOnly: true,
      maxAge: CONSENT_MAX_AGE,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    },
  );
}

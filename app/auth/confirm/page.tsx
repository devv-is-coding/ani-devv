import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AUTH_LINK, AuthPage } from "@/components/auth/auth-page";
import { button } from "@/components/ui/button";
import { failedLink, parseEmailLink, type LinkType } from "@/lib/auth/email-link";

export const metadata: Metadata = { title: "Confirm", robots: { index: false } };

const ACTION: Record<LinkType, string> = {
  signup: "Finish creating my account",
  email: "Finish creating my account",
  recovery: "Choose a new password",
  email_change: "Confirm my new email",
};

/**
 * Emailed links land here. The token is only used when the button is pressed:
 * mail programs open links to check them, which would use it up.
 */
export default function ConfirmPage({ searchParams }: PageProps<"/auth/confirm">) {
  return (
    <AuthPage title="One more step">
      <Suspense fallback={<div className="shimmer h-12 rounded-card" />}>
        <ConfirmForm searchParams={searchParams} />
      </Suspense>
    </AuthPage>
  );
}

async function ConfirmForm({ searchParams }: Pick<PageProps<"/auth/confirm">, "searchParams">) {
  const params = await searchParams;
  const link = parseEmailLink((name) => params[name]);
  if (!link) {
    return (
      <p className="text-fg-muted">
        This link isn&apos;t complete. Open it from the email again, or{" "}
        <Link href={failedLink(null)} className={AUTH_LINK}>
          sign in
        </Link>
        .
      </p>
    );
  }
  return (
    <form method="post" action="/auth/verify">
      <input type="hidden" name="token_hash" value={link.tokenHash} />
      <input type="hidden" name="type" value={link.type} />
      {typeof params.next === "string" ? (
        <input type="hidden" name="next" value={params.next} />
      ) : null}
      <button type="submit" className={`${button("primary", "lg")} w-full`}>
        {ACTION[link.type]}
      </button>
    </form>
  );
}

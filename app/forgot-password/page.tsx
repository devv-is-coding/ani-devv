import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AuthForm } from "@/components/auth/auth-form";
import { AUTH_LINK, AuthPage } from "@/components/auth/auth-page";
import { LinkError } from "@/components/auth/link-error";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <AuthPage
      title="Forgot your password?"
      intro="Enter your email and we'll send a link to set a new one."
      footer={
        <Link href="/login" className={AUTH_LINK}>
          Back to sign in
        </Link>
      }
    >
      <Suspense>
        <LinkError>Ask for a new one here.</LinkError>
      </Suspense>
      <AuthForm mode="forgot" />
    </AuthPage>
  );
}

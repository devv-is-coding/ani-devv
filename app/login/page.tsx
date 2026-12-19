import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AuthForm } from "@/components/auth/auth-form";
import { AUTH_LINK, AuthPage } from "@/components/auth/auth-page";
import { LinkError } from "@/components/auth/link-error";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default function LoginPage() {
  return (
    <AuthPage
      title="Sign in"
      footer={
        <>
          <p>
            <Link href="/forgot-password" className={AUTH_LINK}>
              Forgot your password?
            </Link>
          </p>
          <p>
            New here?{" "}
            <Link href="/register" className={AUTH_LINK}>
              Create an account
            </Link>
          </p>
        </>
      }
    >
      <Suspense>
        <LinkError>Sign in, or ask for a new one.</LinkError>
      </Suspense>
      <AuthForm mode="login" />
    </AuthPage>
  );
}

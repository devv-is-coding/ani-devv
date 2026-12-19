import type { Metadata } from "next";
import Link from "next/link";

import { AuthForm } from "@/components/auth/auth-form";
import { AUTH_LINK, AuthPage } from "@/components/auth/auth-page";

export const metadata: Metadata = { title: "Create an account", robots: { index: false } };

export default function RegisterPage() {
  return (
    <AuthPage
      title="Create an account"
      intro="Keep your list and your place on every device. You can add what you already saved in this browser."
      footer={
        <p>
          Already have an account?{" "}
          <Link href="/login" className={AUTH_LINK}>
            Sign in
          </Link>
        </p>
      }
    >
      <AuthForm mode="register" />
    </AuthPage>
  );
}

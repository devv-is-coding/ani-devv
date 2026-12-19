import type { Metadata } from "next";

import { AuthForm } from "@/components/auth/auth-form";
import { AuthPage } from "@/components/auth/auth-page";

export const metadata: Metadata = { title: "Set a new password", robots: { index: false } };

export default function ResetPasswordPage() {
  return (
    <AuthPage title="Set a new password">
      <AuthForm mode="reset" />
    </AuthPage>
  );
}

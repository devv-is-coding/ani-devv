"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import { BotCheck, type BotCheckHandle } from "@/components/auth/bot-check";
import { button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { MIN_PASSWORD, authMessage } from "@/lib/auth/messages";
import { safeNextPath } from "@/lib/auth/next-path";
import { changePassword, getClient, useLibraryState } from "@/lib/library/store";
import { supabaseConfig } from "@/lib/supabase/config";

type Mode = "login" | "register" | "forgot" | "reset";

const SUBMIT: Record<Mode, string> = {
  login: "Sign in",
  register: "Create account",
  forgot: "Send the link",
  reset: "Save password",
};

/**
 * The names of the forms in Cloudflare's numbers. With the check on, Supabase wants a
 * token for all three. A new password comes from someone who is signed in already.
 */
const CHECKED: Partial<Record<Mode, string>> = {
  login: "login",
  register: "signup",
  forgot: "password-reset",
};

const nextPath = () => safeNextPath(new URLSearchParams(window.location.search).get("next"));
const callbackUrl = (next: string) =>
  `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const member = useLibraryState((s) => s.member);
  const phase = useLibraryState((s) => s.phase);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const check = useRef<BotCheckHandle>(null);

  if (!supabaseConfig) {
    return (
      <p className="text-fg-muted">
        Accounts aren&apos;t set up on this site yet. Everything you save stays in
        this browser.
      </p>
    );
  }
  if (sent) {
    return (
      <p role="status" className="text-fg-muted">
        {mode === "register"
          ? `We sent a link to ${sent}. Open it to finish creating your account.`
          : `If ${sent} has an account, a link to set a new password is on its way.`}
      </p>
    );
  }
  if (mode === "reset" && phase !== "loading" && !member) {
    return (
      <p className="text-fg-muted">
        This link has expired or was already used.{" "}
        <Link href="/forgot-password" className="font-semibold text-sakura-400 underline underline-offset-4">
          Send a new one
        </Link>
      </p>
    );
  }
  if (mode !== "reset" && member && !busy) {
    return (
      <p className="text-fg-muted">
        You&apos;re signed in as {member.email}.{" "}
        <Link href="/library" className="font-semibold text-sakura-400 underline underline-offset-4">
          Go to My List
        </Link>
      </p>
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setBusy(true);
    setError(null);
    try {
      const auth = (await getClient())?.auth;
      if (!auth) return;
      const captchaToken = await check.current?.token();
      if (mode === "login") {
        const { error } = await auth.signInWithPassword({
          email,
          password,
          options: { captchaToken },
        });
        if (error) throw error;
        router.replace(nextPath());
      } else if (mode === "register") {
        const { data, error } = await auth.signUp({
          email,
          password,
          options: {
            data: { display_name: String(form.get("name") ?? "").trim() },
            emailRedirectTo: callbackUrl(nextPath()),
            captchaToken,
          },
        });
        if (error) throw error;
        if (data.session) router.replace(nextPath());
        else setSent(email);
      } else if (mode === "forgot") {
        const { error } = await auth.resetPasswordForEmail(email, {
          redirectTo: callbackUrl("/reset-password"),
          captchaToken,
        });
        if (error) throw error;
        setSent(email);
      } else {
        toast(await changePassword(password));
        router.replace("/library");
      }
    } catch (error) {
      setError(authMessage(error as { code?: string }));
    } finally {
      check.current?.renew();
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {mode === "register" ? (
        <Field label="Display name" name="name" autoComplete="nickname" maxLength={40} />
      ) : null}
      {mode !== "reset" ? (
        <Field label="Email" name="email" type="email" autoComplete="email" />
      ) : null}
      {mode !== "forgot" ? (
        <Field
          label={mode === "reset" ? "New password" : "Password"}
          name="password"
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          minLength={mode === "login" ? undefined : MIN_PASSWORD}
          hint={mode === "login" ? undefined : `At least ${MIN_PASSWORD} characters.`}
        />
      ) : null}

      {CHECKED[mode] ? <BotCheck action={CHECKED[mode]} ref={check} /> : null}
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={busy || (mode === "reset" && !member)}
        className={`${button("primary", "lg")} w-full`}
      >
        {busy ? "One moment…" : SUBMIT[mode]}
      </button>
    </form>
  );
}

function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = `auth-${input.name}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        required
        className="field"
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...input}
      />
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-fg-subtle">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
